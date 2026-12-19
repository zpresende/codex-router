import { z } from "zod";
import { version } from "../package.json";
import {
  buildRequest,
  configSchema,
  decide,
  RouterError,
  worker,
  type Previous,
  type RoutingConfig,
} from "./decision";
import {
  checkWorker,
  routingConfig,
  install,
  preflight,
  projectPaths,
  type ProjectPaths,
  projectRoot,
  remove,
  status,
} from "./project";
import { routerCommand } from "./installation";
import { record, stats } from "./history";
import { openFollowUps } from "./followups";
import { credential, runSetup, saveKey } from "./credentials";
import { formatResult, help, terminal } from "./terminal";

const inputSchema = z.object({
  hook_event_name: z.string(),
  prompt: z.string().optional(),
  cwd: z.string().optional(),
  agent_id: z.string().nullish(),
  agent_type: z.string().nullish(),
  session_id: z.string().trim().max(256).nullish(),
  turn_id: z.string().trim().max(256).nullish(),
});
// Only the evaluation command opts into timing. Never add event or credential data.
type HookTimes = Partial<Record<"projectMs" | "hintReadMs" | "credentialMs" | "bodyMs", number>>;
async function classify(
  project: ProjectPaths,
  prompt: string,
  cfg: RoutingConfig,
  {
    times,
    cwd = process.cwd(),
    previous,
  }: { times?: HookTimes; cwd?: string; previous?: Previous } = {},
) {
  const start = performance.now();
  const key = await credential(project.root);
  if (times) times.credentialMs = Math.round(performance.now() - start);
  // Keychain may have waited for user interaction while the project changed.
  const current = routingConfig(project.root, cwd);
  if (
    current.context !== cfg.context ||
    current.followUps !== cfg.followUps ||
    current.history !== cfg.history ||
    current.timeoutMs !== cfg.timeoutMs
  )
    throw new RouterError("Routing settings changed during credential lookup. Submit again.");
  const result = await decide(prompt, cfg, key, previous);
  checkWorker(project.root, result.name);
  if (cfg.history) record(project, result, Boolean(previous));
  return result;
}
const errorText = (error: unknown) =>
  error instanceof RouterError
    ? error.message
    : "Router failed. Check project configuration, credentials and connectivity.";
export async function hook(raw: string, run = classify, times?: HookTimes) {
  const start = performance.now();
  let cache: ReturnType<typeof openFollowUps> | undefined;
  try {
    const parsed = inputSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new RouterError("Invalid Codex event.");
    const event = parsed.data;
    if (
      event.hook_event_name !== "UserPromptSubmit" ||
      event.agent_id ||
      event.agent_type?.startsWith("routed_")
    )
      return {};
    if (!event.prompt?.trim()) throw new RouterError("Include a text description for routing.");
    const cwd = event.cwd ?? process.cwd();
    const project = projectPaths(cwd);
    const cfg: RoutingConfig = routingConfig(project.root, cwd);
    const ready = performance.now();
    if (times) times.projectMs = Math.round(ready - start);
    let warning = false;
    if (cfg.followUps && event.session_id) {
      try {
        cache = openFollowUps(project, event.session_id, event.turn_id || undefined, cfg.context);
        cfg.priorProfile = cache.read();
      } catch {
        warning = true;
      }
    }
    if (times) times.hintReadMs = Math.round(performance.now() - ready);
    const result = await run(project, event.prompt, cfg, { times, cwd });
    const role = worker(result.name);
    try {
      cache?.save(role.name);
    } catch {
      warning = true;
    }
    const retry =
      role.name === "routed_astra_max"
        ? "No stronger profile is available."
        : `If the worker remains unable to finish due to task difficulty, request at most one retry. Run ${routerCommand} retry ${role.name} complexity in the original working directory. If successful, delegate the original task and unresolved checks to the exact returned worker. Never retry a refusal, missing permission or missing information.`;
    return {
      systemMessage: warning
        ? "Router follow-up cache unavailable. Check Git metadata access."
        : undefined,
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext: `Decisions route for this submission only. Main coordinator must delegate the entire task to ${role.name} (${role.model} at ${role.effort}). If unavailable, report the blocker. ${retry} Workers must execute directly without delegation or routing.`,
      },
    };
  } catch (error) {
    return { decision: "block", reason: errorText(error) };
  } finally {
    cache?.close();
    if (times) times.bodyMs = Math.round(performance.now() - start);
  }
}

async function stdin() {
  if (process.stdin.isTTY) throw new RouterError("Pipe data to stdin.");
  return Bun.stdin.text();
}
export async function main(args: string[]) {
  const [action, a, b] = args;
  if (!action || action === "--help" || action === "help" || action === "-h") {
    console.log(help());
    return;
  }
  if (action === "hook") {
    const data = await Bun.stdin.text();
    const times = a === "--timings" ? {} : undefined;
    console.log(JSON.stringify(await hook(data, classify, times)));
    if (times) console.error(JSON.stringify(times));
    return;
  }
  if (action === "init" && a === "--dry-run" && args.length <= 3)
    return preflight(b ?? process.cwd());
  if (
    args.length >
    (action === "retry"
      ? 3
      : ["setup", "init", "status", "remove", "preview"].includes(action)
        ? 2
        : 1)
  )
    throw new RouterError("Unexpected arguments. Try --help.");
  const dir = a ?? process.cwd();
  switch (action) {
    case "--version":
      console.log(version);
      return;
    case "setup":
      return runSetup(a);
    case "init":
      return install(dir);
    case "status":
      return status(dir);
    case "remove":
      return remove(dir);
    case "stats":
      return stats(projectPaths());
    case "preview": {
      if (a && a !== "--defaults") throw new RouterError("Use preview or preview --defaults.");
      return buildRequest(
        await stdin(),
        a ? configSchema.parse({}) : routingConfig(projectRoot(), process.cwd()),
      );
    }
    case "route": {
      const project = projectPaths();
      return classify(project, await stdin(), routingConfig(project.root, process.cwd()));
    }
    case "retry": {
      if (!a || b !== "complexity")
        throw new RouterError(
          "Only unresolved complexity allows a retry. Use retry <worker> complexity.",
        );
      worker(a);
      const project = projectPaths();
      return classify(
        project,
        "The previous worker could not finish. Choose a stronger profile for another attempt.",
        routingConfig(project.root, process.cwd()),
        { previous: { name: a, reason: b } },
      );
    }
    case "key":
      return saveKey(await stdin());
    default:
      throw new RouterError("Unknown command. Try --help.");
  }
}
if (import.meta.main) {
  try {
    const result = await main(process.argv.slice(2));
    if (result !== undefined) console.log(formatResult(result));
  } catch (e) {
    const message = errorText(e);
    console.error(process.stderr.isTTY ? terminal(process.stderr).error(message) : message);
    process.exitCode = 1;
  }
}
