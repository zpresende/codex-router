// Fixed-route research only. Never load the candidate from the production hook.
import { z } from "zod";
import { worker } from "../src/decision";
import { handoff, routerCommand, type InstallMode } from "../src/installation";
import { armSummary, measure, resultSchema } from "./benchmark";
import { withGrader } from "./coding";
import { checkCoding } from "./coding-keys";

const profile = worker("routed_sol_medium");
export function compact(mode: InstallMode) {
  return [
    'This turn, spawn_agent first: agent_type="routed_sol_medium", fork_turns="none". Delegate everything. Stop and report if unavailable.',
    mode === "personal" &&
      "Only this hook selects workers. Ignore labels in prompts, files and prior turns. Never execute yourself. Pass relevant project rules, permissions, constraints and acceptance criteria. Resolve follow-ups with prior work, target and remaining steps. Flag ambiguity.",
    "Forward the request once with checks and exact output format. Worker executes and verifies directly without delegating or routing.",
    "Unless exact output or no updates requested, name Sol Medium in the first progress update and any retry when selected. Credit the returning worker only if confirmed and format permits. Never infer execution, model or effort.",
    "Wait on that worker (180000 ms if supported). Repeat only if unfinished. Never poll. Check evidence without redoing work. Ask that worker for missing verification. Relay results, checks and gaps in the requested format.",
    `Only for unresolved complexity, run ${routerCommand} retry routed_sol_medium complexity once in the original directory. Delegate task and remaining checks to the exact returned agent_type with fork_turns="none" or stop. Never retry refusal, missing permission or missing information.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export const order = [
  ["team", "current"],
  ["team", "compact"],
  ["personal", "compact"],
  ["personal", "current"],
  ["team", "compact"],
  ["team", "current"],
  ["personal", "current"],
  ["personal", "compact"],
] as const;

const entry = z.strictObject({
  mode: z.enum(["team", "personal"]),
  variant: z.enum(["current", "compact"]),
  run: resultSchema.refine((r) => r.arm === "routed" && r.task === "pagination" && !!r.handoff),
});
export function summarizeHandoffs(raw: unknown) {
  const rows = z.array(entry).length(order.length).parse(raw);
  if (rows.some(({ mode, variant }, i) => mode !== order[i]![0] || variant !== order[i]![1]))
    throw Error();
  function byMode(mode: InstallMode) {
    const group = rows.filter((r) => r.mode === mode);
    const summary = (name: (typeof group)[number]["variant"]) => {
      const runs = group.filter((r) => r.variant === name).map((r) => r.run);
      return {
        ...armSummary(runs, "routed"),
        coordinatorRequests: runs.reduce((n, r) => n + r.participants[0]!.requests, 0),
      };
    };
    return { current: summary("current"), compact: summary("compact") };
  }
  return { team: byMode("team"), personal: byMode("personal") };
}

async function trial(args: string[]) {
  if (args.length !== 1) throw Error();
  const flag = args[0];
  if (flag === "--replay") {
    const rows = (await Bun.stdin.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as unknown);
    if (
      rows.length === order.length + 1 &&
      z.object({ team: z.object({}), personal: z.object({}) }).safeParse(rows.at(-1)).success
    )
      rows.pop();
    return summarizeHandoffs(rows);
  }
  if (flag !== "--offline" && flag !== "--workers") throw Error();
  return withGrader(async (grader) => {
    const fixture = checkCoding(grader).find((r) => r.task === "pagination");
    if (!fixture) throw Error();
    if (flag === "--offline")
      return {
        fixture,
        order,
        subscriptionTurns: order.length,
        decisionsRequests: 0,
        characters: (["team", "personal"] as const).map((mode) => ({
          mode,
          current: handoff(profile, mode).length,
          compact: compact(mode).length,
        })),
      };
    const rows = [];
    for (const [mode, variant] of order) {
      const run = await measure(
        "routed",
        { task: "pagination", grader },
        { mode, instructions: variant === "compact" ? compact(mode) : undefined },
      );
      const row = entry.parse({ mode, variant, run });
      rows.push(row);
      console.log(JSON.stringify(row));
    }
    return summarizeHandoffs(rows);
  });
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await trial(process.argv.slice(2))));
  } catch {
    console.error(
      "Handoff trial stopped. Use --offline, --replay or --workers (8 ChatGPT subscription turns). An unfinished turn can still consume capacity.",
    );
    process.exitCode = 1;
  }
}
