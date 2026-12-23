import { z } from "zod";
import { version } from "../package.json";
import {
  buildRequest,
  configSchema,
  decide,
  RouterError,
  worker,
  type Previous,
  type Decision,
} from "./decision";
import {
  checkoutIdentity,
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
  resumeHint,
  setPaused,
  setHistory,
  setExecution,
  status,
} from "./project";
import { handoff, pausedHandoff, type InstallMode } from "./installation";
import { compareUsage, record, stats } from "./history";
import { probeToken, reportProbe } from "./probe";
import { openFollowUps } from "./followups";
import { credential, runSetup, saveKey } from "./credentials";
import { ask, browseStats, chooseSettings, formatResult, help, terminal } from "./terminal";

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
  const identity = checkoutIdentity(project);
  const key = await credential(project.root);
  if (times) times.credentialMs = Math.round(performance.now() - start);
  // Keychain may have waited for user interaction while the project changed.
  if (checkoutIdentity(project) !== identity)
    throw new RouterError("Checkout changed during credential lookup. Submit again.");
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
    const cwd = event.cwd ?? process.cwd();
    const project = projectPaths(cwd);
    const token = event.prompt && probeToken(event.prompt);
    if (token) probe = { project, token };
    const cfg = routingConfig(project, cwd, "hook");
    const ready = performance.now();
    if (times) times.projectMs = Math.round(ready - start);
    if (cfg.paused) {
      if (probe) throw new RouterError(resumeHint);
      return {
        hookSpecificOutput: {
          hookEventName: "UserPromptSubmit",
          additionalContext: pausedHandoff,
        },
      };
    }
    if (!event.prompt?.trim()) throw new RouterError("Include a text description for routing.");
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
        additionalContext: handoff(role, cfg.mode, cfg.showRoute),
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
  const interactiveTerminal = process.stdin.isTTY && process.stdout.isTTY && process.stderr.isTTY;
  if (!action && interactiveTerminal) {
    const { home } = await import("./home");
    return home(execute);
  }
  if (!action || action === "help" || args.includes("--help") || args.includes("-h")) {
    const words = args.filter((arg) => arg !== "--help" && arg !== "-h" && arg !== "help");
    console.log(help(words[0] === "key" && words[1] === "remove" ? "key remove" : words[0]));
    return;
  }
  if (action === "check") {
    const paths = args.slice(1).filter((arg) => arg !== "--json");
    const json = args.includes("--json");
    if (
      paths.length > 1 ||
      paths[0]?.startsWith("-") ||
      args.length !== 1 + paths.length + Number(json)
    )
      throw new RouterError("Usage: codex-router check [--json] [path]");
    const { readiness } = await import("./readiness");
    if (!readiness(paths[0] ?? process.cwd(), json)) process.exitCode = 1;
    return;
  }
  if (action === "demo") {
    if (args.length > 2 || (a !== undefined && a !== "--json"))
      throw new RouterError("Usage: codex-router demo [--json]");
    const { runDemo } = await import("./demo");
    return runDemo(a === "--json");
  }
  if (action === "playground") {
    if (args.length !== 1) throw new RouterError("Usage: codex-router playground");
    if (!process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY)
      throw new RouterError("Run codex-router playground in an interactive terminal.");
    const { runPlayground } = await import("./playground");
    return runPlayground({ setup: (root) => execute(["setup", root]) });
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
      console.error(terminal(process.stderr).next("Checking the Codex Router installation…"));
    try {
      return update({ check: flags.has("--check"), useBinary: flags.has("--use-binary") });
    } catch (error) {
      if (error instanceof RouterError) throw error;
      throw new RouterError(
        "Could not update Codex Router. Check ~/.local/bin/codex-router, permissions and available space.",
      );
    }
  }
  if (action === "doctor" || action === "verify" || action === "stats" || action === "activity") {
    let target: string | undefined;
    let json = false;
    let days: number | undefined;
    let interactive = false;
    let compare = false;
    for (let i = 1; i < args.length; i++) {
      const arg = args[i];
      if (arg === "--json" && !json && !interactive) json = true;
      else if (action === "activity" && arg === "--watch" && !json && !interactive)
        interactive = true;
      else if (action === "stats" && arg === "--compare" && !compare && !interactive)
        compare = true;
      else if (action === "stats" && arg === "--interactive" && !interactive && !json && !compare)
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
            ? "Usage: codex-router stats [--days 1-9999] [--compare [--json] | --json | --interactive] [path]"
            : action === "activity"
              ? "Usage: codex-router activity [--watch | --json] [path]"
              : `Usage: codex-router ${action} [--json] [path]`,
        );
    }
    if (action === "activity") {
      const { runActivity } = await import("./activity");
      return runActivity(target ?? process.cwd(), json, interactive);
    }
    if (action === "stats") {
      if (compare) return compareUsage(projectPaths(target), days);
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
  if (action === "pause" || action === "resume") {
    if (args.length > 2 || a?.startsWith("-") || a === "")
      throw new RouterError(`Usage: codex-router ${action} [path]`);
    return setPaused(a ?? process.cwd(), action === "pause");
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
        a ? configSchema.parse({}) : routingConfig(projectPaths(), process.cwd(), "preview"),
      );
    }
    case "route": {
      const prompt = await stdin();
      const project = projectPaths();
      return classify(project, prompt, routingConfig(project, process.cwd()), {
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
async function execute(args: string[]): Promise<void> {
  const result = await main(args);
  if (result === undefined) return;
  if ("checks" in result && !result.ok) process.exitCode = 1;
  console.log(formatResult(result, args.includes("--json")));
  if (
    "setup" in result &&
    (result.routing === "installed" || result.routing === "existing") &&
    !result.project.paused &&
    process.stdin.isTTY &&
    process.stdout.isTTY &&
    process.stderr.isTTY
  ) {
    const root = result.project.root;
    const identity = checkoutIdentity(projectPaths(root));
    const choice = await ask(
      "Start with local checks. Only you can approve the hook and submit a prompt in Codex.",
      "Open verification now?",
      [
        [["q"], "Finish setup"],
        [["v"], "Start verification"],
      ],
    );
    if (choice === "v") {
      if (identity !== checkoutIdentity(projectPaths(root)))
        throw new RouterError("Checkout changed. Run codex-router verify in the intended project.");
      await execute(["verify", root]);
    }
  }
}

if (import.meta.main) {
  try {
    await execute(process.argv.slice(2));
  } catch (e) {
    const message = errorText(e);
    console.error(process.stderr.isTTY ? terminal(process.stderr).error(message) : message);
    process.exitCode = 1;
  }
}
