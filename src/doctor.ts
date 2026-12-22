import { accessSync, constants, existsSync, realpathSync, statSync } from "node:fs";
import { version } from "../package.json";
import { credentialSource } from "./credentials";
import { RouterError, workers } from "./decision";
import { location } from "./history";
import type { InstallMode } from "./installation";
import {
  checkHook,
  checkInstructions,
  checkProjectConfig,
  checkVisibility,
  checkWorker,
  configuration,
  disabledUserFeatures,
  installationInfo,
  hookAdvice,
  installationOptions,
  isPaused,
  observesExecution,
  projectPaths,
  verifyShortcut,
} from "./project";

type Source = Awaited<ReturnType<typeof credentialSource>>;
type Check = {
  id: string;
  status: "pass" | "warn" | "fail" | "skip";
  message: string;
  fix?: string;
};
type Options = {
  home?: string;
  codexHome?: string;
  path?: string;
  lookup?: (root: string) => Promise<Source>;
};

// No API requests, setup prompts or database opens. Keep private notes,
// credential material and arbitrary exception text out of the report.
export async function doctor(target: string, options: Options = {}) {
  const checks: Check[] = [];
  let mode: InstallMode | null = null;
  let paused: boolean | null = null;
  let source: Source | null = null;
  const report = (id: string, status: Check["status"], message: string, fix?: string) =>
    checks.push({ id, status, message, fix });
  const failed = () => checks.some((check) => check.status === "fail");
  function inspect<T>(
    id: string,
    run: () => T,
    success: string | ((value: T) => string),
    fix?: string,
  ) {
    try {
      const value = run();
      report(id, "pass", typeof success === "string" ? success : success(value));
      return value;
    } catch (error) {
      report(id, "fail", error instanceof RouterError ? error.message : "Local check failed.", fix);
      return undefined;
    }
  }

  const which = (name: string) => Bun.which(name, { PATH: options.path ?? process.env.PATH });
  const shortcut = inspect(
    "cli",
    () => verifyShortcut(options.home),
    "Executable found at ~/.local/bin/codex-router.",
    "For Homebrew, run codex-router setup here. Otherwise check permissions, reinstall the CLI or relink the built checkout.",
  );
  const command = which("codex-router");
  if (shortcut) {
    if (!command)
      report(
        "path",
        "warn",
        "codex-router is missing from PATH.",
        'In zsh or bash, run export PATH="$PATH:$HOME/.local/bin" now. Add it to your shell settings for future terminals.',
      );
    else {
      try {
        if (realpathSync(command) !== shortcut)
          report(
            "path",
            "warn",
            "Another codex-router comes first on PATH.",
            "Put ~/.local/bin first and reopen your terminal.",
          );
        else report("path", "pass", "Terminal and hook use the same executable.");
      } catch {
        report("path", "warn", "Cannot resolve codex-router on PATH.", "Check your shell PATH.");
      }
    }
  }
  if (!which("codex"))
    report(
      "codex",
      "warn",
      "Codex CLI is missing from PATH.",
      "Run command -v codex in the terminal you use for Codex. If it prints nothing, install the Codex CLI or fix PATH.",
    );
  else report("codex", "pass", "Codex CLI found on PATH.");

  const home = options.home ?? process.env.HOME;
  const codexHome = options.codexHome ?? process.env.CODEX_HOME;
  if (home) {
    try {
      const disabled = disabledUserFeatures(home, codexHome);
      if (disabled.length)
        report(
          "userConfig",
          "warn",
          `Codex user settings disable ${disabled.join(", ")}.`,
          "Check that hooks and subagents are enabled in your active Codex session.",
        );
    } catch {
      report(
        "userConfig",
        "warn",
        "Could not check Codex user settings.",
        "Check config.toml in your Codex home for invalid TOML, links or permission issues.",
      );
    }
  }

  const project = inspect(
    "project",
    () => {
      if (!which("git")) throw new RouterError("Git is missing from PATH.");
      if (!statSync(target, { throwIfNoEntry: false })?.isDirectory())
        throw new RouterError("Choose an existing project directory.");
      return projectPaths(target);
    },
    "Git checkout found.",
    "Check Git and run codex-router doctor in a local repository.",
  );

  if (project) {
    const { root, gitDir } = project;
    let info: ReturnType<typeof installationInfo>;
    try {
      info = installationInfo(root);
      if (info) {
        report(
          "installation",
          "pass",
          info.mode === "personal" ? "Personal installation." : "Team installation.",
        );
      } else {
        const { available, conflict, hookNotice } = installationOptions(root);
        const fix =
          available.length === 2
            ? "Run codex-router setup in this project to enable routing."
            : available.length
              ? `Run codex-router setup to enable ${available.includes("personal") ? "Personal" : "Team"} mode.`
              : "Resolve the conflict or choose another checkout before running setup.";
        report(
          "installation",
          "fail",
          ["Routing is not installed.", conflict, ...hookNotice].filter(Boolean).join(" "),
          fix,
        );
      }
    } catch (error) {
      report(
        "installation",
        "fail",
        error instanceof RouterError ? error.message : "Could not read the installation manifest.",
        "Check .codex/router-install.json and restore the original managed files from a trusted copy.",
      );
    }
    if (info) {
      mode = info.mode;
      try {
        paused = isPaused(project);
        if (paused)
          report(
            "routing",
            "warn",
            "Routing is paused in this checkout.",
            "Run codex-router resume to restore routing.",
          );
      } catch (error) {
        report(
          "routing",
          "fail",
          error instanceof RouterError ? error.message : "Cannot check routing pause state.",
        );
      }
      const cfg = inspect(
        "settings",
        () => configuration(project, info.mode),
        (value) =>
          `Router settings valid · ${value.timeoutMs} ms timeout · History ${value.history ? "on" : "off"} · Follow-ups ${value.followUps ? "on" : "off"}`,
        "Review the router settings for this installation mode.",
      );
      const instructions = inspect(
        "instructions",
        () => checkInstructions(root, info),
        info.mode === "personal"
          ? "Personal routing instructions and exclusions valid."
          : "Coordinator instructions present in AGENTS.md.",
        "Restore the generated rules from a trusted copy. Preserve unrelated edits.",
      );
      const projectConfig = inspect(
        "config",
        () => checkProjectConfig(root, info, instructions ?? ""),
        "Project configuration supports hooks and workers.",
        "Check .codex/config.toml, project overrides and conflicting agents.",
      );
      if (projectConfig?.solLow === false)
        report(
          "coordinator",
          "warn",
          "Project configuration does not specify Sol Low.",
          "Check the coordinator in Codex. Existing preferences take precedence.",
        );
      const prompt = inspect(
        "hook",
        () => checkHook(root, info),
        observesExecution(info)
          ? "Submission and execution hooks match the installed CLI. Review both in /hooks."
          : "Submission hook matches the installed CLI.",
        "Review .codex/hooks.json and .codex/config.toml. Restore only the router entries.",
      );
      if (projectConfig && prompt !== undefined) {
        const notes = hookAdvice(project, projectConfig, prompt, info);
        if (notes.length) report("existingHooks", "warn", notes.join(" "));
      }
      inspect(
        "workers",
        () => {
          for (const worker of workers) checkWorker(root, worker.name);
        },
        `All ${workers.length} worker profiles match.`,
        "Restore the expected definitions under .codex/agents/.",
      );
      const ignored = inspect(
        "visibility",
        () => checkVisibility(root, info),
        "Git visibility checked.",
        "Review git status and ignore rules before sharing or removing files.",
      );
      if (ignored?.length)
        report(
          "ignored",
          "warn",
          `Git ignores ${ignored.length} team file(s).`,
          "Review ignoredTeamFiles in the piped output of codex-router status before sharing.",
        );
      if (cfg?.history || cfg?.followUps) {
        inspect(
          "storage",
          () => {
            accessSync(gitDir, constants.W_OK | constants.X_OK);
            for (const file of [
              ...(cfg.history ? ["codex-router.sqlite" as const] : []),
              ...(cfg.followUps ? ["codex-router-followups.sqlite" as const] : []),
            ]) {
              const path = location(project, file);
              if (existsSync(path)) accessSync(path, constants.R_OK | constants.W_OK);
            }
          },
          "Local storage paths accessible.",
          "Check Git metadata permissions and router database paths.",
        );
      }
    }
  }

  if (!project || failed()) {
    report("credentials", "skip", "Fix the local errors before checking credentials.");
  } else if (paused) {
    report("credentials", "skip", "Credential lookup skipped while routing is paused.");
  } else {
    try {
      source = await (options.lookup ?? credentialSource)(project.root);
      const labels = {
        DECISIONS_API_KEY: "DECISIONS_API_KEY override",
        project: "Project Keychain key",
        shared: "Default Keychain key",
      };
      report("credentials", "pass", `${labels[source]} available locally.`);
    } catch (error) {
      report(
        "credentials",
        "fail",
        error instanceof RouterError ? error.message : "Could not read the active key.",
      );
    }
  }
  return {
    version,
    ok: !failed(),
    root: project?.root ?? null,
    mode,
    paused,
    credentialSource: source,
    checks,
    manual: [
      "Check ChatGPT sign-in, project trust and hook approval in Codex (/hooks).",
      "Offline only. API access, credits and worker execution were not tested.",
    ],
  };
}
