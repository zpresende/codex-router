import { appendFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { models, workers } from "../src/decision";
import { hash } from "../src/installation";

const id = z.string().min(1).max(256);
const count = z.int().nonnegative();
const event = z.object({
  hook_event_name: z.literal("PostModelRequest"),
  thread_id: id,
  request_id: id,
  attempt_number: z.int().positive(),
  turn_id: id,
  agent_id: id.nullish(),
  agent_type: z.enum(workers.map((w) => w.name)).nullish(),
  model: z.enum(models),
  status: z.literal("completed"),
  token_usage: z.object({
    input_tokens: count,
    cached_input_tokens: count,
    output_tokens: count,
    reasoning_output_tokens: count,
  }),
});

// The disposable home gets only these fields, never the hook input or raw IDs.
export function sample(raw: unknown) {
  const e = event.parse(raw);
  if (e.agent_type && e.agent_id !== e.thread_id) throw Error();
  const t = e.token_usage;
  if (t.cached_input_tokens > t.input_tokens || t.reasoning_output_tokens > t.output_tokens)
    throw Error();
  return {
    thread: hash(e.thread_id),
    turn: hash(e.turn_id),
    request: hash(JSON.stringify([e.thread_id, e.request_id, e.attempt_number])),
    role: e.agent_type ?? null,
    model: e.model,
    inputTokens: t.input_tokens,
    cachedInputTokens: t.cached_input_tokens,
    outputTokens: t.output_tokens,
    reasoningOutputTokens: t.reasoning_output_tokens,
  };
}

if (import.meta.main && import.meta.dir === join(process.env.HOME ?? "", ".local/bin")) {
  let row: ReturnType<typeof sample> | null = null;
  try {
    row = sample(JSON.parse(await Bun.stdin.text()));
  } catch {
    // Reject the whole trial if even one request cannot be measured.
  }
  appendFileSync(join(import.meta.dir, "usage.jsonl"), JSON.stringify(row) + "\n");
}
