import { isAbsolute } from "node:path";
import { z } from "zod";
import { models, workers } from "./decision";
import { hash } from "./installation";
import { recordExecution } from "./history";
import {
  checkHook,
  configuration,
  installationInfo,
  isPaused,
  observesExecution,
  projectPaths,
} from "./project";

// Codex 0.179 identifies the issuing child thread in both fields. The turn
// belongs to that child, so never join it to a parent's submission by time.
const id = z.string().min(1).max(256).regex(/^\S+$/);
const completed = z.object({
  hook_event_name: z.literal("PostModelRequest"),
  status: z.literal("completed"),
  kind: z.literal("sampling"),
  cwd: z.string().refine(isAbsolute),
  session_id: id,
  thread_id: id,
  turn_id: id,
  agent_id: id,
  agent_type: z.enum(workers.map((w) => w.name)),
  model: id,
});

export function observe(raw: string) {
  try {
    const event = completed.safeParse(JSON.parse(raw));
    if (!event.success) return;
    const { cwd, session_id, thread_id, turn_id, agent_id, agent_type, model } = event.data;
    if (thread_id !== agent_id || thread_id === session_id) return;
    const project = projectPaths(cwd);
    if (isPaused(project)) return;
    const info = installationInfo(project.root);
    // A background hook may arrive after an opt-out or removal.
    if (!info || !observesExecution(info)) return;
    checkHook(project.root, info);
    if (!configuration(project, info.mode).history) return;
    const turn = hash(JSON.stringify([project.root, session_id, thread_id, turn_id]));
    const observed = models.find((value) => value === model) ?? "other";
    recordExecution(project, turn, agent_type, observed);
  } catch {
    // Diagnostic hooks must never block a worker, leak event data or steer a turn.
    console.error("Could not record worker activity. Run codex-router doctor.");
  }
}
