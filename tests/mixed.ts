import { z } from "zod";
import { estimatedStandardUsd } from "../src/decision";
import { armSummary, standardCredits } from "./benchmark";
import { withGrader } from "./coding";
import { casesFor, checkMixed, plan, variants, workloads, type Variant } from "./mixed-cases";
import { measurement, runChat, type Selection } from "./sessions";

const entry = z
  .strictObject({
    task: z.enum(workloads),
    step: z.int().positive(),
    variant: z.enum(variants),
    source: z.enum(["direct", "live", "replay"]),
    observedCommands: z.int().positive().nullable(),
    run: measurement,
  })
  .refine(({ variant, source, run, observedCommands }) => {
    if (variant === "direct")
      return source === "direct" && run.arm === "direct" && observedCommands !== null;
    if (!run.decision || !run.handoff || source === "direct") return false;
    return source === "live" || (run.decision.latencyMs === 0 && run.decision.inputTokens === null);
  });
type Entry = z.infer<typeof entry>;

export const schedule = plan.flatMap(([task, order]) => {
  const first = order.find((v) => v !== "direct");
  return order.map(
    (variant) =>
      ({
        task,
        variant,
        source: variant === "direct" ? "direct" : variant === first ? "live" : "replay",
      }) as const,
  );
});
const expected = schedule.flatMap((chat) =>
  casesFor(chat.task).map(({ checks }, i) => ({ ...chat, step: i + 1, checks })),
);
const budget = {
  subscriptionTurns: expected.length,
  decisionsRequests: expected.filter((r) => r.source === "live").length,
};

export function summarizeMixed(raw: unknown) {
  const rows = z.array(entry).length(expected.length).parse(raw);
  const picks = new Map<string, Selection>();
  let prior: string | null = null;
  for (const [i, row] of rows.entries()) {
    const { task, variant, source, step, checks } = expected[i]!;
    if (
      row.task !== task ||
      row.variant !== variant ||
      row.source !== source ||
      row.step !== step ||
      row.run.checks !== checks
    )
      throw Error();
    if (step === 1) prior = null;
    const d = row.run.decision;
    if (!d) continue;
    if (d.prior !== prior) throw Error();
    prior = d.profile;
    const key = task + step;
    if (source === "live") picks.set(key, d);
    else if (picks.get(key)?.profile !== d.profile) throw Error();
  }
  const decisions = [...picks.values()];
  const inputTokens = decisions.reduce((n, d) => n + (d.inputTokens ?? 0), 0);
  const reported = decisions.filter((d) => d.inputTokens !== null).length;
  function summary(variant: Variant) {
    const group = rows.filter((row) => row.variant === variant);
    const runs = group.map((r) => r.run);
    const metrics = armSummary(runs, variant === "direct" ? "direct" : "routed");
    const workers = runs.flatMap((r) => r.participants.slice(1));
    const windows = runs.flatMap((r) =>
      r.handoff?.workerWindowMs != null ? [r.handoff.workerWindowMs] : [],
    );
    const controls = group.filter((r) => r.source === "replay");
    const omitted = controls.reduce((n, row) => n + picks.get(row.task + row.step)!.latencyMs, 0);
    return {
      ...metrics,
      correct: runs.reduce((n, r) => n + r.correct, 0),
      checks: runs.reduce((n, r) => n + r.checks, 0),
      replayed: controls.length,
      estimatedMeanWithDecisionsMs: metrics.meanTurnMs + omitted / group.length,
      mainRequests: runs.reduce((n, r) => n + r.participants[0]!.requests, 0),
      commandCoverage: group.filter((r) => r.observedCommands !== null).length,
      observedCommands: group.reduce((n, r) => n + (r.observedCommands ?? 0), 0) || null,
      workers: workers.length
        ? {
            requests: workers.reduce((n, w) => n + w.requests, 0),
            inputTokens: workers.reduce((n, w) => n + w.inputTokens, 0),
            outputTokens: workers.reduce((n, w) => n + w.outputTokens, 0),
            standardCredits: workers.reduce((n, w) => n + standardCredits(w), 0),
            windows: windows.length,
            windowMs: windows.length ? windows.reduce((a, b) => a + b) : null,
          }
        : null,
    };
  }
  const direct = summary("direct"),
    current = summary("current"),
    grouped = summary("grouped");
  const savings = (other: typeof direct) =>
    direct.correct === direct.checks && other.correct === other.checks
      ? 100 * (1 - other.meanStandardCredits / direct.meanStandardCredits)
      : null;
  return {
    direct,
    current,
    grouped,
    estimatedSavingsPercent: { current: savings(current), grouped: savings(grouped) },
    decisions: {
      requests: decisions.length,
      reported,
      inputTokens,
      estimatedStandardUsd: reported ? estimatedStandardUsd(inputTokens) : null,
      totalMs: decisions.reduce((n, d) => n + d.latencyMs, 0),
      profiles: decisions.map((d) => d.profile),
    },
  };
}

async function mixed(args: string[]) {
  if (args.length === 1 && args[0] === "--replay") {
    const rows = (await Bun.stdin.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as unknown);
    if (
      rows.length === expected.length + 1 &&
      z.object({ current: z.object({}), grouped: z.object({}) }).safeParse(rows.at(-1)).success
    )
      rows.pop();
    return summarizeMixed(rows);
  }
  const offline = args.length === 1 && args[0] === "--offline";
  if (
    !offline &&
    !(args.length === 2 && args[0] === "--workers" && args[1] === "--credits-checked")
  )
    throw Error();
  if (budget.subscriptionTurns !== 18 || budget.decisionsRequests !== 6) throw Error();
  return withGrader(async (grader) => {
    const fixtures = checkMixed(grader);
    if (offline) return { fixtures, ...budget };
    const rows: Entry[] = [];
    const recorded = new Map<string, Selection[]>();
    for (const { task, variant, source } of schedule) {
      const picks = recorded.get(task) ?? [];
      if (source === "live") recorded.set(task, picks);
      try {
        await runChat(
          task,
          casesFor(task),
          source === "replay" ? picks : source,
          grader,
          (run, index, observedCommands) => {
            const row = entry.parse({
              task,
              variant,
              source,
              step: index + 1,
              observedCommands,
              run,
            });
            if (run.checks !== expected[rows.length]?.checks) throw Error();
            if (source === "live" && run.decision) picks.push(run.decision);
            rows.push(row);
            console.log(JSON.stringify(row));
          },
          variant === "grouped",
        );
      } catch {
        console.error(
          `Stopped during ${task} (${variant}). Verified ${rows.length} of 18 turns. Unfinished turns can still consume credits.`,
        );
        throw Error();
      }
    }
    return summarizeMixed(rows);
  });
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await mixed(process.argv.slice(2))));
  } catch {
    console.error(
      "Mixed benchmark stopped. Use --offline, --replay or --workers --credits-checked (18 subscription turns and 6 Decisions requests).",
    );
    process.exitCode = 1;
  }
}
