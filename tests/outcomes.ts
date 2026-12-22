import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { version } from "../package.json";
import { worker } from "../src/decision";
import { codingRequest, grade, writeCodingProject, type FixtureTask } from "./coding";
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
export const message = z.object({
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

type SendRpc = (method: string, params: object, id?: number) => void;
export type TrialObserver = {
  routed: boolean;
  onSubmission: (elapsedMs: number) => void;
  onShell?: (thread: string, item: string) => void;
  onItem: (item: Record<string, unknown>, sender: string, elapsedMs: number) => void;
  pending: () => boolean;
  onComplete: (thread: string, turn: string, elapsedMs: number) => void;
};

// Do not expose app-server payloads or thread IDs in benchmark diagnostics.
export class CompletionError extends Error {
  constructor(reason: "timeout" | "closed" | "missing start" | "interrupted" | "conflict") {
    super(`Worker completion could not be verified (${reason}).`);
  }
}

// A read can hang even if no more lines arrive. Use one absolute deadline after
// coordinator completion, including when unrelated notifications keep arriving.
async function* trialLines(
  lines: AsyncIterable<string>,
  deadline: () => number | undefined,
  keepOpen: boolean,
) {
  const stream = lines[Symbol.asyncIterator]();
  try {
    for (;;) {
      const end = deadline();
      if (end === undefined) {
        const next = await stream.next();
        if (next.done) return;
        yield next.value;
        continue;
      }
      const remaining = end - performance.now();
      if (remaining <= 0) throw new CompletionError("timeout");
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new CompletionError("timeout")), remaining);
        });
        const next = await Promise.race([stream.next(), timeout]);
        if (performance.now() >= end) throw new CompletionError("timeout");
        if (next.done) throw new CompletionError("closed");
        yield next.value;
      } finally {
        clearTimeout(timer);
      }
    }
  } finally {
    // An async generator's return can queue behind a stalled next(). The server
    // owner closes readline and terminates the child even if that read never ends.
    if (!keepOpen) void stream.return?.().catch(() => {});
  }
}

export function numericRequest(trial: Trial, includeFields: boolean) {
  const spec = trials[trial];
  const fields = Object.keys(spec.expected);
  return {
    text:
      spec.task +
      (includeFields ? " Required integer fields: " + fields.join(", ") + "." : "") +
      " Use a read-only shell calculation to verify the result, run only in this project and return only the required JSON.",
    outputSchema: {
      type: "object",
      properties: Object.fromEntries(fields.map((k) => [k, { type: "integer" }])),
      required: fields,
      additionalProperties: false,
    },
  };
}

// Only a session benchmark reuses the iterator and thread. App-server token totals
// accumulate across submissions, while the observer measures individual requests.
export type Conversation = {
  thread?: string;
  turns: Set<string>;
  total?: z.infer<typeof usage>;
};

// Keep protocol verification separate from subprocess and credential handling so
// offline tests can replay synthetic events without starting a worker.
export async function runTrial(
  trial: Trial | { task: FixtureTask; grader: string; text?: string; cases?: [unknown, unknown][] },
  profile: string,
  cwd: string,
  lines: AsyncIterable<string>,
  send: SendRpc,
  observer?: TrialObserver,
  completionGraceMs = 2000,
  chat?: Conversation,
) {
  const role = worker(profile);
  const instructions = z
    .object({
      model: z.literal(role.model),
      model_reasoning_effort: z.literal(role.effort),
      developer_instructions: z.string().min(1),
    })
    .parse(Bun.TOML.parse(workerFile(role)));
  if (!chat?.thread)
    send(
      "initialize",
      {
        clientInfo: { name: "router_trials", title: "Router trials", version },
        capabilities: { experimentalApi: true },
      },
      1,
    );
  let threadId = chat?.thread,
    turnId: string | undefined,
    answer: unknown;
  const rpc = 4 + (chat?.turns.size ?? 0);
  let nextResponse = threadId ? rpc : 1;
  let tokens: z.infer<typeof usage> | undefined;
  let start = 0,
    commands = 0;
  let ended: number | undefined;
  function submit() {
    const request =
      typeof trial === "string"
        ? numericRequest(trial, Boolean(observer))
        : codingRequest(trial.task);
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
            text: typeof trial === "string" ? request.text : (trial.text ?? request.text),
            text_elements: [],
          },
        ],
        outputSchema: request.outputSchema,
      },
      rpc,
    );
  }
  if (threadId) submit();
  for await (const line of trialLines(
    lines,
    () => (ended === undefined ? undefined : ended + completionGraceMs),
    !!chat,
  )) {
    const m = message.parse(JSON.parse(line));
    if (m.error || (m.method && m.id !== undefined))
      throw Error("Unexpected RPC or approval request");
    if (m.id !== undefined && (m.id !== nextResponse++ || m.id > rpc))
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
          developerInstructions: observer ? undefined : instructions.developer_instructions,
        },
        3,
      );
    } else if (m.id === 3) {
      const session = started.parse(m.result);
      if (session.model !== role.model || session.reasoningEffort !== role.effort) throw Error();
      threadId = session.thread.id;
      if (chat) chat.thread = threadId;
      submit();
    } else if (m.id === rpc) {
      turnId = z.object({ turn: z.object({ id: z.string().min(1) }) }).parse(m.result).turn.id;
      if (chat?.turns.has(turnId)) throw Error("Duplicate turn");
    } else if (m.method === "model/rerouted") throw Error();
    else if (observer && m.method === "hook/completed") {
      const run = z
        .object({ status: z.literal("completed"), eventName: z.string().optional() })
        .parse(m.params?.run);
      if (
        ended === undefined &&
        turnId &&
        threadId &&
        m.params?.threadId === threadId &&
        m.params.turnId === turnId &&
        run.eventName === "userPromptSubmit"
      )
        observer.onSubmission(Math.round(performance.now() - start));
    } else if (
      observer?.onShell &&
      ended === undefined &&
      turnId &&
      m.method === "item/completed" &&
      m.params?.threadId !== threadId
    ) {
      // Only count observed commands. Never keep command lines or their output.
      const cmd = z
        .object({
          threadId: z.string().min(1),
          item: z.object({
            type: z.literal("commandExecution"),
            id: z.string().min(1),
            exitCode: z.literal(0),
          }),
        })
        .safeParse(m.params);
      if (cmd.success) observer.onShell(cmd.data.threadId, cmd.data.item.id);
    } else if (threadId && m.params?.threadId === threadId && turnId) {
      if (ended !== undefined) {
        if (m.method === "turn/completed") throw new CompletionError("conflict");
        if (m.method !== "item/completed" || m.params.turnId !== turnId) continue;
        // Freeze the answer, counters and timer. Only worker evidence can change.
        observer?.onItem(
          z.record(z.string(), z.unknown()).parse(m.params.item),
          threadId,
          Math.round(ended - start),
        );
        if (!observer?.pending()) break;
        continue;
      }
      if (m.method === "turn/completed") {
        z.object({ id: z.literal(turnId), status: z.literal("completed") }).parse(m.params.turn);
        if (!tokens || (!commands && !observer?.routed)) throw Error("Missing execution evidence");
        ended = performance.now();
        observer?.onComplete(threadId, turnId, Math.round(ended - start));
        if (!observer?.pending()) break;
        continue;
      }
      if (m.params.turnId !== turnId) continue;
      if (m.method === "thread/tokenUsage/updated") {
        const parsed = z.object({ total: usage }).safeParse(m.params.tokenUsage);
        tokens = parsed.success ? parsed.data.total : undefined;
      }
      if (m.method === "item/completed") {
        const item = z.record(z.string(), z.unknown()).parse(m.params.item);
        if (item.type === "commandExecution" && item.exitCode === 0) commands++;
        if (
          !observer?.routed &&
          (item.type === "collabAgentToolCall" || item.type === "subAgentActivity")
        )
          throw Error();
        observer?.onItem(item, threadId, Math.round(performance.now() - start));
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
  if (ended === undefined || !tokens || !turnId) throw Error("Missing execution evidence");
  if (chat) {
    chat.turns.add(turnId);
    const previous = chat.total;
    chat.total = tokens;
    if (previous)
      tokens = usage.parse({
        inputTokens: tokens.inputTokens - previous.inputTokens,
        cachedInputTokens: tokens.cachedInputTokens - previous.cachedInputTokens,
        outputTokens: tokens.outputTokens - previous.outputTokens,
        reasoningOutputTokens: tokens.reasoningOutputTokens - previous.reasoningOutputTokens,
      });
  }
  return {
    trial: typeof trial === "string" ? trial : trial.task,
    profile,
    model: role.model,
    effort: role.effort,
    commands,
    turnMs: Math.round(ended - start),
    ...tokens,
    ...(typeof trial === "string"
      ? score(trial, answer)
      : grade(trial.grader, trial.task, answer, trial.cases)),
  };
}

export type Project = { dir: string; home: string; cwd: string };

export async function inProject<T>(
  trial: Trial | FixtureTask,
  run: (project: Project) => Promise<T>,
) {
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
    if (!isTrial(trial)) writeCodingProject(trial, cwd);
    if (trial === "tuning") writeFileSync(join(cwd, "trials.csv"), tuningData());
    return await run({ dir, home, cwd });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function withServer<T>(
  { dir, home, cwd }: Project,
  features: "direct" | "observed" | "routed",
  run: (lines: AsyncIterableIterator<string>, send: SendRpc) => Promise<T>,
  turns = 1,
) {
  const proc = spawn(
    "codex",
    [
      "app-server",
      "--stdio",
      "--disable",
      "apps",
      features === "direct" ? "--disable" : "--enable",
      "hooks",
      features === "routed" ? "--enable" : "--disable",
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
  const timer = setTimeout(
    () => proc.kill("SIGKILL"),
    turns * (features === "routed" ? 360000 : 180000),
  );
  const lines = createInterface({ input: proc.stdout });
  const send = (method: string, params: object, id?: number) =>
    proc.stdin.write(JSON.stringify({ id, method, params }) + "\n");
  proc.stdin.on("error", () => proc.kill());
  try {
    return await run(lines[Symbol.asyncIterator](), send);
  } finally {
    lines.close();
    proc.stdin.end();
    proc.kill();
    await exited;
    clearTimeout(timer);
  }
}

async function measure(trial: Trial, profile: string) {
  return inProject(trial, (project) =>
    withServer(project, "direct", (lines, send) =>
      runTrial(trial, profile, project.cwd, lines, send),
    ),
  );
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
