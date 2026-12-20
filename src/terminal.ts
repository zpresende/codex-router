import type { main } from "./cli";
import type { Key } from "node:readline";
import { version } from "../package.json";
import { estimatedStandardUsd, profileLabel, RouterError, worker } from "./decision";

// Style terminal output only. The CLI's JSON and all hook responses bypass this layer.
export function terminal(stream: NodeJS.WriteStream) {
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
  const error = (text: string) => `  ${paint("31;1", "Error")}  ${text}`;
  return { accent, bold, muted, header, success, next, error, paragraph, width };
}

type Choices = readonly [answers: readonly string[], label: string][];

// Readline never echoes input. Build visible shortcuts only from the allowed
// answers, so even a credential pasted into a menu stays private.
function matchChoice(choices: Choices, value: string) {
  const token = value.toLowerCase();
  const index = choices.findIndex(([answers]) => answers.includes(token));
  const prefix = choices.flatMap(([answers]) => answers).find((answer) => answer.startsWith(token));
  return { index, text: prefix?.slice(0, token.length) };
}

export async function ask(message: string, title: string, choices?: Choices) {
  const { createInterface } = await import("node:readline/promises");
  const input = process.stdin;
  const output = process.stderr;
  const { bold, accent, muted, paragraph } = terminal(output);
  const rl = createInterface({ input, terminal: true, historySize: 0 });
  const controller = new AbortController();
  const cursor = process.env.TERM !== "dumb";
  let selected = 0;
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
          const shortcut = ("[" + answers[0] + "]").padEnd(10);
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
    } else selected = 0;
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
    const answer = await rl.question("", { signal: controller.signal });
    render(answer, true);
    if (!choices) return answer.trim();
    // Only accept the same exact shortcut the menu showed as valid.
    const index = answer ? matchChoice(choices, answer).index : selected;
    const result = choices[index]?.[0][0];
    if (result === undefined) throw new RouterError("Invalid choice. Setup cancelled.");
    return result;
  } catch (error) {
    if (error instanceof RouterError) throw error;
    throw new RouterError("Cancelled.");
  } finally {
    input.off("keypress", onKey);
    input.off("data", onInput);
    rl.close();
    output.write("\n");
  }
}

export function help() {
  const { header, accent, bold, muted, paragraph, width } = terminal(process.stdout);
  const row = (command: string, description: string) =>
    width < 76 || command.length >= 26
      ? "  " + accent(command) + "\n" + muted(paragraph(description))
      : "  " + accent(command.padEnd(26)) + description;
  return [
    header(`v${version}`),
    paragraph("Automatically choose a model and reasoning effort for each task."),
    "",
    "  " + bold("Get started"),
    row("setup [path]", "Choose an API key and optionally enable routing"),
    row("setup --shared", "Set the default API key for your projects"),
    row("doctor [--json] [path]", "Diagnose local routing without API requests"),
    row("--version", "Print the installed version"),
    "",
    "  " + bold("Manage a project"),
    row("init --personal [path]", "Keep routing files local to this checkout"),
    row("init [--team] [path]", "Install routing for review and sharing in Git"),
    row("init --dry-run [path]", "Preview files for either mode without writing"),
    row("status [path]", "Check the installation and worker profiles"),
    row("remove [path]", "Remove routing from a project"),
    row("history on|off [path]", "Start or stop local history"),
    row("stats [--days N] [--json] [path]", "Review selections and Decisions usage"),
    "",
    "  " + bold("Test routing"),
    row("preview [--defaults]", "Inspect a request locally without sending it"),
    row("route", "Ask Decisions to choose a worker"),
    row("retry <name> complexity", "Request one stronger worker"),
    "",
    "  " + bold("Automation"),
    row("key", "Replace the default key with a key from stdin"),
    row("hook", "Handle a Codex UserPromptSubmit event"),
    "",
    muted(paragraph("Run codex-router setup in your Git project to get started.")),
    muted(paragraph("Pipe text to preview and route. Never include secrets.")),
    "",
  ].join("\n");
}

type Result = NonNullable<Awaited<ReturnType<typeof main>>>;
export function formatResult(result: Result, forceJson = false) {
  const json = () => JSON.stringify(result, null, 2);
  if (forceJson || !process.stdout.isTTY) return json();
  const { header, muted, success, next, error, bold, paragraph } = terminal(process.stdout);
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
          ? "Review future selections with codex-router stats."
          : "Previous records remain available in codex-router stats.",
      ),
      "",
    ].join("\n");
  }
  if ("totals" in result) {
    const { totals: t, days, history } = result;
    const period = days === null ? "All time" : days === 1 ? "Last 24 hours" : `Last ${days} days`;
    const lines = [
      header("Routing usage · " + period),
      field(
        "History",
        {
          on: "On",
          off: "Off",
          uninstalled: "Routing is not installed",
          unknown: "Check codex-router doctor",
        }[history],
      ),
    ];
    if (history === "off")
      lines.push(next("Run codex-router history on to record future selections."));
    if (!t.requests) {
      lines.push(
        "",
        paragraph(days ? "No selections recorded in this period." : "No selections recorded yet."),
        "",
      );
      return lines.join("\n");
    }
    const count = (n: number) => n.toLocaleString("en-US");
    const sources = { hook: "Prompt", route: "Manual", retry: "Retry", unknown: "Unknown" };
    lines.push(
      field("Selections", bold(count(t.requests))),
      field(
        "By source",
        `Prompts ${count(t.submissions)} · Manual ${count(t.manual)} · Retries ${count(t.retries)}` +
          (t.unknown ? ` · Unknown ${count(t.unknown)}` : ""),
      ),
      "",
      "  " + bold("Decisions API"),
      field("Mean latency", t.mean_ms + " ms"),
      field(
        "Input tokens",
        t.known_input_tokens === null ? "Unreported" : count(t.known_input_tokens),
      ),
      field(
        t.reported && t.reported < t.requests ? "Partial estimate" : "Est. input cost",
        usd(t.estimated_standard_usd),
      ),
      muted(
        paragraph(
          `Tokens reported for ${count(t.reported)} of ${count(t.requests)}. Estimates use the standard uncached rate. Actual charges may vary.`,
        ),
      ),
      "",
      "  " + bold("Selected profiles"),
    );
    for (const row of result.routes) {
      const percent = ((100 * row.requests) / t.requests).toFixed(1);
      lines.push(
        field(
          profileLabel(worker(row.worker)),
          `${count(row.requests)}  ·  ${percent}%  ·  ${row.mean_ms} ms avg`,
        ),
      );
    }
    lines.push("", "  " + bold("Recent selections · UTC"));
    for (const row of result.recent) {
      const stamp = row.created_at.slice(0, 16);
      const info = `${profileLabel(worker(row.worker)).padEnd(14)}${sources[row.source].padEnd(8)}${row.latency_ms} ms`;
      lines.push(field(stamp, info));
    }
    lines.push(
      "",
      muted(paragraph("Check execution in Codex. Subscription savings are not measured.")),
      "",
    );
    return lines.join("\n");
  }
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
  if ("installed" in result) {
    const lines = [header("Status"), field("Project", JSON.stringify(result.root))];
    if (result.installed) {
      lines.push(
        ...mode(result.mode, result.ignoredTeamFiles),
        field("Settings", JSON.stringify(result.settingsPath)),
        field("Workers", result.workers),
        field("Route updates", state(result.showRoute)),
        field("History", state(result.history)),
        field("Follow-ups", state(result.followUps)),
        field("Project note", state(result.contextConfigured)),
        field("Directory notes", result.directoryContexts),
        "",
        success("Routing is installed."),
        next(result.hookTrust),
        next(
          result.history
            ? "Run codex-router stats to review selections."
            : "Use codex-router history on to record local metrics.",
        ),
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
      field("Workers", result.workers),
      field("Settings", JSON.stringify(result.settingsPath)),
      field("Coordinator", result.coordinator),
      "",
      next(result.next),
      "",
    ].join("\n");
  if ("canInstall" in result)
    return [
      header("Installation check"),
      ...mode(result.mode, result.ignoredTeamFiles),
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
      (result.retainedEditedSettings
        ? "\n  Kept your changes to " + JSON.stringify(result.settingsPath) + "."
        : "") +
      "\n"
    );
  return json();
}
