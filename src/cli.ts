import { z } from "zod";
import { version } from "../package.json";
import {
  buildRequest,
  configSchema,
  decide,
  profileLabel,
  RouterError,
  worker,
  type Previous,
  type Decision,
} from "./decision";
import {
  checkWorker,
  routingConfig,
  install,
  interactiveInstall,
  type SettingsAction,
  preflight,
  projectPaths,
  type ProjectPaths,
  configuration,
  installationInfo,
  remove,
  setHistory,
  setExecution,
  status,
} from "./project";
import { coordinator, routerCommand, type InstallMode } from "./installation";
import { record, stats } from "./history";
import { probeToken, reportProbe } from "./probe";
import { openFollowUps } from "./followups";
import { credential, runSetup, saveKey } from "./credentials";
import { browseStats, chooseSettings, formatResult, help, terminal } from "./terminal";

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
  cfg: ReturnType<typeof routingConfig>,
  {
    times,
    cwd = process.cwd(),
    previous,
    manual = false,
  }: { times?: HookTimes; cwd?: string; previous?: Previous; manual?: boolean } = {},
): Promise<Decision & { historyWarning?: string }> {
  const start = performance.now();
  const key = await credential(project.root);
  if (times) times.credentialMs = Math.round(performance.now() - start);
  // Keychain may have waited for user interaction while the project changed.
  const current = routingConfig(project, cwd);
  if (
    current.mode !== cfg.mode ||
    current.context !== cfg.context ||
    current.followUps !== cfg.followUps ||
    current.history !== cfg.history ||
    current.showRoute !== cfg.showRoute ||
    current.timeoutMs !== cfg.timeoutMs
  )
    throw new RouterError("Routing settings changed during credential lookup. Submit again.");
  const result = await decide(prompt, cfg, key, previous);
  checkWorker(project.root, result.name);
  if (cfg.history) {
    // A user can opt out while Decisions is in flight. Storage is optional,
    // but validating the selected worker above is mandatory.
    try {
      if (
        installationInfo(project.root)?.mode === cfg.mode &&
        configuration(project, cfg.mode).history
      )
        record(project, result, previous ? "retry" : manual ? "route" : "hook");
    } catch {
      return {
        ...result,
        historyWarning:
          "Router history unavailable. Check settings and codex-router.sqlite in Git metadata.",
      };
    }
  }
  return result;
}
const errorText = (error: unknown) =>
  error instanceof RouterError
    ? error.message
    : "Router failed. Check project configuration, credentials and connectivity.";
export async function hook(raw: string, run = classify, times?: HookTimes) {
  const start = performance.now();
  let cache: ReturnType<typeof openFollowUps> | undefined;
  let probe: { project: ProjectPaths; token: string } | undefined;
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
    const trimmed = event.prompt?.trim();
    if (!trimmed || !event.prompt) throw new RouterError("Include a text description for routing.");
    const cwd = event.cwd ?? process.cwd();
    const project = projectPaths(cwd);
    const token = probeToken(trimmed);
    if (token) probe = { project, token };
    const cfg = routingConfig(project, cwd);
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
    if (probe) await reportProbe(project, probe.token, role.name);
    const visibility =
      cfg.showRoute === false
        ? ""
        : `In your first progress update, briefly mention the selection (${profileLabel(role)}). If you retry, name the new selection too. A selection does not prove execution. Respect requests for exact output or no updates. `;
    const retry =
      role.name === "routed_astra_max"
        ? "No stronger profile is available."
        : `If the worker remains unable to finish due to task difficulty, request at most one retry. Run ${routerCommand} retry ${role.name} complexity in the original working directory. If successful, delegate the original task and unresolved checks to the exact returned worker. Never retry a refusal, missing permission or missing information.`;
    return {
      systemMessage:
        [
          result.historyWarning,
          warning && "Router follow-up cache unavailable. Check Git metadata access.",
        ]
          .filter(Boolean)
          .join(" ") || undefined,
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext:
          (cfg.mode === "personal" ? coordinator + "\n\n" : "") +
          `Decisions route for this submission only. Main coordinator must delegate the entire task to ${role.name} (${role.model} at ${role.effort}). If unavailable, report the blocker. ${visibility}${retry} Workers must execute directly without delegation or routing.`,
      },
    };
  } catch (error) {
    if (probe) await reportProbe(probe.project, probe.token, "blocked");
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
  if (action === "demo") {
    if (args.length > 2 || (a !== undefined && a !== "--json"))
      throw new RouterError("Usage: codex-router demo [--json]");
    const { runDemo } = await import("./demo");
    return runDemo(a === "--json");
  }
  if (action === "hook") {
    const data = await Bun.stdin.text();
    const times = a === "--timings" ? {} : undefined;
    console.log(JSON.stringify(await hook(data, classify, times)));
    if (times) console.error(JSON.stringify(times));
    return;
  }
  if (action === "observe") {
    if (args.length !== 1) throw new RouterError("Unexpected arguments.");
    const { observe } = await import("./execution");
    observe(await stdin());
    return;
  }
  if (action === "uninstall" || (action === "key" && a === "remove")) {
    const { runCleanup } = await import("./cleanup");
    return runCleanup(action, args.slice(action === "key" ? 2 : 1));
  }
  if (action === "update") {
    const flags = new Set(args.slice(1));
    if (
      flags.size !== args.length - 1 ||
      [...flags].some((flag) => !["--check", "--use-binary", "--json"].includes(flag)) ||
      (flags.has("--check") && flags.has("--use-binary"))
    )
      throw new RouterError("Usage: codex-router update [--check | --use-binary] [--json]");
    const { update } = await import("./update");
    if (process.stderr.isTTY && !flags.has("--json"))
      console.error(
        terminal(process.stderr).next("Checking GitHub for the latest Codex Router release…"),
      );
    try {
      return update({ check: flags.has("--check"), useBinary: flags.has("--use-binary") });
    } catch (error) {
      if (error instanceof RouterError) throw error;
      throw new RouterError(
        "Could not update Codex Router. Check ~/.local/bin/codex-router, permissions and available space.",
      );
    }
  }
  if (action === "doctor" || action === "verify" || action === "stats") {
    let target: string | undefined;
    let json = false;
    let days: number | undefined;
    let interactive = false;
    for (let i = 1; i < args.length; i++) {
      const arg = args[i];
      if (arg === "--json" && !json && !interactive) json = true;
      else if (action === "stats" && arg === "--interactive" && !interactive && !json)
        interactive = true;
      else if (
        action === "stats" &&
        arg === "--days" &&
        days === undefined &&
        /^[1-9]\d{0,3}$/.test(args[i + 1] ?? "")
      )
        days = Number(args[++i]);
      else if (arg && !arg.startsWith("-") && !target) target = arg;
      else
        throw new RouterError(
          action === "stats"
            ? "Usage: codex-router stats [--days 1-9999] [--json | --interactive] [path]"
            : `Usage: codex-router ${action} [--json] [path]`,
        );
    }
    if (action === "stats") {
      const read = (period?: number) => stats(projectPaths(target), period);
      if (interactive && process.stdin.isTTY && process.stdout.isTTY && process.stderr.isTTY)
        return browseStats(read, days);
      return read(days);
    }
    if (action === "verify") {
      const { runVerify } = await import("./verify");
      return runVerify(target ?? process.cwd(), json);
    }
    const { doctor } = await import("./doctor");
    return doctor(target ?? process.cwd());
  }
  if (action === "init") {
    let mode: InstallMode | undefined;
    let settingsAction: SettingsAction | undefined;
    let target: string | undefined;
    let dryRun = false;
    for (const arg of args.slice(1)) {
      if (arg === "--dry-run" && !dryRun) dryRun = true;
      else if (arg === "--personal" && !mode) mode = "personal";
      else if (arg === "--team" && !mode) mode = "team";
      else if (arg === "--reuse-settings" && !settingsAction) settingsAction = "reuse";
      else if (arg === "--reset-settings" && !settingsAction) settingsAction = "reset";
      else if (arg && !arg.startsWith("-") && !target) target = arg;
      else
        throw new RouterError(
          "Usage: codex-router init [--personal | --team] [--reuse-settings | --reset-settings] [--dry-run] [path]",
        );
    }
    const path = target ?? process.cwd();
    if (dryRun) return preflight(path, mode, settingsAction);
    if (!settingsAction && process.stdin.isTTY && process.stderr.isTTY)
      return interactiveInstall(path, mode ?? "team", chooseSettings);
    return install(path, mode, settingsAction);
  }
  if (action === "history" || action === "execution") {
    if ((a !== "on" && a !== "off") || args.length > 3 || b?.startsWith("-") || b === "")
      throw new RouterError(`Usage: codex-router ${action} on|off [path]`);
    if (action === "execution") return setExecution(b ?? process.cwd(), a === "on");
    return setHistory(b ?? process.cwd(), a === "on");
  }
  if (
    args.length >
    (action === "retry" ? 3 : ["setup", "status", "remove", "preview"].includes(action) ? 2 : 1)
  )
    throw new RouterError("Unexpected arguments. Try --help.");
  const dir = a ?? process.cwd();
  switch (action) {
    case "--version":
      console.log(version);
      return;
    case "setup":
      return runSetup(a);
    case "status":
      return status(dir);
    case "remove":
      return remove(dir);
    case "preview": {
      if (a && a !== "--defaults") throw new RouterError("Use preview or preview --defaults.");
      return buildRequest(
        await stdin(),
        a ? configSchema.parse({}) : routingConfig(projectPaths(), process.cwd()),
      );
    }
    case "route": {
      const project = projectPaths();
      return classify(project, await stdin(), routingConfig(project, process.cwd()), {
        manual: true,
      });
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
        routingConfig(project, process.cwd()),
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
    const args = process.argv.slice(2);
    const result = await main(args);
    if (result !== undefined) {
      if ("checks" in result && !result.ok) process.exitCode = 1;
      console.log(formatResult(result, args.includes("--json")));
    }
  } catch (e) {
    const message = errorText(e);
    console.error(process.stderr.isTTY ? terminal(process.stderr).error(message) : message);
    process.exitCode = 1;
  }
}
