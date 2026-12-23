import type { main } from "./cli";
import type { InstallMode } from "./installation";
import type { SettingsAction } from "./project";
import type { Key } from "node:readline";
import { version } from "../package.json";
import { estimatedStandardUsd, profileLabel, RouterError } from "./decision";
import { formatComparison, formatStats, type StatsReport, type StatsView } from "./stats";

// Style terminal output only. The CLI's JSON and all hook responses bypass this layer.
export function terminal(stream: Pick<NodeJS.WriteStream, "isTTY" | "columns">) {
  const color = stream.isTTY && process.env.NO_COLOR === undefined && process.env.TERM !== "dumb";
  const paint = (code: string, text: string) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
  const accent = (text: string) => paint("36", text);
  const bold = (text: string) => paint("1", text);
  const muted = (text: string) => paint("2", text);
  const width = Math.max(32, stream.columns || 80);
  // Keep the original line breaks between options, even on a narrow terminal.
  const paragraph = (text: string) =>
    text
      .split("\n")
      .map((line) => {
        const lines: string[] = [];
        let current = "";
        for (const word of line.split(" ")) {
          if (current && current.length + word.length + 3 > width) {
            lines.push(current);
            current = "";
          }
          current += (current ? " " : "") + word;
        }
        return "  " + [...lines, current].join("\n  ");
      })
      .join("\n");
  const header = (title: string) =>
    `\n  ${accent("◆")}  ${bold("Codex Router")}  ${muted("·  " + title)}\n`;
  const success = (text: string) => `  ${paint("32", "✓")}  ${text}`;
  const next = (text: string) => `  ${accent("→")}  ${text}`;
  const error = (text: string) =>
    paragraph("Error  " + text).replace("Error", paint("31;1", "Error"));
  return { accent, bold, muted, header, success, next, error, paragraph, width };
}

type Choices = readonly (readonly [answers: readonly string[], label: string])[];

// Readline never echoes input. Build visible shortcuts only from the allowed
// answers, so even a credential pasted into a menu stays private.
function matchChoice(choices: Choices, value: string) {
  const token = value.toLowerCase();
  const index = choices.findIndex(([answers]) => answers.includes(token));
  const prefix = choices.flatMap(([answers]) => answers).find((answer) => answer.startsWith(token));
  return { index, text: prefix?.slice(0, token.length) };
}

export function ask(
  message: string,
  title: string,
  choices?: Choices,
  initial?: number,
): Promise<string>;
export function ask(
  message: string,
  title: string,
  choices: Choices,
  initial: number,
  until: AbortSignal,
): Promise<string | undefined>;
export async function ask(
  message: string,
  title: string,
  choices?: Choices,
  initial = 0,
  until?: AbortSignal,
) {
  const { createInterface } = await import("node:readline/promises");
  if (until?.aborted) return;
  const input = process.stdin;
  const output = process.stderr;
  const { bold, accent, muted, paragraph, width } = terminal(output);
  // Keep the menu on one line per option so arrow-key redraws stay aligned.
  const shortcutWidth =
    choices && width < 40
      ? Math.max(...choices.map(([answers]) => (answers[0]?.length ?? 0) + 3))
      : 10;
  const rl = createInterface({ input, terminal: true, historySize: 0 });
  const controller = new AbortController();
  const cursor = process.env.TERM !== "dumb";
  let selected = initial;
  let submitted = false;
  let highlighted: number | undefined;
  let previous = "";

  function render(value: string, confirmed = false) {
    // Limit the mask to one short line regardless of the length of a key.
    let text = "•".repeat(Math.min(value.length, 8));
    let frame = "";
    if (choices) {
      const match = matchChoice(choices, value);
      const index = value ? match.index : selected;
      const label = choices[index]?.[1];
      text = match.text ?? "Invalid choice";
      if (confirmed && label) text = text ? text + "  " + label : label;
      if (!cursor && !text) text = label ?? "";
      if (highlighted === undefined || (cursor && highlighted !== index)) {
        const rows = choices.map(([answers, description], i) => {
          const shortcut = ("[" + answers[0] + "]").padEnd(shortcutWidth);
          return cursor && index === i
            ? "  " + accent("❯ " + shortcut) + bold(description)
            : "    " + muted(shortcut) + description;
        });
        if (highlighted !== undefined) frame = `\r\x1b[${rows.length}A`;
        frame += rows.join("\n") + "\n  " + accent("›") + " ";
        highlighted = index;
      }
    }
    if (!frame && previous === text) return;
    if (!frame) frame = "\b".repeat(previous.length);
    const clear = Math.max(0, previous.length - text.length);
    output.write(frame + text + " ".repeat(clear) + "\b".repeat(clear));
    previous = text;
  }

  function onKey(_char: string, key: Key) {
    if (!choices || submitted) return;
    // A paste can include more keystrokes after Return in the same input chunk.
    if (key.name === "return" || key.name === "enter") {
      submitted = true;
      return;
    }
    if (key.name === "up" || key.name === "down") {
      const index = rl.line ? matchChoice(choices, rl.line).index : selected;
      // Clear any shortcut before navigating. Readline owns the editing buffer.
      if (rl.line) {
        rl.write("", { ctrl: true, name: "e" });
        rl.write("", { ctrl: true, name: "u" });
      }
      selected =
        index < 0 ? 0 : (index + (key.name === "down" ? 1 : -1) + choices.length) % choices.length;
    } else selected = initial;
  }
  // Inspect the complete edited line once per chunk, never each byte of a paste.
  function onInput(chunk: Buffer | string) {
    if (!chunk.includes("\r") && !chunk.includes("\n")) render(rl.line);
  }
  rl.once("SIGINT", () => controller.abort());
  rl.once("close", () => controller.abort());
  input.on("keypress", onKey);
  input.on("data", onInput);
  try {
    output.write(`\n  ${bold(title)}\n${paragraph(message)}\n`);
    if (!choices) output.write("  " + accent("›") + " ");
    render("");
    const signal = until ? AbortSignal.any([controller.signal, until]) : controller.signal;
    const answer = await rl.question("", { signal });
    render(answer, true);
    if (!choices) return answer.trim();
    // Only accept the same exact shortcut the menu showed as valid.
    const index = answer ? matchChoice(choices, answer).index : selected;
    const result = choices[index]?.[0][0];
    if (result === undefined) throw new RouterError("Invalid choice. Cancelled.");
    return result;
  } catch (error) {
    // An external event advances the guide without submitting a menu choice.
    if (until?.aborted) return;
    if (error instanceof RouterError) throw error;
    throw new RouterError("Cancelled.");
  } finally {
    input.off("keypress", onKey);
    input.off("data", onInput);
    rl.close();
    output.write("\n");
  }
}

export async function chooseSettings(
  mode: InstallMode,
  { history, followUps, hasNotes }: { history: boolean; followUps: boolean; hasNotes: boolean },
): Promise<SettingsAction | undefined> {
  const answer = await ask(
    `${mode === "personal" ? "Personal" : "Team"} · History ${history ? "on" : "off"} · Follow-ups ${followUps ? "on" : "off"}\n` +
      (hasNotes
        ? "Reusing these settings will send applicable project notes to OpenAI Decisions when you route a prompt.\n"
        : "") +
      "Starting fresh saves a backup in this checkout's Git metadata.",
    "Previous settings found",
    [
      [["r", "reuse"], "Reuse existing settings"],
      [["d", "defaults"], "Start with default settings"],
      [["c", "cancel"], "Cancel"],
    ],
  );
  if (answer === "r") return "reuse";
  if (answer === "d") return "reset";
  process.stderr.write("  Routing remains disabled. No project files changed.\n");
}

export function help(topic?: string) {
  const { header, accent, bold, muted, paragraph, width } = terminal(process.stdout);
  const selected: string[] = [];
  const row = (command: string, description: string) => {
    const line =
      width < 76 || command.length >= 26
        ? "  " + accent(command) + "\n" + muted(paragraph(description))
        : "  " + accent(command.padEnd(26)) + description;
    if (topic && (command === topic || command.startsWith(topic + " "))) selected.push(line);
    return line;
  };
  const full = [
    header(`v${version}`),
    paragraph("Automatically choose a model and reasoning effort for each task."),
    "",
    "  " + bold("Get started"),
    row("check [--json] [path]", "Check readiness without accessing credentials"),
    row("demo [--json]", "Explore offline scenarios without an API key"),
    row("playground", "Edit sample prompts or try your own without running workers"),
    row("setup [path]", "Choose an API key and optionally enable routing"),
    row("setup --shared", "Set the default API key for your projects"),
    row("verify [--json] [path]", "Walk through your first routed prompt"),
    row("doctor [--json] [path]", "Diagnose local routing without API requests"),
    row("update [--check] [--json]", "Install the latest macOS release or just check"),
    row("update --use-binary", "Switch a source link to the standalone release"),
    row("--version", "Print the installed version"),
    "",
    "  " + bold("Manage a project"),
    row("init --personal [path]", "Keep routing files local to this checkout"),
    row("init [--team] [path]", "Install routing for review and sharing in Git"),
    row("init --dry-run [path]", "Preview files for either mode without writing"),
    row("init --reuse-settings", "Reinstall with existing settings for the selected mode"),
    row("init --reset-settings", "Back up existing settings and start with defaults"),
    row("status [path]", "Check the installation and worker profiles"),
    row("pause [path]", "Handle new prompts directly in this checkout"),
    row("resume [path]", "Restore routing for new prompts here"),
    row("history on|off [path]", "Start or stop local history"),
    row("execution on|off [path]", "Add or remove the worker activity hook"),
    row(
      "activity [--watch | --json] [path]",
      "See prompt selections and separate worker observations",
    ),
    row("stats [--days N] [--json] [path]", "Review selections and Decisions usage"),
    row(
      "stats --compare [--days N] [--json] [path]",
      "Compare recorded usage with the prior period",
    ),
    row("stats --interactive [path]", "Explore time ranges and worker activity"),
    "",
    "  " + bold("Test routing"),
    row("preview [--defaults]", "Inspect a request locally without sending it"),
    row("route", "Ask Decisions to choose a worker"),
    row("retry <name> complexity", "Request one stronger worker"),
    "",
    "  " + bold("Remove Codex Router"),
    row("remove [path]", "Disable routing in one project and keep keys and history"),
    row("key remove", "Choose a saved API key to forget"),
    row("key remove --project [path]", "Forget only this checkout's key"),
    row("key remove --shared", "Forget the default key for all projects"),
    row("uninstall [--dry-run]", "Preview or remove the CLI and current project routing"),
    "",
    "  " + bold("Automation"),
    row("key", "Replace the default key with a key from stdin"),
    row("hook", "Handle a Codex UserPromptSubmit event"),
    row("observe", "Handle a worker observation from stdin"),
    "",
    muted(paragraph("Run codex-router with no arguments for the menu.")),
    muted(paragraph("Use codex-router help <command> for details.")),
    muted(paragraph("Pipe text to preview and route. Never include secrets.")),
    "",
  ].join("\n");
  if (!topic) return full;
  if (!selected.length) throw new RouterError("Unknown command. Try --help.");
  const tips: Record<string, string> = {
    demo: "Choose a recording with the arrow keys. Press Return to step through turns or type a and press Return to replay all.",
    status: "Check installed files and local settings. Confirm hook approval in Codex with /hooks.",
    pause: "Skip Decisions and delegation on new prompts here. Use resume to restore routing.",
    resume: "New prompts and applicable notes can go to Decisions and use API credits.",
    remove:
      "Run at the checkout root. Edited settings, saved keys and recorded history are preserved.",
    observe: "Used by the optional asynchronous worker hook. Receives a Codex event on stdin.",
    hook: "Called by Codex. A submission can send prompt text to Decisions and spend API credits.",
    setup:
      "Run in a Git project. Key setup and project activation are separate. New projects stay off by default. Use --shared for the default key only.",
    check:
      "Checks Git, Codex availability and project files offline. Run doctor after installation.",
    init: "Combine a mode with --dry-run to preview changes. Team is the default. Choose either --reuse-settings or --reset-settings for retained settings.",
    playground:
      "Examples have fixed targets. Custom prompts require a separately approved Decisions request for a real selection.",
    verify: "Starts offline. You approve the hook and submit the optional test in Codex.",
    doctor: "Reads the local credential source after project checks. No request is sent.",
    activity: "Enable history for selections and execution for separate worker observations.",
    stats: "Choose --compare or --interactive. Use --days 1 to 9999. History is off by default.",
    history: "Turning history off keeps existing records. In Team mode review changes in Git.",
    execution: "Enable history first. Review hook changes in /hooks and start a new chat.",
    preview:
      "Pipe synthetic text on stdin. The request is printed locally, including applicable notes.",
    route: "Pipe synthetic text on stdin. Sends a billable Decisions request. Check credits first.",
    retry:
      "Use only for unresolved complexity. Check credits before sending another Decisions request.",
    key: "Piping a key replaces your default key without confirmation. Use setup for interactive entry.",
    "key remove": "Choose one scope. Removing a key can interrupt routing in projects using it.",
    uninstall: "Start with --dry-run. Remove routing from other projects before removing the CLI.",
    update: "--check is read-only. For Homebrew use brew upgrade codex-router.",
  };
  return [
    header(topic),
    ...selected,
    "",
    paragraph(tips[topic] ?? "Run codex-router --help to see related commands."),
    "",
  ].join("\n");
}

export async function browseStats(read: (days?: number) => StatsReport, days?: number) {
  let view: StatsView = "overview";
  let report = read(days);
  while (true) {
    console.log(formatStats(report, terminal(process.stdout), view));
    const action = await ask("Use ↑/↓ or a shortcut, then Return.", "Explore stats", [
      [["q"], "Exit"],
      [["o"], "Overview"],
      [["p"], "Profiles"],
      [["s"], "Recent selections"],
      [["w"], "Worker activity"],
      [["t"], "Time range"],
      [["r"], "Refresh"],
    ]);
    if (action === "q") return;
    if (action === "t") {
      const period = await ask("Choose a rolling period.", "Time range", [
        [["a"], "All time"],
        [["1"], "Last 24 hours"],
        [["7"], "Last 7 days"],
        [["30"], "Last 30 days"],
      ]);
      days = period === "a" ? undefined : Number(period);
    }
    if (action === "t" || action === "r") report = read(days);
    else if (action === "p") view = "profiles";
    else if (action === "s") view = "recent";
    else if (action === "w") view = "workers";
    else view = "overview";
  }
}

type Result = NonNullable<Awaited<ReturnType<typeof main>>>;
export function formatResult(result: Result, forceJson = false) {
  const json = () => JSON.stringify(result, null, 2);
  if (forceJson || !process.stdout.isTTY) return json();
  const { header, muted, success, next, error, bold, paragraph, width } = terminal(process.stdout);
  if ("updateAvailable" in result) {
    const { current, latest, updated, updateAvailable, linked } = result;
    const lines = [header("Update")];
    if (updated) {
      lines.push(
        success(
          result.previous === current
            ? `Installed Codex Router ${current}.`
            : `Updated Codex Router from ${result.previous} to ${current}.`,
        ),
      );
      if (result.switchedToBinary)
        lines.push(
          paragraph(
            "The standalone release replaced the shortcut. Your source checkout is unchanged.",
          ),
        );
      lines.push(next("Run codex-router doctor in an enabled project to check your setup."));
    } else if (updateAvailable) {
      lines.push(
        paragraph(`Version ${latest} is available. You have ${current}.`),
        next(
          linked
            ? "Rebuild your checkout or switch to the standalone release with codex-router update --use-binary."
            : "Run codex-router update to install it.",
        ),
      );
    } else if (latest === current) {
      lines.push(success(`Codex Router ${current} is up to date.`));
    } else {
      lines.push(
        paragraph(
          `Installed version ${current} is newer than release ${latest}. Kept the installed version.`,
        ),
      );
    }
    return lines.join("\n") + "\n";
  }
  if ("checks" in result) {
    const lines = [header(`Doctor · v${result.version}`)];
    if (result.root) lines.push(paragraph(JSON.stringify(result.root)), "");
    for (const check of result.checks) {
      if (check.status === "pass") lines.push(success(check.message));
      if (check.status === "warn") lines.push("  " + bold("!") + "  " + check.message);
      if (check.status === "skip") lines.push(muted("  –  " + check.message));
      if (check.status === "fail") lines.push(error(check.message));
      if (check.fix) lines.push(next(check.fix));
    }
    const warnings = result.checks.filter((c) => c.status === "warn").length;
    const summary = !result.ok
      ? "Fix the errors above and rerun doctor."
      : warnings
        ? "Local checks passed with warnings."
        : "Local checks passed.";
    return [
      ...lines,
      "",
      paragraph(bold(summary)),
      ...result.manual.map((line) => muted(paragraph(line))),
      "",
    ].join("\n");
  }
  const field = (name: string, value: string | number) => "  " + muted(name.padEnd(18)) + value;
  const state = (enabled?: boolean) => (enabled ? "On" : "Off");
  const usd = (value: number | null) => (value === null ? "Unavailable" : "$" + value.toFixed(7));
  if ("latencyMs" in result) {
    return [
      header("Decisions selection"),
      field("Profile", bold(profileLabel(result))),
      field("Worker", result.name),
      ...(result.historyWarning ? [paragraph("Warning · " + result.historyWarning)] : []),
      field("Model", result.model),
      field("Decision time", result.latencyMs + " ms"),
      field("Input tokens", result.inputTokens ?? "Unreported"),
      field(
        "Est. uncached",
        usd(result.inputTokens === null ? null : estimatedStandardUsd(result.inputTokens)),
      ),
      "",
      muted(paragraph("This command selects a worker without starting it.")),
      "",
    ].join("\n");
  }
  if ("changed" in result && "paused" in result) {
    return [
      header("Routing"),
      paragraph(JSON.stringify(result.root)),
      "",
      success(
        result.paused
          ? result.changed
            ? "Routing paused."
            : "Routing is already paused."
          : result.changed
            ? "Routing resumed."
            : "Routing is already enabled.",
      ),
      paragraph(
        result.paused
          ? "New prompts stay with the main chat. The router skips Decisions. Work already started can finish."
          : "New prompts and applicable notes can go to Decisions and use API credits. Check hook approval in /hooks.",
      ),
      next(result.paused ? "codex-router resume" : "codex-router pause"),
      "",
    ].join("\n");
  }
  if ("changed" in result && "execution" in result) {
    return [
      header("Worker activity"),
      success(`Execution hook is ${result.execution ? "installed" : "off"}.`),
      ...(result.mode === "team" && result.changed
        ? [paragraph("Review the hook and manifest changes before sharing them in Git.")]
        : []),
      ...(result.changed
        ? [next("Review the project hooks in /hooks and start a fresh chat.")]
        : []),
      next(
        result.execution
          ? "Follow local records with codex-router activity --watch."
          : "Previous observations remain available in codex-router stats.",
      ),
      "",
    ].join("\n");
  }
  if ("changed" in result) {
    return [
      header("Routing history"),
      success(`Recording is ${result.history ? "on" : "off"}.`),
      ...(result.mode === "team" && result.changed
        ? [
            paragraph(
              "Review .codex/router.json before committing. This setting affects the team if shared.",
            ),
          ]
        : []),
      next(
        result.history
          ? "Review future selections with codex-router activity."
          : "Previous records remain available in codex-router stats.",
      ),
      "",
    ].join("\n");
  }
  if ("subscriptionSavings" in result) return formatComparison(result, terminal(process.stdout));
  if ("totals" in result) return formatStats(result, terminal(process.stdout));
  const mode = (value: "personal" | "team", ignored: string[]) => [
    field(
      "Mode",
      value === "personal" ? "Personal · Local to this checkout" : "Team · Review changes in Git",
    ),
    ...(ignored.length
      ? [
          field("Ignored by Git", ignored.length),
          next("Review ignore rules before sharing the installation."),
        ]
      : []),
  ];
  const settingsResult = (result: Extract<Result, { coordinator: string }>) => [
    ...(result.settingsAction === "reuse" ? [success("Reused existing settings.")] : []),
    ...(result.backupPath ? [field("Backup", JSON.stringify(result.backupPath))] : []),
  ];
  const nextSteps = (paused: boolean) =>
    paused
      ? [
          "",
          paragraph("Routing is paused in this checkout. New prompts stay with the main chat."),
          next("codex-router resume"),
        ]
      : [
          "",
          "  " + bold("Next · Verify in this project"),
          next("codex-router verify"),
          paragraph("The guide starts offline. In Codex, approve only trusted hooks in /hooks."),
          paragraph("You can then choose whether to test a live prompt and check the worker."),
        ];
  if ("setup" in result) {
    const { source, verified } = result.setup;
    const key =
      source === "DECISIONS_API_KEY"
        ? source
        : (source === "project" ? "This project" : "Default") + " · macOS Keychain";
    const keyDetails = [
      field("API key", key),
      field("Key test", verified ? "Verified" : "Skipped"),
      ...(source === "DECISIONS_API_KEY"
        ? [muted(paragraph("Make sure Codex can read DECISIONS_API_KEY in its environment."))]
        : []),
    ];
    const lines: string[] = [];
    if (result.routing === "unchanged" || result.routing === "source") {
      lines.push(
        header("API key setup complete"),
        ...keyDetails,
        field(
          "Routing",
          result.routing === "source" ? "Off in the router source checkout" : "No project changes",
        ),
        "",
        next("To enable routing, run codex-router setup in a Git project."),
      );
    } else if (result.routing === "keyOnly") {
      lines.push(
        header("Key setup complete"),
        field("Routing", "Off"),
        ...keyDetails,
        next("Run codex-router setup when Codex is available."),
      );
    } else if (result.routing === "off" || result.routing === "cancelled") {
      lines.push(
        header("Project setup"),
        field("Routing", bold("Off")),
        ...keyDetails,
        "",
        paragraph("No routing hook was installed. Enable it later from the project root."),
        ...result.available.map((mode) => {
          const command = "codex-router init --" + mode;
          const label = mode === "personal" ? "Only for this checkout" : "Review changes in Git";
          return width >= 60
            ? next(command.padEnd(31) + muted(label))
            : muted(paragraph(label)) + "\n" + next(command);
        }),
      );
    } else {
      const { project } = result;
      lines.push(
        header("Setup complete"),
        field(
          "Routing",
          bold(
            project.paused
              ? "Paused"
              : result.routing === "existing"
                ? "Already installed"
                : "Installed",
          ),
        ),
        ...mode(project.mode, project.ignoredTeamFiles),
        ...keyDetails,
        field("Subagent profiles", project.workers),
      );
      if (result.routing === "installed")
        lines.push(
          field("Coordinator", result.project.coordinator),
          ...settingsResult(result.project),
        );
      lines.push(
        paragraph(
          `History ${state(project.history)} · Worker tracking ${state(project.execution)} · Follow-ups ${state(project.followUps)}`,
        ),
        ...nextSteps(project.paused),
      );
    }
    return lines.join("\n") + "\n";
  }
  if ("installed" in result) {
    const lines = [header("Status"), field("Project", JSON.stringify(result.root))];
    if (result.installed) {
      lines.push(
        ...mode(result.mode, result.ignoredTeamFiles),
        field("Settings", JSON.stringify(result.settingsPath)),
        field("Subagent profiles", result.workers),
        field("Route updates", state(result.showRoute)),
        field("Expected hook", result.hookPath),
        field("History", state(result.history)),
        field("Worker hook", state(result.execution)),
        field("Follow-ups", state(result.followUps)),
        field("Project note", state(result.contextConfigured)),
        field("Directory notes", result.directoryContexts),
        "",
        success(result.paused ? "Routing is paused in this checkout." : "Routing is installed."),
        ...result.hookNotice.map(paragraph),
        next(result.hookTrust + ". Local checks cannot verify approval."),
        next(
          result.paused
            ? "Run codex-router resume to restore routing."
            : "Run codex-router verify for a guided first prompt.",
        ),
        ...(!result.paused
          ? [
              next(
                result.history
                  ? "Run codex-router activity --watch to follow local records."
                  : "Use codex-router history on to record local metrics.",
              ),
            ]
          : []),
      );
    } else {
      lines.push("", "  Routing is not installed.", next("Run codex-router setup to get started."));
    }
    return lines.join("\n") + "\n";
  }
  if ("coordinator" in result)
    return [
      header("Installation"),
      success("Installed routing for " + JSON.stringify(result.root)),
      ...mode(result.mode, result.ignoredTeamFiles),
      field("Subagent profiles", result.workers),
      field("Settings", JSON.stringify(result.settingsPath)),
      field("Coordinator", result.coordinator),
      ...result.hookNotice.map(paragraph),
      ...settingsResult(result),
      ...nextSteps(result.paused),
      "",
    ].join("\n");
  if ("canInstall" in result)
    return [
      header("Installation check"),
      ...mode(result.mode, result.ignoredTeamFiles),
      ...(result.settingsAction === "choose"
        ? [
            next(
              "Previous settings found. Choose whether to reuse them or start with defaults during installation.",
            ),
          ]
        : result.settingsAction === "reuse"
          ? [next("Existing settings will be reused.")]
          : result.settingsAction === "reset"
            ? [next("Existing settings will be backed up and reset to defaults.")]
            : []),
      ...result.hookNotice.map(paragraph),
      field("Files to change", result.files.length),
      ...result.files.map((file) => "    " + JSON.stringify(file)),
      success("No conflicts found in " + JSON.stringify(result.root)),
      "",
    ].join("\n");
  if ("removed" in result)
    return (
      header("Removal") +
      "\n" +
      success("Removed routing from this project.") +
      "\n" +
      paragraph("Saved keys and local history are unchanged.") +
      "\n" +
      next("To forget a saved key, run codex-router key remove.") +
      (result.retainedEditedSettings
        ? "\n  Kept settings at " +
          JSON.stringify(result.settingsPath) +
          ".\n" +
          next(`Run codex-router init --${result.mode} to use them again.`)
        : "") +
      "\n"
    );
  return json();
}
