import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { hook } from "../src/cli";
import { credential } from "../src/credentials";
import {
  decide,
  estimatedStandardUsd,
  worker,
  workers,
  type Decision,
  type RoutingConfig,
} from "../src/decision";
import { checkWorker, projectPaths, routingConfig } from "../src/project";
import {
  compare,
  configureBenchmark,
  evidence,
  handoffSchema,
  validHandoff,
  participant,
} from "./benchmark";
import { withGrader, type FixtureTask } from "./coding";
import { inProject, runTrial, withServer, type Conversation } from "./outcomes";
import { checkSessions, schedule, sessionCase, steps, tasks } from "./session-cases";

const profile = z.enum(workers.map((w) => w.name));
const selection = z.strictObject({
  profile,
  prior: profile.nullable(),
  inputTokens: z.int().nonnegative().nullable(),
  latencyMs: z.int().nonnegative(),
});
export type Selection = z.infer<typeof selection>;
export const measurement = z
  .strictObject({
    arm: z.enum(["direct", "routed"]),
    turnMs: z.int().positive(),
    handoff: handoffSchema.optional(),
    correct: z.int().nonnegative(),
    checks: z.int().positive(),
    retries: z.int().min(0).max(1),
    participants: z.array(participant),
    decision: selection.nullable(),
  })
  .refine(validHandoff)
  .refine((r) => {
    if (r.correct > r.checks) return false;
    const [main, first, retry] = r.participants;
    if (r.arm === "direct")
      return (
        !r.decision &&
        !r.retries &&
        r.participants.length === 1 &&
        main?.profile === "routed_astra_high"
      );
    return (
      !!r.decision &&
      r.decision.latencyMs <=
        (r.handoff?.dispatch?.submissionMs ?? r.handoff?.dispatchMs ?? r.turnMs) &&
      main?.profile === "routed_sol_low" &&
      first?.profile === r.decision.profile &&
      r.participants.length === 2 + r.retries &&
      (!r.retries ||
        (first.profile !== "routed_astra_max" && retry?.profile === "routed_astra_max"))
    );
  });
const row = measurement
  .safeExtend({
    task: z.enum(tasks),
    step: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  })
  .refine((r) => r.checks === sessionCase(r.task, r.step).cases.length);
type Row = z.infer<typeof row>;

export function summarizeSessions(raw: unknown) {
  const runs = z
    .array(row)
    .length(schedule.length * steps.length)
    .parse(raw);
  let prior: string | null = null;
  const decisions: Selection[] = [];
  for (const [index, run] of runs.entries()) {
    const pair = schedule[Math.floor(index / steps.length)]!;
    if (run.task !== pair[0] || run.arm !== pair[1] || run.step !== steps[index % steps.length])
      throw Error("Unexpected session order");
    if (run.step === 1) prior = null;
    if (run.decision) {
      if (run.decision.prior !== prior) throw Error("Incorrect follow-up profile");
      prior = run.decision.profile;
      decisions.push(run.decision);
    }
  }
  const checks = (arm: Row["arm"]) =>
    runs
      .filter((r) => r.arm === arm)
      .reduce(
        (total, run) => ({
          correct: total.correct + run.correct,
          checks: total.checks + run.checks,
        }),
        { correct: 0, checks: 0 },
      );
  const inputTokens = decisions.reduce((sum, d) => sum + (d.inputTokens ?? 0), 0);
  const reported = decisions.filter((d) => d.inputTokens !== null).length;
  return {
    tasks: tasks.map((task) => ({ task, ...compare(runs.filter((r) => r.task === task)) })),
    overall: compare(runs),
    correctness: { direct: checks("direct"), routed: checks("routed") },
    decisions: {
      requests: decisions.length,
      reported,
      inputTokens,
      estimatedStandardUsd: reported ? estimatedStandardUsd(inputTokens) : null,
      meanLatencyMs: decisions.reduce((sum, d) => sum + d.latencyMs, 0) / decisions.length,
      profiles: decisions.map((d) => d.profile),
    },
  };
}

// No credentials in the app server or worker environment. The disposable hook
// can only trigger the exact next synthetic prompt once, in the active thread.
export function sessionHook(
  cwd: string,
  chat: Conversation,
  classify: (prompt: string, cfg: RoutingConfig) => Promise<Decision>,
) {
  let expected: string | undefined,
    prior: string | null = null,
    current: Selection | undefined,
    failed = false;
  async function submit(raw: string) {
    try {
      const input: unknown = JSON.parse(raw);
      const agent = z
        .object({ agent_id: z.string().nullish(), agent_type: z.string().nullish() })
        .parse(input);
      // A child submission is a no-op in the production hook too. It must not
      // consume the coordinator's one authorized request.
      if (agent.agent_id || agent.agent_type?.startsWith("routed_")) return {};
      const text = expected;
      expected = undefined;
      if (!text || !chat.thread || failed) throw Error();
      const event = z
        .object({
          hook_event_name: z.literal("UserPromptSubmit"),
          cwd: z.literal(cwd),
          session_id: z.literal(chat.thread),
          prompt: z.literal(text),
        })
        .parse(input);
      const result = await hook(raw, async (project, prompt, cfg) => {
        if (
          project.root !== cwd ||
          prompt !== event.prompt ||
          cfg.context ||
          !cfg.followUps ||
          cfg.history ||
          (cfg.priorProfile ?? null) !== prior
        )
          throw Error();
        const d = await classify(text, cfg);
        checkWorker(cwd, d.name);
        current = selection.parse({
          profile: d.name,
          prior,
          inputTokens: d.inputTokens,
          latencyMs: d.latencyMs,
        });
        return d;
      });
      if (!result.hookSpecificOutput || result.systemMessage || !current || failed) throw Error();
      prior = current.profile;
      return result;
    } catch {
      failed = true;
      return { decision: "block", reason: "Session route could not be verified." };
    }
  }
  function selected() {
    if (!current || failed) throw Error("Missing session route");
    return current;
  }
  return {
    submit,
    selected,
    begin(text: string) {
      if (failed || expected) throw Error();
      expected = text;
      current = undefined;
    },
  };
}

type Bridge = ReturnType<typeof sessionHook>;
export async function withBridge<T>(bridge: Bridge, run: (script: string) => Promise<T>) {
  const dir = mkdtempSync("/tmp/router-session-");
  const socket = join(dir, "hook");
  try {
    const server = Bun.serve({
      unix: socket,
      development: false,
      maxRequestBodySize: 65536,
      async fetch(req) {
        if (req.method !== "POST") return new Response(null, { status: 405 });
        return Response.json(await bridge.submit(await req.text()));
      },
      error() {
        return new Response(null, { status: 400 });
      },
    });
    try {
      // Only a verified complexity retry can score. Cap it at one and use a
      // known stronger profile so no extra Decisions request is possible.
      return await run(`#!/bin/sh
case "$*" in
  hook) exec /usr/bin/curl -qfsS --noproxy '*' --max-time 22 --unix-socket '${socket}' --data-binary @- http://localhost/ ;;
  "retry routed_astra_max complexity") exit 1 ;;
  "retry routed_"*" complexity") echo '${JSON.stringify(worker("routed_astra_max"))}' ;;
  *) exit 1 ;;
esac
`);
    } finally {
      await server.stop(true);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

type Case =
  | { task: FixtureTask; text: string; cases: [unknown, unknown][] }
  | { task: "tuning"; text: string };
type Treatment = "direct" | "live" | readonly Selection[];
export async function runChat(
  task: FixtureTask | "tuning",
  trials: readonly Case[],
  treatment: Treatment,
  grader: string,
  accept: (result: z.infer<typeof measurement>, index: number, shellItems: number | null) => void,
  grouped = false,
) {
  if (
    !trials.length ||
    trials.some((t) => t.task !== task) ||
    (typeof treatment !== "string" && treatment.length !== trials.length) ||
    (grouped && treatment === "direct")
  )
    throw Error();
  return inProject(task, async (project) => {
    const routed = treatment !== "direct";
    if (grouped)
      writeFileSync(
        join(project.cwd, "AGENTS.md"),
        "For the assigned worker only, group independent file reads and checks into a single shell call when practical. Keep dependent steps in order, verify the result and report any failure. Preserve every required check.\n",
        { flag: "wx" },
      );
    const chat: Conversation = { turns: new Set() };
    let key: string | undefined;
    let index = 0;
    const bridge = sessionHook(project.cwd, chat, async (text, cfg) => {
      if (typeof treatment !== "string") {
        const pick = treatment[index];
        if (!pick || pick.prior !== (cfg.priorProfile ?? null)) throw Error();
        return { ...worker(pick.profile), confidence: {}, inputTokens: null, latencyMs: 0 };
      }
      if (!key || treatment !== "live") throw Error();
      return decide(text, cfg, key);
    });
    async function run(script?: string) {
      await configureBenchmark(project, routed, script);
      if (routed) {
        routingConfig(projectPaths(project.cwd), project.cwd);
        if (treatment === "live") key = await credential(project.cwd);
      }
      await withServer(
        project,
        routed ? "routed" : "observed",
        async (lines, send) => {
          const previous = { requests: new Set<string>(), children: new Set<string>() };
          let offset = 0;
          for (const trial of trials) {
            if (routed) bridge.begin(trial.text);
            const { observer, collect, workerCommands } = evidence(
              routed ? "routed" : "direct",
              routed ? () => worker(bridge.selected().profile) : undefined,
              previous,
            );
            const result = await runTrial(
              trial.task === "tuning" ? "tuning" : { ...trial, grader },
              routed ? "routed_sol_low" : "routed_astra_high",
              project.cwd,
              lines,
              send,
              observer,
              2000,
              chat,
            );
            const log = readFileSync(join(project.dir, ".local/bin/usage.jsonl"), "utf8");
            const samples = log
              .slice(offset)
              .trim()
              .split("\n")
              .map((line) => JSON.parse(line) as unknown);
            offset = log.length;
            const verified = collect(samples, result);
            const { correct, checks, turnMs } = result;
            const measured = measurement.parse({
              arm: routed ? "routed" : "direct",
              correct,
              checks,
              turnMs,
              ...verified,
              decision: routed ? bridge.selected() : null,
            });
            accept(measured, index++, routed ? workerCommands() : result.commands);
          }
        },
        trials.length,
      );
    }
    if (routed) await withBridge(bridge, run);
    else await run();
  });
}

async function measure([task, arm]: (typeof schedule)[number], grader: string, rows: Row[]) {
  await runChat(
    task,
    steps.map((step) => sessionCase(task, step)),
    arm === "routed" ? "live" : "direct",
    grader,
    (result, index) => {
      const measured = row.parse({ task, step: steps[index], ...result });
      rows.push(measured);
      console.log(JSON.stringify(measured));
    },
  );
}

async function benchmark(args: string[]) {
  if (args.length === 1 && args[0] === "--replay") {
    const rows = (await Bun.stdin.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as unknown);
    if (rows.length === 13 && z.object({ overall: z.object({}) }).safeParse(rows.at(-1)).success)
      rows.pop();
    return summarizeSessions(rows);
  }
  const offline = args.length === 1 && args[0] === "--offline";
  if (
    !offline &&
    !(args.length === 2 && args[0] === "--workers" && args[1] === "--credits-checked")
  )
    throw Error();
  return withGrader(async (grader) => {
    const fixtures = checkSessions(grader);
    if (offline) return { fixtures, subscriptionTurns: 12, decisionsRequests: 6 };
    const runs: Row[] = [];
    for (const pair of schedule) {
      try {
        await measure(pair, grader, runs);
      } catch {
        console.error(
          `Stopped during ${pair[0]} (${pair[1]}). Verified ${runs.length} of 12 turns. An unfinished turn can still consume credits.`,
        );
        throw Error();
      }
    }
    return summarizeSessions(runs);
  });
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await benchmark(process.argv.slice(2))));
  } catch {
    console.error(
      "Session benchmark stopped without a comparison. Use --offline, --replay or --workers --credits-checked (12 subscription turns and 6 Decisions requests).",
    );
    process.exitCode = 1;
  }
}
