import { statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { prepareKeyRemoval, type RemovalStore } from "./credentials";
import { RouterError } from "./decision";
import { inspectExecutable } from "./executable";
import { brewShortcut, brewTarget } from "./homebrew";
import { checkoutIdentity, findProject, installationInfo, previewRemoval, remove } from "./project";
import { ask, terminal } from "./terminal";

type Scope = "project" | "shared";
type Command =
  | { action: "uninstall"; dryRun: boolean }
  | { action: "key"; scope?: Scope; path?: string };
type Options = {
  cwd: string;
  home: string;
  executable: string;
  store?: RemovalStore;
  override: boolean;
  ask: typeof ask;
};

const labels = { project: "project key", shared: "default key" };
const impact = {
  project: "This checkout will use the default key if available.",
  shared: "Every project relying on the default will need another key.",
};
const cancel = [["c", "cancel"], "Cancel"] as const;
const project = [["p", "project"], "Project key for this checkout"] as const;
const shared = [["s", "shared"], "Default key for all projects"] as const;

async function chooseKeys(prompt: typeof ask, uninstall: boolean, root: string | undefined) {
  const inProject = !!root;
  const answer = await prompt(
    [
      root
        ? "Checkout  " + JSON.stringify(root)
        : "Outside a Git checkout. Only the default key is available.",
      uninstall
        ? "Choose any keys to remove along with the CLI. You can review everything before confirming."
        : "Choose one Keychain entry. You can cancel before anything is removed.",
    ].join("\n"),
    uninstall ? "Saved API keys" : "Which key should be removed?",
    [
      ...(uninstall ? [[["k", "keep"], "Keep all saved keys"] as const] : [cancel]),
      ...(inProject ? [project] : []),
      shared,
      ...(uninstall && inProject ? [[["b", "both"], "Both of these keys"] as const] : []),
      ...(uninstall ? [cancel] : []),
    ],
  );
  if (uninstall && answer === "k") return [];
  if (inProject && answer === "p") return ["project"] as const;
  if (answer === "s") return ["shared"] as const;
  if (uninstall && inProject && answer === "b") return ["project", "shared"] as const;
}

export async function cleanup(command: Command, options: Options) {
  const { cwd, home, executable, override, ask: prompt, store } = options;
  const uninstall = command.action === "uninstall";
  const brew = uninstall && brewTarget(executable);
  if (brew) {
    brewShortcut(home, executable, false);
    if (!statSync(join(home, ".local/bin/codex-router"), { throwIfNoEntry: false }))
      throw new RouterError(
        "No Homebrew hook shortcut found. Disable routing in each checkout before running brew uninstall codex-router.",
      );
  }
  const cli = uninstall ? inspectExecutable(home, executable) : undefined;
  const target = command.action === "key" && command.path ? command.path : cwd;
  const explicit = command.action === "key" && command.scope;
  if (explicit === "project" && !statSync(target, { throwIfNoEntry: false })?.isDirectory())
    throw new RouterError("Choose a local Git project.");
  const checkout = explicit === "shared" ? undefined : findProject(target);
  if (explicit === "project" && !checkout) throw new RouterError("Choose a local Git project.");
  const root = checkout?.root;
  const identity = checkout && checkoutIdentity(checkout);
  const plan = uninstall && root && installationInfo(root) ? previewRemoval(root) : undefined;
  const cliKind = brew
    ? "Homebrew hook shortcut"
    : cli?.linked
      ? "source shortcut"
      : "standalone binary";
  const report = {
    action: command.action,
    root,
    override,
    cli: cli && cliKind,
    mode: plan?.mode,
    retainedSettings: plan?.retainedSettings,
    missingKeys: [] as Scope[],
    removedKeys: [] as Scope[],
    removedRouting: false,
    removedCli: false,
  };
  const lines: string[] = [];
  if (root) lines.push("Checkout  " + JSON.stringify(root));
  if (cli) {
    if (plan) {
      lines.push(
        plan.mode === "team"
          ? "Remove Team routing here. Review changes to shared files in Git."
          : "Remove Personal routing here.",
      );
      if (plan.retainedSettings)
        lines.push("Keep settings at " + JSON.stringify(plan.retainedSettings));
    }
    lines.push(
      `Remove the ${cliKind} at ~/.local/bin/codex-router.`,
      ...(brew ? ["Homebrew keeps the CLI. Finish with brew uninstall codex-router."] : []),
      "Keep source files, shell settings, local history, follow-up data and backups.",
      "Other checkouts are not scanned. Run codex-router remove in every other enabled checkout first or its hooks will stop working.",
    );
  }
  if (override) lines.push("DECISIONS_API_KEY is set and will still take priority.");
  if (uninstall && command.dryRun)
    return {
      ...report,
      outcome: "preview",
      lines: [
        ...lines,
        "Keys are kept by default. This preview made no changes and did not access Keychain.",
      ],
    };

  // Stop if the target changes during a menu or macOS authorization dialog.
  const recheck = () => {
    const current = explicit === "shared" ? undefined : findProject(target);
    if ((current && checkoutIdentity(current)) !== identity)
      throw new RouterError("The checkout changed. Try again.");
    if (cli && inspectExecutable(home, executable).identity !== cli.identity)
      throw new RouterError("The installed command changed. Run uninstall again.");
  };
  const cancelled = { ...report, outcome: "cancelled", lines: ["Cancelled. Nothing changed."] };
  const scopes = explicit ? [explicit] : await chooseKeys(prompt, uninstall, root);
  if (!scopes) return cancelled;
  const pending = [];
  for (const scope of scopes) {
    recheck();
    if (scope === "project" && !root) throw new RouterError("Choose a local Git project.");
    const item = await prepareKeyRemoval(scope === "project" ? root : undefined, store);
    if (item) pending.push({ scope, ...item });
    else report.missingKeys.push(scope);
  }
  const missing = report.missingKeys.map((scope) => `No ${labels[scope]} saved in Keychain.`);
  if (!cli && !pending.length)
    return { ...report, outcome: "absent", lines: [...lines, ...missing] };
  const changes = pending.map(
    ({ scope }) =>
      `Remove the ${labels[scope]}.` + (scope === "project" && cli ? "" : " " + impact[scope]),
  );
  if (pending.length) changes.push("Removing a key from Keychain does not revoke it at OpenAI.");
  else if (cli) changes.push("Keep all saved keys.");
  const answer = await prompt(
    [...lines, ...missing, ...changes].join("\n"),
    cli ? "Confirm uninstallation" : "Confirm key removal",
    [
      cancel,
      [
        ["y", "yes"],
        brew ? "Remove hook shortcut" : cli ? "Uninstall Codex Router" : "Remove saved key",
      ],
    ],
  );
  if (answer !== "y") return cancelled;

  // Do reversible project work first. Keep the command available for recovery
  // if any requested Keychain operation fails.
  const completed: string[] = [];
  try {
    if (plan || pending.length > 1) {
      for (const item of pending) await item.verify();
    }
    recheck();
    if (root && plan) {
      remove(root, plan.revision);
      report.removedRouting = true;
      completed.push("Removed " + (plan.mode === "team" ? "Team" : "Personal") + " routing.");
    }
    const checkDisabled = () => {
      if (cli && root && installationInfo(root))
        throw new RouterError("Routing is enabled here. Run uninstall again.");
      recheck();
    };
    for (const { scope, forget } of pending) {
      await forget(checkDisabled);
      report.removedKeys.push(scope);
      completed.push(`Removed the ${labels[scope]} from Keychain.`);
    }
    if (cli) {
      checkDisabled();
      unlinkSync(cli.dest);
      report.removedCli = !brew;
      completed.push(`Removed the ${cliKind} from ~/.local/bin.`);
      if (brew) completed.push("Run brew uninstall codex-router to remove the CLI.");
    }
  } catch (error) {
    throw new RouterError(
      [
        ...completed,
        error instanceof RouterError
          ? error.message
          : "Could not finish removal. Check file permissions and Keychain before retrying.",
      ].join("\n"),
    );
  }
  return {
    ...report,
    outcome: "completed",
    lines: [
      ...completed,
      ...missing,
      ...(cli && !pending.length ? ["Kept all saved keys."] : []),
      ...(cli
        ? ["Kept source files, shell settings and local data."]
        : pending.map(({ scope }) => impact[scope])),
      ...(plan?.retainedSettings
        ? ["Kept settings at " + JSON.stringify(plan.retainedSettings)]
        : []),
      ...(override ? ["DECISIONS_API_KEY is still set."] : []),
    ],
  };
}

export async function runCleanup(action: "uninstall" | "key", args: string[]) {
  const [flag, path] = args;
  let command: Command;
  if (action === "uninstall") {
    if (args.length > 1 || (flag !== undefined && flag !== "--dry-run"))
      throw new RouterError("Usage: codex-router uninstall [--dry-run]");
    if (!import.meta.dir.startsWith("/$bunfs/"))
      throw new RouterError("Run the installed ~/.local/bin/codex-router to uninstall.");
    command = { action, dryRun: flag === "--dry-run" };
  } else {
    if (!args.length) command = { action };
    else if (flag === "--shared" && args.length === 1) command = { action, scope: "shared" };
    else if (flag === "--project" && args.length <= 2 && path !== "" && !path?.startsWith("-"))
      command = { action, scope: "project", path };
    else throw new RouterError("Usage: codex-router key remove [--project [path] | --shared]");
  }
  if (
    !(command.action === "uninstall" && command.dryRun) &&
    (!process.stdin.isTTY || !process.stderr.isTTY)
  )
    throw new RouterError("Run this command in an interactive terminal to confirm removal.");
  const { lines, ...result } = await cleanup(command, {
    cwd: process.cwd(),
    home: process.env.HOME ?? "",
    executable: process.execPath,
    override: !!process.env.DECISIONS_API_KEY,
    ask,
  });
  if (!process.stdout.isTTY) return console.log(JSON.stringify(result, null, 2));
  const { header, paragraph } = terminal(process.stdout);
  console.log(
    [
      header(
        result.outcome === "preview"
          ? "Uninstall preview"
          : action === "key"
            ? "Saved API keys"
            : "Uninstall",
      ),
      ...lines.map(paragraph),
      "",
    ].join("\n"),
  );
}
