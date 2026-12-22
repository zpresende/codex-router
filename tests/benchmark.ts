import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { version } from "../package.json";
import { hook } from "../src/cli";
import { worker } from "../src/decision";
import { hash, hooks, routerCommand, type InstallMode } from "../src/installation";
import { codingTasks, codingSpecs, withGrader, type CodingTask } from "./coding";
import { checkCoding } from "./coding-keys";
import { install } from "../src/project";
import {
  CompletionError,
  inProject,
  message,
  runTrial,
  withServer,
  type Project,
  trials,
  type TrialObserver,
} from "./outcomes";

const order = ["direct", "routed", "routed", "direct"] as const;
type Arm = (typeof order)[number];
const baseline = worker("routed_astra_high");
const coordinator = worker("routed_sol_low");
const selected = worker("routed_sol_medium");
const escalation = baseline;
const retry = `retry ${selected.name} complexity`;
const diagnostic = '"$HOME/.local/bin/observe"';
const id = z.string().min(1);
const count = z.int().nonnegative();
const tokens = z.object({
  inputTokens: count,
  cachedInputTokens: count,
  outputTokens: count,
  reasoningOutputTokens: count,
});
const validCounts = (t: Usage) =>
  t.cachedInputTokens <= t.inputTokens && t.reasoningOutputTokens <= t.outputTokens;
const row = tokens
  .extend({ thread: id, turn: id, request: id, role: id.nullable(), model: id })
  .refine(validCounts);
type Usage = z.infer<typeof tokens>;

function sum(rows: Usage[]) {
  const total = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 };
  for (const t of rows) {
    total.inputTokens += t.inputTokens;
    total.cachedInputTokens += t.cachedInputTokens;
    total.outputTokens += t.outputTokens;
    total.reasoningOutputTokens += t.reasoningOutputTokens;
  }
  return total;
}

type Lines = AsyncIterableIterator<string>;
async function response(lines: Lines, expected: number) {
  while (true) {
    const next = await lines.next();
    if (next.done) throw Error();
    const m = message.parse(JSON.parse(next.value));
    if (m.id === undefined) continue;
    if (m.id !== expected || m.method || m.error) throw Error();
    return m.result;
  }
}

type Experiment = { mode: InstallMode; instructions?: string };
// Only approve the exact, freshly generated commands inside this disposable home.
export async function configureBenchmark(
  project: Project,
  routed: boolean,
  automatic?: string,
  experiment?: Experiment,
) {
  if (experiment && (!routed || automatic)) throw Error();
  const { dir, home, cwd } = project;
  const bin = join(dir, ".local/bin");
  mkdirSync(bin, { recursive: true });
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "benchmark-hook.ts")],
    target: "bun",
    outdir: bin,
  });
  if (!build.success) throw Error();
  writeFileSync(
    join(bin, "observe"),
    `#!/bin/sh\nexec "${process.execPath}" --no-env-file "$HOME/.local/bin/benchmark-hook.js"\n`,
    { mode: 0o700 },
  );
  const observer = join(home, "hooks.json");
  writeFileSync(
    observer,
    JSON.stringify({
      hooks: {
        PostModelRequest: [{ hooks: [{ type: "command", command: diagnostic, timeout: 10 }] }],
      },
    }),
  );
  const config = join(home, "config.toml");
  const expected = new Map([[observer, diagnostic]]);
  if (routed) {
    install(cwd, experiment?.mode);
    if (automatic) {
      writeFileSync(join(cwd, ".codex/router.json"), JSON.stringify({ followUps: true }));
      writeFileSync(join(bin, "codex-router"), automatic, { mode: 0o700 });
    } else {
      const route = await hook(
        JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt: "Synthetic benchmark", cwd }),
        async () => ({ ...selected, confidence: {}, inputTokens: null, latencyMs: 0 }),
      );
      if (!route.hookSpecificOutput) throw Error();
      if (experiment?.instructions)
        route.hookSpecificOutput.additionalContext = experiment.instructions;
      // Replay the fixed instructions. The executable has no credentials or network path.
      writeFileSync(
        join(bin, "codex-router"),
        `#!/bin/sh
case "$*" in
  hook) cat <<'END'
${JSON.stringify(route)}
END
  ;;
  "${retry}") echo '${JSON.stringify(escalation)}' ;;
  *) exit 1 ;;
esac
`,
        { mode: 0o700 },
      );
    }
    expected.set(join(cwd, hooks), routerCommand + " hook");
    writeFileSync(config, `[projects.${JSON.stringify(cwd)}]\ntrust_level = "trusted"\n`);
  }
  await withServer(project, routed ? "routed" : "observed", async (lines, send) => {
    send(
      "initialize",
      {
        clientInfo: { name: "router_benchmark", version },
        capabilities: { experimentalApi: true },
      },
      1,
    );
    await response(lines, 1);
    send("initialized", {});
    send("hooks/list", { cwds: [cwd] }, 2);
    const data = z
      .object({
        data: z.tuple([
          z.object({
            errors: z.array(z.unknown()).length(0),
            hooks: z.array(
              z.object({
                sourcePath: id,
                command: id,
                enabled: z.literal(true),
                key: id,
                currentHash: id,
              }),
            ),
          }),
        ]),
      })
      .parse(await response(lines, 2));
    for (const h of data.data[0].hooks) {
      if (expected.get(h.sourcePath) !== h.command) throw Error();
      expected.delete(h.sourcePath);
      appendFileSync(
        config,
        `[hooks.state.${JSON.stringify(h.key)}]\ntrusted_hash = ${JSON.stringify(h.currentHash)}\n`,
      );
    }
    if (expected.size) throw Error();
  });
}

export const participant = tokens
  .extend({ profile: id, requests: z.int().positive() })
  .refine((p) => validCounts(p) && p.inputTokens > 0 && p.outputTokens > 0);
type Participant = z.infer<typeof participant>;
const checks = Object.keys(trials.tuning.expected).length;
// Observed event boundaries, not exclusive model time. Older runs have no split.
export const handoffSchema = z.strictObject({
  dispatchMs: count,
  dispatch: z.strictObject({ submissionMs: count, afterHookMs: count }).optional(),
  workerWindowMs: count.nullable(),
  finalizeMs: count.nullable(),
  waits: count,
});
type Handoff = z.infer<typeof handoffSchema>;
export function validHandoff(r: { arm: Arm; turnMs: number; handoff?: Handoff }) {
  if (!r.handoff) return true;
  const { dispatchMs, workerWindowMs, finalizeMs } = r.handoff;
  if (r.arm !== "routed" || dispatchMs > r.turnMs) return false;
  const split = r.handoff.dispatch;
  if (split && split.submissionMs + split.afterHookMs !== dispatchMs) return false;
  if (workerWindowMs === null || finalizeMs === null)
    return workerWindowMs === null && finalizeMs === null;
  return dispatchMs + workerWindowMs + finalizeMs === r.turnMs;
}

export const resultSchema = z
  .object({
    arm: z.enum(["direct", "routed"]),
    turnMs: z.int().positive(),
    handoff: handoffSchema.optional(),
    task: z.enum(codingTasks).optional(),
    correct: count,
    checks: z.int().positive(),
    retries: count.max(1),
    participants: z.array(participant),
  })
  .refine(validHandoff)
  .refine((r) => {
    if (r.correct > r.checks || r.checks !== (r.task ? codingSpecs[r.task].cases.length : checks))
      return false;
    if (r.arm === "direct")
      return (
        r.retries === 0 &&
        r.participants.length === 1 &&
        r.participants[0]?.profile === baseline.name
      );
    return (
      r.participants.length === 2 + r.retries &&
      r.participants[0]?.profile === coordinator.name &&
      r.participants[1]?.profile === selected.name &&
      (!r.retries || r.participants[2]?.profile === escalation.name)
    );
  });

// Standard credits per million tokens, frozen for the 20 Dec 2026 pilot.
// https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business
const rates = {
  "gpt-6.2-sol": { input: 50, cached: 2.5, output: 250 },
  "gpt-6.3-astra": { input: 200, cached: 10, output: 1000 },
};
export function standardCredits(p: Participant) {
  const rate = rates[worker(p.profile).model];
  return (
    ((p.inputTokens - p.cachedInputTokens) * rate.input +
      p.cachedInputTokens * rate.cached +
      p.outputTokens * rate.output) /
    1_000_000
  );
}

type Run = z.infer<typeof resultSchema>;
// Keep historical summaries unchanged and never average unavailable splits as zero.
function handoffSummary(turns: Run[]) {
  const measured = turns.flatMap((t) => (t.handoff ? [t.handoff] : []));
  if (!measured.length) return {};
  const splits = measured.flatMap((m) => (m.dispatch ? [m.dispatch] : []));
  const complete = measured.filter((m) => m.workerWindowMs !== null);
  const mean = (key: "workerWindowMs" | "finalizeMs") =>
    complete.length ? complete.reduce((n, m) => n + m[key]!, 0) / complete.length : null;
  return {
    handoff: {
      measured: measured.length,
      complete: complete.length,
      waits: measured.reduce((n, m) => n + m.waits, 0),
      meanDispatchMs: measured.reduce((n, m) => n + m.dispatchMs, 0) / measured.length,
      ...(splits.length && {
        dispatch: {
          measured: splits.length,
          meanSubmissionMs: splits.reduce((n, m) => n + m.submissionMs, 0) / splits.length,
          meanAfterHookMs: splits.reduce((n, m) => n + m.afterHookMs, 0) / splits.length,
        },
      }),
      meanWorkerWindowMs: mean("workerWindowMs"),
      meanFinalizeMs: mean("finalizeMs"),
    },
  };
}

export function armSummary(runs: Run[], arm: Arm) {
  const turns = runs.filter((t) => t.arm === arm);
  const all = turns.flatMap((t) => t.participants);
  const credits = (participants: Participant[]) =>
    participants.reduce((n, p) => n + standardCredits(p), 0);
  return {
    passed: turns.filter((r) => r.correct === r.checks).length,
    turns: turns.length,
    retries: turns.reduce((n, t) => n + t.retries, 0),
    meanTurnMs: turns.reduce((n, t) => n + t.turnMs, 0) / turns.length,
    ...handoffSummary(turns),
    meanStandardCredits: credits(all) / turns.length,
    coordinatorCredits: arm === "routed" ? credits(turns.map((t) => t.participants[0]!)) : 0,
    retryCredits: credits(turns.flatMap((t) => t.participants.slice(2))),
    ...sum(all),
  };
}
export function compare(runs: Run[]) {
  const direct = armSummary(runs, "direct"),
    routed = armSummary(runs, "routed");
  return {
    direct,
    routed,
    estimatedSavingsPercent: runs.every((r) => r.correct === r.checks)
      ? 100 * (1 - routed.meanStandardCredits / direct.meanStandardCredits)
      : null,
  };
}

function validateBlock(raw: unknown, task?: CodingTask) {
  const runs = z.array(resultSchema).length(order.length).parse(raw);
  if (runs.some((run, i) => run.arm !== order[i] || run.task !== task))
    throw Error("Unexpected task or trial order");
  return runs;
}

export function summarize(raw: unknown) {
  return compare(validateBlock(raw));
}

export function summarizeCoding(raw: unknown) {
  const rows = z
    .array(z.unknown())
    .length(order.length * codingTasks.length)
    .parse(raw);
  const blocks = codingTasks.map((task, i) =>
    validateBlock(rows.slice(i * order.length, (i + 1) * order.length), task),
  );
  return {
    tasks: blocks.map((runs, i) => ({ task: codingTasks[i], ...compare(runs) })),
    overall: compare(blocks.flat()),
  };
}

// A successful wait RPC can also mean the wait timed out. Require an explicit
// terminal status for the child named in the coordinator's wait.
const waitResult = z.object({
  senderThreadId: id,
  receiverThreadIds: z.array(id),
  agentsStates: z.record(id, z.object({ status: id })),
});

export function evidence(
  arm: Arm,
  automatic?: () => typeof selected,
  previous?: { requests: Set<string>; children: Set<string> },
) {
  const stronger = automatic ? worker("routed_astra_max") : escalation;
  const routed = arm === "routed";
  const threads = new Map<string, typeof baseline>();
  const completed = new Set<string>();
  const commands = new Set<string>();
  let root = "",
    turn = "",
    retries = 0;
  let dispatchMs = 0,
    waits = 0;
  let completedAt: number | undefined;
  let handoff: Handoff | undefined;
  // The engine can start a worker without reporting a separate spawn tool call.
  // Keep the entire hook-to-worker interval together, including coordinator work.
  let submissionMs: number | null | undefined;
  // Duplicate wait and lifecycle reports must not move the completion boundary.
  function markComplete(child: string, elapsedMs: number) {
    if (!completed.has(child)) {
      completed.add(child);
      if (completed.size === threads.size) completedAt = elapsedMs;
    }
  }
  const observer: TrialObserver = {
    routed,
    pending: () => completed.size !== threads.size,
    onShell(thread, item) {
      if (!root && threads.has(thread)) commands.add(hash(JSON.stringify([thread, item])));
    },
    onSubmission(elapsedMs) {
      // Only a unique submission before the first worker provides a boundary.
      submissionMs = submissionMs === undefined && !threads.size ? elapsedMs : null;
    },
    onComplete(thread, turnId, elapsedMs) {
      if (threads.size !== Number(routed) + retries) throw new CompletionError("missing start");
      if (threads.has(thread)) throw new CompletionError("conflict");
      root = thread;
      turn = turnId;
      if (routed) {
        // Freeze at parent completion. Late evidence can verify a worker, but
        // cannot tell us when it finished relative to the final reply.
        const end = completed.size === threads.size ? completedAt : undefined;
        handoff = {
          dispatchMs,
          ...(submissionMs != null &&
            submissionMs <= dispatchMs && {
              dispatch: { submissionMs, afterHookMs: dispatchMs - submissionMs },
            }),
          workerWindowMs: end === undefined ? null : end - dispatchMs,
          finalizeMs: end === undefined ? null : elapsedMs - end,
          waits,
        };
      }
    },
    onItem(item, sender, elapsedMs) {
      if (
        item.type === "collabAgentToolCall" &&
        item.tool === "wait" &&
        item.status === "completed"
      ) {
        if (!root) waits++;
        const wait = waitResult.parse(item);
        if (wait.senderThreadId !== sender) throw new CompletionError("conflict");
        for (const child of wait.receiverThreadIds) {
          if (!threads.has(child)) throw new CompletionError("conflict");
          const status = wait.agentsStates[child]?.status;
          if (status === undefined) continue;
          if (status === "completed") markComplete(child, elapsedMs);
          else if (status === "running" || status === "pendingInit") completed.delete(child);
          else throw new CompletionError("interrupted");
        }
        return;
      }
      if (root && item.type !== "subAgentActivity") {
        if (item.type === "commandExecution" || item.type === "collabAgentToolCall")
          throw new CompletionError("conflict");
        return;
      }
      if (
        item.type === "commandExecution" &&
        typeof item.command === "string" &&
        item.command.includes(automatic ? "retry " + automatic().name + " complexity" : retry)
      ) {
        if (
          item.exitCode !== 0 ||
          !routed ||
          completed.size !== 1 ||
          retries ||
          (automatic && automatic().name === stronger.name) ||
          typeof item.aggregatedOutput !== "string"
        )
          throw Error();
        z.strictObject({
          name: z.literal(stronger.name),
          model: z.literal(stronger.model),
          effort: z.literal(stronger.effort),
        }).parse(JSON.parse(item.aggregatedOutput));
        retries++;
      }
      if (item.type !== "subAgentActivity") return;
      const child = id.parse(item.agentThreadId);
      if (item.kind === "interrupted") throw new CompletionError("interrupted");
      if (root && item.kind !== "completed") throw new CompletionError("conflict");
      if (item.kind !== "started") {
        const role = threads.get(child);
        if (
          !role ||
          (item.model != null && item.model !== role.model) ||
          (item.reasoningEffort != null && item.reasoningEffort !== role.effort)
        )
          throw new CompletionError("conflict");
        if (item.kind === "completed") markComplete(child, elapsedMs);
        else if (item.kind === "interacted") completed.delete(child);
        else throw new CompletionError("conflict");
        return;
      }
      const role = threads.size === 0 ? (automatic ? automatic() : selected) : stronger;
      if (
        !routed ||
        threads.size !== retries ||
        threads.has(child) ||
        item.model !== role.model ||
        item.reasoningEffort !== role.effort
      )
        throw new CompletionError("conflict");
      if (!threads.size) dispatchMs = elapsedMs;
      threads.set(child, role);
    },
  };
  function collect(raw: unknown, reported: Usage) {
    const rows = z.array(row).parse(raw);
    if (
      rows.some((r) => previous?.requests.has(r.request)) ||
      [...threads.keys()].some((child) => previous?.children.has(child)) ||
      new Set(rows.map((r) => r.request)).size !== rows.length ||
      completed.size !== threads.size ||
      !root ||
      !turn ||
      threads.size !== Number(routed) + retries ||
      threads.has(root)
    )
      throw Error();
    const all = new Map([[root, routed ? coordinator : baseline], ...threads]);
    const participants: Participant[] = [];
    for (const [thread, role] of all) {
      const samples = rows.filter((s) => s.thread === hash(thread));
      if (
        !samples.length ||
        samples.some(
          (s) =>
            s.model !== role.model ||
            (thread === root ? s.role !== null || s.turn !== hash(turn) : s.role !== role.name),
        )
      )
        throw Error();
      const totals = sum(samples);
      if (!totals.inputTokens || !totals.outputTokens) throw Error();
      if (
        thread === root &&
        (Object.keys(totals) as (keyof Usage)[]).some((key) => totals[key] !== reported[key])
      )
        throw Error();
      participants.push({ profile: role.name, requests: samples.length, ...totals });
    }
    if (participants.reduce((n, p) => n + p.requests, 0) !== rows.length) throw Error();
    for (const r of rows) previous?.requests.add(r.request);
    for (const child of threads.keys()) previous?.children.add(child);
    return { participants, retries, ...(handoff && { handoff }) };
  }
  return { observer, collect, workerCommands: () => commands.size || null };
}

export async function measure(
  arm: Arm,
  coding?: { task: CodingTask; grader: string },
  experiment?: Experiment,
) {
  return inProject(coding?.task ?? "tuning", async (project) => {
    const routed = arm === "routed";
    await configureBenchmark(project, routed, undefined, experiment);
    return withServer(project, routed ? "routed" : "observed", async (lines, send) => {
      const { observer, collect } = evidence(arm);
      const result = await runTrial(
        coding ?? "tuning",
        (routed ? coordinator : baseline).name,
        project.cwd,
        lines,
        send,
        observer,
      );
      const raw = readFileSync(join(project.dir, ".local/bin/usage.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      const { turnMs, correct, checks } = result;
      return resultSchema.parse({
        ...(coding && { task: coding.task }),
        arm,
        turnMs,
        correct,
        checks,
        ...collect(raw, result),
      });
    });
  });
}

async function runBlock(runs: Run[], coding?: { task: CodingTask; grader: string }) {
  for (const arm of order) {
    const run = await measure(arm, coding);
    runs.push(run);
    console.log(JSON.stringify(run));
  }
}

async function benchmark(flag: string, coding: boolean) {
  const runs: Run[] = [];
  if (coding) {
    if (flag === "--replay") {
      const rows = (await Bun.stdin.text())
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as unknown);
      // A completed run also prints a summary. Recalculate it from the measured rows.
      if (
        rows.length === order.length * codingTasks.length + 1 &&
        z.object({ overall: z.object({}) }).safeParse(rows.at(-1)).success
      )
        rows.pop();
      return summarizeCoding(rows);
    }
    return withGrader(async (grader) => {
      const verified = checkCoding(grader);
      if (flag === "--offline") return { fixtures: verified };
      for (const task of codingTasks) await runBlock(runs, { task, grader });
      return summarizeCoding(runs);
    });
  }
  if (flag === "--offline")
    return summarize(
      await Bun.file(join(import.meta.dir, "../docs/subscription-pilot.json")).json(),
    );
  await runBlock(runs);
  return summarize(runs);
}

if (import.meta.main) {
  const [flag, suite, ...extra] = process.argv.slice(2);
  if (
    extra.length ||
    (suite !== undefined && suite !== "coding") ||
    (flag !== "--offline" && flag !== "--workers" && !(flag === "--replay" && suite === "coding"))
  ) {
    console.error(
      "Choose --offline or --workers [coding]. Worker mode uses ChatGPT subscription capacity for 4 pilot turns or 12 coding turns. Use --replay coding with saved JSON lines on stdin.",
    );
    process.exitCode = 1;
  } else {
    try {
      console.log(JSON.stringify(await benchmark(flag, suite === "coding")));
    } catch (error) {
      if (error instanceof CompletionError) console.error(error.message);
      console.error("Could not verify the benchmark. Stopped without a comparison.");
      process.exitCode = 1;
    }
  }
}
