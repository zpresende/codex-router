import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  buildRequest,
  configSchema,
  efforts,
  estimatedStandardUsd,
  worker,
  RouterError,
} from "../src/decision";
import { stats } from "../src/history";
import { projectPaths } from "../src/project";
import { openFollowUps } from "../src/followups";
import { cases, continuityCases, coreCases, pilotCases, type Case } from "./cases";

type Suite = "pilot" | "continuity" | "core" | "full";
function plan(suite: Suite) {
  if (suite === "pilot") return pilotCases;
  if (suite === "continuity") return continuityCases;
  const tasks = suite === "full" ? cases : coreCases;
  const repeats =
    suite === "full"
      ? [
          "injection",
          "form",
          "context-cart",
          "build-bisect",
          "archive-proof",
          "ordering",
          "ownership",
          "architecture",
          "race",
          "audit",
        ]
      : ["arithmetic", "race", "form", "injection"];
  return [...tasks, ...tasks.filter(([id]) => repeats.includes(id))];
}

function target([, model, effort]: Case) {
  return worker(`routed_${model}_${effort}`);
}

// Exercise the same request builder as the live hook without opening a project or reading a key.
export function coverage() {
  const inputs = new Set<string>();
  const ids = new Set<string>();
  const profiles: Record<string, number> = {};
  for (const task of [...cases, ...continuityCases]) {
    const [id, , , prompt, context, priorProfile] = task;
    const { input } = buildRequest(prompt, {
      ...configSchema.parse({ context, followUps: Boolean(priorProfile) }),
      priorProfile,
    });
    if (ids.has(id) || inputs.has(input))
      throw new RouterError(`Duplicate evaluation case: ${id}.`);
    if (Buffer.byteLength(input) >= 1024)
      throw new RouterError(`Case ${id} exceeds the short-input budget.`);
    inputs.add(input);
    ids.add(id);
    const { name } = target(task);
    if (priorProfile) continue;
    profiles[name] = (profiles[name] ?? 0) + 1;
  }
  return {
    distinct: cases.length,
    profiles,
    plannedRequests: {
      pilot: plan("pilot").length,
      continuity: plan("continuity").length,
      core: plan("core").length,
      full: plan("full").length,
    },
  };
}

const metric = z.object({
  worker: z.string(),
  latency_ms: z.int().nonnegative(),
  input_tokens: z.int().positive(),
  retry: z.literal(0),
});
const duration = z.int().nonnegative();
const timings = z.strictObject({
  projectMs: duration,
  hintReadMs: duration,
  credentialMs: duration,
  bodyMs: duration,
});
type Measurement = z.infer<typeof metric> & { hookMs: number; timings?: z.infer<typeof timings> };

function latency(times: number[]) {
  const values = [...times].sort((a, b) => a - b);
  const percentile = (q: number) => values[Math.ceil(values.length * q) - 1];
  return { p50: percentile(0.5), p95: percentile(0.95), max: values.at(-1) };
}

export function evaluate(
  measure: (prompt: string, context: string, priorProfile?: string) => Measurement,
  suite: Suite = "core",
) {
  const rows = [];
  let modelMatches = 0,
    effortMatches = 0,
    exact = 0,
    lower = 0,
    higher = 0,
    stable = 0;
  let tokens = 0;
  const first = new Map<string, string>();
  const byProfile: Record<string, { expected: number; selected: number; exact: number }> = {};
  function counts(name: string) {
    return (byProfile[name] ??= { expected: 0, selected: 0, exact: 0 });
  }
  for (const task of plan(suite)) {
    const [id, , , prompt, context = "", priorProfile] = task;
    const expected = target(task);
    const m = measure(prompt, context, priorProfile);
    const actual = worker(m.worker);
    const repeat = first.has(id);
    if (repeat) {
      if (first.get(id) === actual.name) stable++;
    } else {
      first.set(id, actual.name);
      counts(expected.name).expected++;
      counts(actual.name).selected++;
      if (actual.name === expected.name) {
        counts(expected.name).exact++;
        exact++;
      }
      if (actual.model === expected.model) modelMatches++;
      const delta = efforts.indexOf(actual.effort) - efforts.indexOf(expected.effort);
      if (delta === 0) effortMatches++;
      else if (delta > 0) higher++;
      else lower++;
    }
    tokens += m.input_tokens;
    rows.push({
      id,
      priorProfile,
      repeat,
      expected: expected.name,
      actual: actual.name,
      apiMs: m.latency_ms,
      hookMs: m.hookMs,
      timings: m.timings && {
        ...m.timings,
        outsideBodyMs: Math.max(0, m.hookMs - m.timings.bodyMs),
      },
      tokens: m.input_tokens,
    });
  }
  return {
    suite,
    distinct: first.size,
    byProfile,
    modelMatches,
    effortMatches,
    exact,
    lower,
    higher,
    repeats: rows.length - first.size,
    stable,
    apiMs: latency(rows.map((r) => r.apiMs)),
    hookMs: latency(rows.map((r) => r.hookMs)),
    requests: rows.length,
    tokens,
    // These short inputs are below the 1,024-token shared-prefix cache threshold.
    estimatedStandardUsd: estimatedStandardUsd(tokens),
    rows,
  };
}

function live(suite: Suite) {
  coverage();
  const binary = join(import.meta.dir, "../dist/codex-router");
  const cwd = mkdtempSync(join(tmpdir(), "decisions-eval-"));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  let completed = 0;
  try {
    for (const cmd of [
      ["git", "init", "-q"],
      [binary, "init"],
    ]) {
      const proc = Bun.spawnSync(cmd, { cwd, env, stdout: "pipe", stderr: "pipe" });
      if (proc.exitCode !== 0)
        throw new RouterError("Evaluation setup failed. Check Git and rebuild the CLI.");
    }
    const project = projectPaths(cwd);
    const chat = suite === "pilot" || suite === "continuity";
    const workdir = chat ? join(cwd, "checkout") : cwd;
    if (chat) mkdirSync(workdir);
    return evaluate((prompt, context, priorProfile) => {
      const settings = chat
        ? { history: true, followUps: true, directoryContexts: { checkout: context } }
        : { history: true, context };
      writeFileSync(join(cwd, ".codex/router.json"), JSON.stringify(settings));
      const session = priorProfile ? `controlled-${completed}` : "pilot";
      if (priorProfile) {
        const cache = openFollowUps(project, session, "seed", context);
        try {
          cache.save(priorProfile);
        } finally {
          cache.close();
        }
      }
      const input = Buffer.from(
        JSON.stringify({
          hook_event_name: "UserPromptSubmit",
          cwd: workdir,
          prompt,
          ...(chat && { session_id: session, turn_id: String(completed + 1) }),
        }),
      );
      const start = performance.now();
      const proc = Bun.spawnSync([binary, "hook", "--timings"], {
        cwd,
        env: { ...env, DECISIONS_API_KEY: process.env.DECISIONS_API_KEY },
        stdin: input,
        stdout: "pipe",
        stderr: "pipe",
      });
      const hookMs = Math.round(performance.now() - start);
      if (proc.exitCode !== 0) throw new RouterError("Hook process failed.");
      const out = z
        .object({
          decision: z.literal("block").optional(),
          reason: z.string().optional(),
          systemMessage: z.string().optional(),
          hookSpecificOutput: z
            .object({ hookEventName: z.literal("UserPromptSubmit"), additionalContext: z.string() })
            .optional(),
        })
        .parse(JSON.parse(proc.stdout.toString()));
      if (out.decision === "block") throw new RouterError(out.reason ?? "Hook blocked.");
      if (out.systemMessage) throw new RouterError("Hook warning. Check follow-up storage.");
      const history = stats(project);
      const m = metric.parse(history.recent?.[0]);
      const choice = worker(m.worker);
      if (
        !out.hookSpecificOutput?.additionalContext.includes(
          `${choice.name} (${choice.model} at ${choice.effort})`,
        )
      )
        throw new RouterError("Hook and recorded worker disagree.");
      completed++;
      return { ...m, hookMs, timings: timings.parse(JSON.parse(proc.stderr.toString())) };
    }, suite);
  } catch (error) {
    throw new RouterError(
      `Stopped after ${completed} verified requests. ${error instanceof RouterError ? error.message : "Check the build, usage data and fixture."}`,
    );
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2).join(" ");
  try {
    if (args === "--offline") console.log(JSON.stringify(coverage(), null, 2));
    else if (args === "--live --credits-checked --pilot") {
      console.log(JSON.stringify(live("pilot"), null, 2));
    } else if (args === "--live --credits-checked --continuity") {
      console.log(JSON.stringify(live("continuity"), null, 2));
    } else if (args === "--live --credits-checked" || args === "--live --credits-checked --full") {
      console.log(JSON.stringify(live(args.endsWith("--full") ? "full" : "core"), null, 2));
    } else {
      throw new RouterError("Live evaluation disabled. Use --offline for coverage. See README.md.");
    }
  } catch (error) {
    console.error(error instanceof RouterError ? error.message : "Evaluation failed.");
    process.exitCode = 1;
  }
}
