import type { main } from "./cli";
import type { Key } from "node:readline";
import { version } from "../package.json";
import { RouterError } from "./decision";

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
    width < 76
      ? "  " + accent(command) + "\n" + muted(paragraph(description))
      : "  " + accent(command.padEnd(26)) + description;
  return [
    header(`v${version}`),
    paragraph("Automatically choose a model and reasoning effort for each task."),
    "",
    "  " + bold("Get started"),
    row("setup [path]", "Choose an API key and optionally enable routing"),
    row("setup --shared", "Set the default API key for your projects"),
    row("--version", "Print the installed version"),
    "",
    "  " + bold("Manage a project"),
    row("init [path]", "Install routing in a Git project"),
    row("init --dry-run [path]", "Check for conflicts without making changes"),
    row("status [path]", "Check the installation and worker profiles"),
    row("remove [path]", "Remove routing from a project"),
    row("stats", "Show local routing history"),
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
export function formatResult(result: Result) {
  const json = () => JSON.stringify(result, null, 2);
  if (!process.stdout.isTTY) return json();
  const { header, muted, success, next } = terminal(process.stdout);
  const field = (name: string, value: string | number) => "  " + muted(name.padEnd(18)) + value;
  const state = (enabled?: boolean) => (enabled ? "On" : "Off");
  if ("installed" in result) {
    const lines = [header("Status"), field("Project", JSON.stringify(result.root))];
    if (result.installed) {
      lines.push(
        field("Workers", result.workers),
        field("History", state(result.history)),
        field("Follow-ups", state(result.followUps)),
        field("Project note", state(result.contextConfigured)),
        field("Directory notes", result.directoryContexts),
        "",
        success("Routing is installed."),
        next(result.hookTrust),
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
      field("Workers", result.workers),
      field("Coordinator", result.coordinator),
      "",
      next(result.next),
      "",
    ].join("\n");
  if ("canInstall" in result)
    return (
      header("Installation check") +
      "\n" +
      success("No conflicts found in " + JSON.stringify(result.root)) +
      "\n"
    );
  if ("removed" in result)
    return (
      header("Removal") +
      "\n" +
      success("Removed routing from this project.") +
      (result.retainedEditedSettings ? "\n  Kept your changes to .codex/router.json." : "") +
      "\n"
    );
  return json();
}
