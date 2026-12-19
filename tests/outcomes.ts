import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { version } from "../package.json";
import { worker } from "../src/decision";
import { workerFile } from "../src/installation";

export const probeRows = [
  "110110011",
  "001101110",
  "010000101",
  "001000111",
  "001010010",
  "101011101",
  "111101111",
  "000111011",
  "011100001",
];
export const probeCosts = [3, 2, 4, 2, 6, 1, 5, 4, 3];

// Freeze the answer keys before running any profile. Workers never see them.
export const trials = {
  schedules: {
    profiles: ["routed_astra_max", "routed_sol_xhigh", "routed_astra_xhigh"],
    task: [
      "Independently audit a concurrent scheduler and synthesize the minimum safe ordering constraints.",
      "Three flags A,B,C start at 1. Transactions 0,1,2,3 have (own,peer) pairs (A,B),(B,A),(C,B),(B,C) respectively.",
      "Each runs exactly three atomic steps in order: read own, read peer, then clear own to 0 iff BOTH earlier reads and current own are 1, otherwise no-op.",
      "All steps always occur. Enumerate every 12-digit schedule with three of each transaction ID. Each occurrence executes its next step.",
      "An outcome is the vector indexed by transaction ID of (first read,second read,did clear). A schedule is safe iff some serial execution",
      "(four contiguous blocks of three identical IDs, in any order) yields the same outcome. No real-time order constraint.",
      "Report total schedules, distinct outcomes, safe schedule count, number of schedules ending with all flags 0, and the smallest unsafe schedule as a base-4 integer.",
      "A chosen directed edge i->j requires the last i before the first j. Number the 12 possible edges from bit 0 in lexicographic (i,j) order excluding self-pairs.",
      "A valid mask admits at least one schedule and every admitted schedule is safe. Minimize selected bit count, then maximize admitted schedule count,",
      "then minimize mask integer. Report minimum bits, number of valid masks at that bit count before tie-breaking, winning admitted count and winning mask.",
    ].join(" "),
    expected: {
      schedules: 369600,
      outcomes: 25,
      safe: 52128,
      allOff: 185376,
      firstUnsafe: 88827,
      minimumBits: 2,
      validMinimumMasks: 3,
      admitted: 924,
      winningMask: 257,
    },
  },
  diagnosis: {
    profiles: ["routed_sol_high", "routed_astra_xhigh", "routed_astra_high"],
    task: [
      "Plan a minimum worst-case cost diagnostic for a service with exactly one of nine possible faults.",
      "Each fault has a row of normal binary probe results, columns numbered 0 to 8 from the left.",
      `Rows are ${probeRows.join(" ")}.`,
      `Probe costs in column order are ${probeCosts.join(",")}. Each probe may run at most once per path.`,
      "An adversary may flip at most one observed bit across the whole path, including the possibility of no flip.",
      "You must identify the fault with certainty. Stop immediately when only one fault is possible.",
      "Compute the optimal adaptive worst-case total cost, and a mask summing 2^i for ALL optimal first probes i.",
      "Use the smallest-index locally minimax probe at every tie. For this canonical tree report its first probe index,",
      "the optimal additional worst-case costs after first observing 0 and 1 respectively, and its number of reachable leaves",
      "(distinct terminal observation paths). Also compute the cheapest cost of a fixed probe set paid in full before any observations.",
    ].join(" "),
    expected: {
      adaptiveCost: 21,
      optimalFirstMask: 104,
      firstProbe: 3,
      afterZero: 19,
      afterOne: 18,
      leaves: 56,
      fixedCost: 30,
    },
  },
  tuning: {
    profiles: ["routed_sol_medium", "routed_sol_xhigh"],
    task: "Analyze trials.csv. Each configuration has five throughput observations per workload. Discard a configuration if ANY workload has p99 above 220 or nonzero errors. Rank survivors by highest minimum of the three workload medians, then highest sum of those medians, then smallest configuration ID. Return survivor count, winner ID, its minimum and sum, and runner-up ID.",
    expected: { survivors: 11, winner: 14, minimum: 791, sum: 2533, runnerUp: 12 },
  },
  convergence: {
    profiles: ["routed_astra_high", "routed_astra_xhigh", "routed_astra_max", "routed_sol_max"],
    task: "Audit a replica merge over states (clock 0..2, deleted 0..1, site 0..2), encoded as 6*clock+3*deleted+site. The specification takes the lexicographic maximum of the tuple. The implementation uses it except when clocks are equal and odd and the deletion flags differ, when it keeps the left operand. Exhaust all ordered triples of state IDs (a,b,c), including repeats. Compare both binary parenthesizations to an independent specification. Return total triples, counts of incorrect left and right folds, count where the two folds disagree, the smallest 324*a+18*b+c with that disagreement, and the number of ordered triples for which permuting the inputs changes the left fold result.",
    expected: {
      triples: 5832,
      wrongLeft: 243,
      wrongRight: 252,
      nonAssociative: 18,
      firstIndex: 2113,
      orderSensitive: 486,
    },
  },
} as const;
type Trial = keyof typeof trials;

export function trialOrder(task: Trial) {
  const profiles = trials[task].profiles;
  return task === "diagnosis" || task === "schedules"
    ? [...profiles, ...profiles.toReversed()]
    : profiles;
}

function isTrial(task: string | undefined): task is Trial {
  return task !== undefined && Object.hasOwn(trials, task);
}

export function tuningData() {
  const csv = ["config,workload,p99,errors,t0,t1,t2,t3,t4"];
  for (let c = 1; c <= 16; c++) {
    for (let w = 1; w <= 3; w++) {
      const rate = 500 + 27 * c + 11 * w - ((c * 7 + w * 5) % 11) * 13;
      const samples = Array.from(
        { length: 5 },
        (_, j) => rate + ((c * 23 + w * 29 + j * 17) % 47) - (j === (c + w) % 5 ? 160 : 0),
      );
      csv.push(
        [
          c,
          w,
          68 + c * 8 + w * 7 + ((c * w * 11) % 37),
          Number((3 * c + 7 * w) % 17 === 0),
          ...samples,
        ].join(","),
      );
    }
  }
  return csv.join("\n") + "\n";
}

export function score(trial: Trial, answer: unknown) {
  const fields = Object.entries(trials[trial].expected);
  const values = z.record(z.string(), z.int()).safeParse(answer);
  const correct =
    values.success && Object.keys(values.data).length === fields.length
      ? fields.filter(([key, value]) => values.data[key] === value).length
      : 0;
  return { correct, checks: fields.length, passed: correct === fields.length };
}

const usage = z.object({
  inputTokens: z.int().positive(),
  cachedInputTokens: z.int().nonnegative(),
  outputTokens: z.int().positive(),
  reasoningOutputTokens: z.int().nonnegative(),
});
const message = z.object({
  id: z.union([z.int(), z.string()]).optional(),
  method: z.string().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  result: z.unknown().optional(),
  error: z.unknown().optional(),
});
const started = z.object({
  model: z.string(),
  reasoningEffort: z.string(),
  modelProvider: z.literal("openai"),
  thread: z.object({ id: z.string(), ephemeral: z.literal(true) }),
  approvalPolicy: z.literal("never"),
  sandbox: z.object({ type: z.literal("readOnly"), networkAccess: z.literal(false) }),
});

// Keep protocol verification separate from subprocess and credential handling so
// offline tests can replay synthetic events without starting a worker.
export async function runTrial(
  trial: Trial,
  profile: string,
  cwd: string,
  lines: AsyncIterable<string>,
  send: (method: string, params: object, id?: number) => void,
) {
  const spec = trials[trial];
  const role = worker(profile);
  const instructions = z
    .object({
      model: z.literal(role.model),
      model_reasoning_effort: z.literal(role.effort),
      developer_instructions: z.string().min(1),
    })
    .parse(Bun.TOML.parse(workerFile(role)));
  send(
    "initialize",
    {
      clientInfo: { name: "router_trials", title: "Router trials", version },
      capabilities: { experimentalApi: true },
    },
    1,
  );
  let threadId: string | undefined, turnId: string | undefined, answer: unknown;
  let nextResponse = 1;
  let tokens: z.infer<typeof usage> | undefined;
  let start = 0,
    commands = 0;
  for await (const line of lines) {
    const m = message.parse(JSON.parse(line));
    if (m.error || (m.method && m.id !== undefined))
      throw Error("Unexpected RPC or approval request");
    if (m.id !== undefined && (m.id !== nextResponse++ || m.id > 4))
      throw Error("Unexpected response order");
    if (m.id === 1) {
      send("initialized", {});
      send("account/read", { refreshToken: false }, 2);
    } else if (m.id === 2) {
      z.object({ account: z.object({ type: z.literal("chatgpt") }) }).parse(m.result);
      send(
        "thread/start",
        {
          cwd,
          ephemeral: true,
          approvalPolicy: "never",
          sandbox: "read-only",
          allowProviderModelFallback: false,
          model: role.model,
          config: { model_reasoning_effort: role.effort },
          developerInstructions: instructions.developer_instructions,
        },
        3,
      );
    } else if (m.id === 3) {
      const session = started.parse(m.result);
      if (session.model !== role.model || session.reasoningEffort !== role.effort) throw Error();
      threadId = session.thread.id;
      const fields = Object.keys(spec.expected);
      start = performance.now();
      send(
        "turn/start",
        {
          threadId,
          model: role.model,
          effort: role.effort,
          input: [
            {
              type: "text",
              text:
                spec.task +
                " Use a read-only shell calculation to verify the result, run only in this project and return only the required JSON.",
              text_elements: [],
            },
          ],
          outputSchema: {
            type: "object",
            properties: Object.fromEntries(fields.map((k) => [k, { type: "integer" }])),
            required: fields,
            additionalProperties: false,
          },
        },
        4,
      );
    } else if (m.id === 4) {
      turnId = z.object({ turn: z.object({ id: z.string() }) }).parse(m.result).turn.id;
    } else if (m.method === "model/rerouted") throw Error();
    else if (threadId && m.params?.threadId === threadId && turnId) {
      if (m.method === "turn/completed") {
        z.object({ id: z.literal(turnId), status: z.literal("completed") }).parse(m.params.turn);
        if (!tokens || !commands) throw Error("Missing execution evidence");
        return {
          trial,
          profile,
          model: role.model,
          effort: role.effort,
          commands,
          turnMs: Math.round(performance.now() - start),
          ...tokens,
          ...score(trial, answer),
        };
      }
      if (m.params.turnId !== turnId) continue;
      if (m.method === "thread/tokenUsage/updated") {
        const parsed = z.object({ total: usage }).safeParse(m.params.tokenUsage);
        tokens = parsed.success ? parsed.data.total : undefined;
      }
      if (m.method === "item/completed") {
        const item = z.record(z.string(), z.unknown()).parse(m.params.item);
        if (item.type === "commandExecution" && item.exitCode === 0) commands++;
        if (item.type === "collabAgentToolCall") throw Error();
        if (
          item.type === "agentMessage" &&
          (item.phase === "final_answer" || item.phase === null)
        ) {
          try {
            answer = JSON.parse(z.string().parse(item.text));
          } catch {
            answer = undefined;
          }
        }
      }
    }
  }
  throw Error();
}

async function measure(trial: Trial, profile: string) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "router-outcome-")));
  const cwd = join(dir, "project"),
    home = join(dir, "codex");
  try {
    mkdirSync(home, { mode: 0o700 });
    // Reuse ChatGPT sign-in without copying secrets, loading personal config or trusting a project.
    symlinkSync(
      join(process.env.CODEX_HOME || join(homedir(), ".codex"), "auth.json"),
      join(home, "auth.json"),
    );
    if (Bun.spawnSync(["git", "init", "-q", cwd], { stderr: "pipe" }).exitCode !== 0) throw Error();
    if (trial === "tuning") writeFileSync(join(cwd, "trials.csv"), tuningData());
    const proc = spawn(
      "codex",
      [
        "app-server",
        "--stdio",
        "--disable",
        "apps",
        "--disable",
        "hooks",
        "--disable",
        "multi_agent",
        "-c",
        'web_search="disabled"',
      ],
      {
        cwd,
        env: { PATH: process.env.PATH, HOME: dir, CODEX_HOME: home },
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    const exited = new Promise<void>((resolve) => {
      proc.once("error", () => resolve());
      proc.once("exit", () => resolve());
    });
    const timer = setTimeout(() => proc.kill("SIGKILL"), 180000);
    const lines = createInterface({ input: proc.stdout });
    const send = (method: string, params: object, id?: number) =>
      proc.stdin.write(JSON.stringify({ id, method, params }) + "\n");
    proc.stdin.on("error", () => proc.kill());
    try {
      return await runTrial(trial, profile, cwd, lines, send);
    } finally {
      lines.close();
      proc.stdin.end();
      proc.kill();
      await exited;
      clearTimeout(timer);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [flag, task, ...extra] = process.argv.slice(2);
  if (flag !== "--workers" || !isTrial(task) || extra.length) {
    console.error(
      "Choose --workers tuning, convergence, diagnosis or schedules. Uses ChatGPT subscription capacity.",
    );
    process.exitCode = 1;
  } else {
    for (const profile of trialOrder(task)) {
      try {
        console.log(JSON.stringify(await measure(task, profile)));
      } catch {
        console.error("Could not verify the worker trial for " + profile + ". Stopped.");
        process.exitCode = 1;
        break;
      }
    }
  }
}
