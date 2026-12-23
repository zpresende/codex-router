import { accessSync, constants, existsSync } from "node:fs";
import { RouterError } from "./decision";
import { location } from "./history";
import {
  checkoutIdentity,
  findProject,
  disabledUserFeatures,
  installationOptions,
  metadataDirectory,
  projectStatus,
  type ProjectPaths,
} from "./project";
import { ask, terminal } from "./terminal";

// Inspect paths and permissions only. Never open or create either database.
export function checkStorage(project: ProjectPaths, cfg: { history: boolean; followUps: boolean }) {
  // Even with both databases disabled, pause needs a private metadata directory.
  if (!cfg.history && !cfg.followUps) metadataDirectory(project);
  accessSync(project.gitDir, constants.W_OK | constants.X_OK);
  for (const file of [
    ...(cfg.history ? ["codex-router.sqlite" as const] : []),
    ...(cfg.followUps ? ["codex-router-followups.sqlite" as const] : []),
  ]) {
    const path = location(project, file);
    if (existsSync(path)) accessSync(path, constants.R_OK | constants.W_OK);
  }
}

export function codexChecks({
  path = process.env.PATH,
  home = process.env.HOME,
  codexHome = process.env.CODEX_HOME,
}: { path?: string; home?: string; codexHome?: string } = {}) {
  const found = !!Bun.which("codex", { PATH: path });
  const checks: { id: string; status: "pass" | "warn"; message: string; fix?: string }[] = [
    found
      ? { id: "codex", status: "pass", message: "Codex CLI found on PATH." }
      : {
          id: "codex",
          status: "warn",
          message: "Codex CLI is missing from PATH.",
          fix: "Run command -v codex in the terminal you use for Codex. If it prints nothing, install the Codex CLI or fix PATH.",
        },
  ];
  if (home) {
    try {
      const disabled = disabledUserFeatures(home, codexHome);
      if (disabled.length)
        checks.push({
          id: "userConfig",
          status: "warn",
          message: `Codex user settings disable ${disabled.join(", ")}.`,
          fix: "Check that hooks and subagents are enabled in your active Codex session.",
        });
    } catch {
      checks.push({
        id: "userConfig",
        status: "warn",
        message: "Could not check Codex user settings.",
        fix: "Check config.toml in your Codex home for invalid TOML, links or permission issues.",
      });
    }
  }
  return checks;
}

const installGuide = "https://developers.openai.com/codex/cli/";
const manual =
  "In Codex, check ChatGPT sign-in, Sol and Astra access, project trust and hook approval.";
function show(checks: ReturnType<typeof codexChecks>, stream: NodeJS.WriteStream) {
  const { success, paragraph } = terminal(stream);
  for (const check of checks) {
    stream.write(
      (check.status === "pass" ? success(check.message) : paragraph("!  " + check.message)) + "\n",
    );
    if (check.fix) stream.write(paragraph(check.fix) + "\n");
  }
}

export async function beforeActivation() {
  const { paragraph } = terminal(process.stderr);
  while (true) {
    const checks = codexChecks();
    show(checks, process.stderr);
    if (checks[0]?.status === "pass") return true;
    const action = await ask(
      "If Codex runs in a different environment, check it there before enabling routing. No key has been read.",
      "Check Codex before setup",
      [
        [["q"], "Cancel setup"],
        [["i"], "Installation guide"],
        [["r"], "Check again"],
        [["k"], "Set up the key only"],
        [["c"], "I use Codex elsewhere"],
      ],
    );
    if (action === "q") throw new RouterError("Setup cancelled. No keys were changed.");
    if (action === "k") return false;
    if (action === "c") return true;
    if (action === "i")
      process.stderr.write(
        paragraph(
          "Install the Codex CLI on macOS and sign in with ChatGPT. Reopen this terminal if PATH changed.\n" +
            installGuide,
        ) + "\n",
      );
  }
}

// No Keychain lookup, shortcut creation, history access or Codex child process.
export function readiness(target: string, json: boolean) {
  const checks = codexChecks();
  checks.push(
    process.platform === "darwin"
      ? { id: "platform", status: "pass", message: "macOS · " + process.arch }
      : { id: "platform", status: "warn", message: "Live routing has been tested on macOS only." },
  );
  const git = !!Bun.which("git");
  let projectReady = false;
  try {
    if (!git) throw new RouterError("Install Git or add it to PATH.");
    const project = findProject(target);
    if (!project) throw new RouterError("Open a Git checkout to check project compatibility.");
    checkoutIdentity(project);
    checks.push({ id: "git", status: "pass", message: "Git checkout found." });
    const local = projectStatus(project);
    if (local.installed) {
      checks.push({
        id: "project",
        status: local.paused ? "warn" : "pass",
        message:
          `Routing installed in ${local.mode} mode.` + (local.paused ? " Routing is paused." : ""),
      });
      projectReady = !local.paused;
      for (const message of local.hookNotice) checks.push({ id: "hooks", status: "warn", message });
      try {
        checkStorage(project, local);
        checks.push({
          id: "storage",
          status: "pass",
          message: "Local storage paths accessible.",
        });
      } catch (error) {
        checks.push({
          id: "storage",
          status: "warn",
          message: error instanceof RouterError ? error.message : "Cannot access local storage.",
          fix: "Check Git metadata permissions and router database paths.",
        });
      }
    } else {
      const modes = installationOptions(project.root);
      projectReady = modes.available.length > 0;
      if (projectReady)
        checks.push({
          id: "project",
          status: "pass",
          message: "Available modes · " + modes.available.join(", "),
        });
      for (const message of [modes.conflict, ...modes.hookNotice])
        if (message) checks.push({ id: "hooks", status: "warn", message });
    }
  } catch (error) {
    checks.push({
      id: "project",
      status: "warn",
      message:
        error instanceof RouterError
          ? error.message
          : "Check Git, project permissions and local router files.",
    });
  }
  const ok = projectReady && checks.every((check) => check.status === "pass");
  if (json || !process.stdout.isTTY) console.log(JSON.stringify({ ok, checks, manual }, null, 2));
  else {
    const { header, paragraph } = terminal(process.stdout);
    console.log(header("Compatibility · Offline"));
    show(checks, process.stdout);
    if (checks[0]?.status === "warn") console.log(paragraph(installGuide));
    console.log(paragraph(manual + "\nNo keys read or requests sent."));
  }
  return ok;
}
