import { createInterface } from "node:readline/promises";
import type { Key } from "node:readline";
import { credential } from "./credentials";
import {
  decide,
  effortText,
  efforts,
  estimatedStandardUsd,
  models,
  modelText,
  profileLabel,
  RouterError,
  worker,
  type Send,
} from "./decision";
import {
  checkoutIdentity,
  findProject,
  installationInfo,
  projectPaths,
  resumeHint,
  routingConfig,
} from "./project";
import { ask, terminal } from "./terminal";

// Fixed evaluation targets. Never use these as a local classifier for new text.
export const examples = [
  {
    title: "Change a label",
    prompt: "Change the primary button from 'Send' to 'Submit'.",
    target: "routed_sol_low",
    why: "One replacement with a direct check.",
  },
  {
    title: "Add a CLI flag",
    prompt:
      "Add a --json flag to the list command, following the other commands. Preserve default output and test both modes.",
    target: "routed_sol_medium",
    why: "An existing pattern covers the change. Testing both modes adds a second step.",
  },
  {
    title: "Compare designs",
    prompt:
      "Design a conflict resolution strategy for an offline collaborative drawing editor. Compare viable designs and demonstrate how each handles concurrent moves and deletes.",
    target: "routed_astra_high",
    why: "Choosing between designs takes judgment. Each design must handle several interacting edits.",
  },
  {
    title: "Investigate a race",
    prompt:
      "Find why our two-region job queue runs some tasks twice after failover. Reconcile conflicting traces and clocks, reproduce candidate races and verify the fix under partitions.",
    target: "routed_astra_xhigh",
    why: "Conflicting evidence calls for judgment. Each experiment informs the next one.",
  },
  {
    title: "Audit a protocol",
    prompt:
      "Independently audit our new consensus protocol before deployment. Derive safety invariants, exhaustively model-check bounded failures and partitions, cross-check with a second implementation, and resolve every counterexample.",
    target: "routed_astra_max",
    why: "The audit requires an independent model, exhaustive checks and an explanation for every discrepancy.",
  },
] as const;

// Only this editor echoes user text. Keep menu input on the restricted reader.
async function edit(initial: string) {
  const input = process.stdin;
  const output = process.stderr;
  const rl = createInterface({
    input,
    output,
    terminal: true,
    historySize: 0,
  });
  const controller = new AbortController();
  rl.once("SIGINT", () => controller.abort());
  rl.once("close", () => controller.abort());
  // Readline resolves a question at the first newline, even if it echoes
  // subsequent lines. Detect paste boundaries and trailing input separately.
  const bracketed = process.env.TERM !== "dumb";
  let pasting = false;
  let finishPaste: (() => void) | undefined;
  let terminator: "return" | "enter" | undefined;
  let multiline = false;
  function onKey(_char: string, key: Key) {
    if (terminator && !(terminator === "return" && key.name === "enter")) multiline = true;
    if (key.name === "paste-start") pasting = true;
    if (key.name === "paste-end") {
      pasting = false;
      finishPaste?.();
    }
    if (key.name === "return" || key.name === "enter") {
      terminator = key.name;
      if (pasting) multiline = true;
    }
  }
  input.on("keypress", onKey);
  try {
    if (bracketed) output.write("\x1b[?2004h");
    const line = rl.question("  › ", { signal: controller.signal });
    if (initial) rl.write(initial);
    const text = await line;
    // Drain a split paste before returning control to a menu or the shell.
    if (pasting && !controller.signal.aborted) {
      await new Promise<void>((resolve) => {
        finishPaste = resolve;
        controller.signal.addEventListener("abort", () => resolve(), { once: true });
      });
    }
    if (multiline || /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(text))
      throw new RouterError("Use a single line without control characters.");
    return text.trim();
  } catch (error) {
    if (error instanceof RouterError) throw error;
    throw new RouterError("Cancelled.");
  } finally {
    input.off("keypress", onKey);
    if (bracketed) output.write("\x1b[?2004l");
    rl.close();
  }
}

type Options = {
  setup?: (root: string) => Promise<void>;
  key?: (root: string) => Promise<string>;
  send?: Send;
};

function prepare() {
  const cwd = process.cwd();
  const project = projectPaths(cwd);
  const identity = checkoutIdentity(project);
  const config = routingConfig(project, cwd);
  function recheck() {
    const current = projectPaths(cwd);
    if (
      identity !== checkoutIdentity(current) ||
      JSON.stringify(routingConfig(current, cwd)) !== JSON.stringify(config)
    )
      throw new RouterError("The checkout or settings changed. Review the request again.");
  }
  return { root: project.root, config, recheck };
}

async function live(prompt: string, { key = credential, send }: Options) {
  const ui = terminal(process.stdout);
  let request;
  try {
    request = prepare();
  } catch (error) {
    if (!(error instanceof RouterError)) throw error;
    console.log(ui.error(error.message));
    if (error.message === resumeHint) return;
    console.log(
      ui.paragraph("Live selection needs an enabled Git checkout. Run codex-router setup there."),
    );
    return;
  }
  const { root, config, recheck } = request;
  const choice = await ask(
    (config.context
      ? "OpenAI Decisions will receive this prompt and the applicable project notes. Review your notes before sending."
      : "OpenAI Decisions will receive this prompt without project notes.") +
      "\nThis can spend API credits. Choose Send one request only after checking your balance.\nhttps://platform.openai.com/settings/organization/billing/credit-grants",
    "Review live request",
    [
      [["b"], "Back"],
      [["send"], "Send one request"],
    ],
  );
  if (choice !== "send") return;
  try {
    recheck();
    const secret = await key(root);
    recheck();
    console.log(ui.next("Asking Decisions…"));
    // Independent selections only. Never open history or the follow-up cache.
    return await decide(prompt, config, secret, undefined, send);
  } catch (error) {
    if (!(error instanceof RouterError)) throw error;
    console.log(ui.error(error.message));
  }
}

function availability() {
  try {
    const project = Bun.which("git") && findProject(process.cwd());
    if (!project)
      return { reason: "Live disabled · Open a Git checkout to run codex-router setup." };
    if (!installationInfo(project.root))
      return {
        reason: "Live disabled · Run codex-router setup in this checkout.",
        project,
        identity: checkoutIdentity(project),
      };
    if (routingConfig(project, process.cwd(), "preview").paused)
      return { reason: "Live disabled · " + resumeHint };
    return {};
  } catch {
    return { reason: "Live disabled · Check Git and run codex-router doctor." };
  }
}

async function pickProfile() {
  const { bold, paragraph } = terminal(process.stdout);
  const family = await ask(
    "Sol follows established methods. Astra handles expert judgment.",
    "Choose a model",
    [
      [["s"], "Sol"],
      [["a"], "Astra"],
    ],
  );
  const model = family === "s" ? models[0] : models[1];
  const summary = {
    low: "Direct check",
    medium: "Linked steps",
    high: "Edge cases",
    xhigh: "Experiments",
    max: "Full audit",
  };
  const level = await ask(
    "Choose the hardest step, including verification.",
    "Choose effort",
    efforts.map((effort, i) => [[String(i + 1)], effort + " · " + summary[effort]]),
  );
  const effort = efforts[Number(level) - 1]!;
  const label = profileLabel({ model, effort });
  console.log("\n" + bold(paragraph("Your pick · " + label)));
  console.log(paragraph(modelText[model]));
  console.log(paragraph(effortText[effort]));

  return label;
}

export async function runPlayground(options: Options = {}) {
  const { header, muted, accent, paragraph } = terminal(process.stdout);
  console.log(
    [
      header("Routing playground"),
      paragraph(
        "Examples show fixed targets. Write or edit a prompt to compare profiles yourself. Automatic selection needs an enabled checkout and a paid Decisions request.",
      ),
      muted(paragraph("No workers or history. Live selection requires your approval each time.")),
    ].join("\n"),
  );
  const menu: [string[], string][] = examples.map(({ title }, i) => [[String(i + 1)], title]);
  menu.push([["w"], "Write a prompt"], [["q"], "Exit"]);
  let previous: string | undefined;
  while (true) {
    const choice = await ask("Use ↑/↓ or a shortcut, then Return.", "Choose a prompt", menu);
    if (choice === "q") return;
    const example = examples[Number(choice) - 1];
    let prompt = example?.prompt ?? "";
    if (example) {
      console.log("\n" + paragraph(example.prompt));
      console.log(accent(paragraph("Offline target · " + profileLabel(worker(example.target)))));
      console.log(paragraph(example.why));
    }
    let pick: string | undefined;
    let editing = !example;
    while (true) {
      if (editing) {
        console.log(
          "\n" +
            paragraph("Use one line of synthetic text. Input is visible. Leave blank to go back."),
        );
        prompt = await edit(prompt);
        if (!prompt) break;
        editing = false;
        pick = undefined;
        console.log(
          muted(
            paragraph(
              "Local draft · No request sent. Custom prompts need Decisions for a real selection.",
            ),
          ),
        );
      }
      const access = availability();
      const actions: [string[], string][] = [
        [["b"], "Another prompt"],
        [["e"], "Edit prompt"],
        [["p"], "Explore a profile"],
      ];
      if (!access.reason) actions.push([["l"], "Review live request"]);
      if (access.project && options.setup) actions.push([["s"], "Exit and start setup"]);
      actions.push([["q"], "Exit"]);
      const action = await ask(
        access.reason ?? "Review the data and cost before sending.",
        "Explore this prompt",
        actions,
      );
      if (action === "s" && access.project && options.setup) {
        if (checkoutIdentity(projectPaths()) !== access.identity)
          throw new RouterError("Checkout changed. Run setup in the intended project.");
        return options.setup(access.project.root);
      }
      if (action === "q") return;
      if (action === "b") break;
      if (action === "e") editing = true;
      if (action === "p") pick = await pickProfile();
      if (action === "l") {
        const result = await live(prompt, options);
        if (!result) continue;
        console.log("\n" + accent(paragraph("Live selection · " + profileLabel(result))));
        console.log(paragraph(result.model + " · " + result.name));
        const usage =
          result.inputTokens === null
            ? "Input tokens and cost unavailable"
            : result.inputTokens +
              " input tokens · Est. uncached $" +
              estimatedStandardUsd(result.inputTokens).toFixed(7);
        console.log(paragraph(result.latencyMs + " ms · " + usage));
        if (pick) console.log(paragraph("Your pick · " + pick));
        if (previous) console.log(muted(paragraph("Previous live selection · " + previous)));
        previous = profileLabel(result);
      }
    }
  }
}
