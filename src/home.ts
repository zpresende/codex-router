import { version } from "../package.json";
import { RouterError } from "./decision";
import { findProject, checkoutIdentity, MissingHomebrewShortcut, projectSnapshot } from "./project";
import { ask, help, terminal } from "./terminal";

type Menu = [string[], string][];
type Execute = (args: string[]) => Promise<void>;

function inspect() {
  if (!Bun.which("git")) return { message: "Git is missing from PATH." };
  const project = findProject(process.cwd());
  if (!project) return { message: "Open a Git project to set up routing." };
  try {
    return projectSnapshot(project);
  } catch (error) {
    if (!(error instanceof MissingHomebrewShortcut)) throw error;
    return { repair: project.root, revision: checkoutIdentity(project), message: error.message };
  }
}

export async function home(execute: Execute) {
  const { header, paragraph, muted, error } = terminal(process.stdout);
  while (true) {
    const state = (() => {
      try {
        return inspect();
      } catch (e) {
        return {
          message:
            e instanceof RouterError
              ? e.message
              : "Could not inspect this checkout. Run codex-router doctor.",
        };
      }
    })();
    const local = "local" in state ? state.local : undefined;
    const repair = "repair" in state ? state.repair : undefined;
    const root = local?.root ?? repair;
    console.log(header((local?.installed ? "Project dashboard" : "Welcome") + " · v" + version));
    const menu: Menu = [];
    if (root) console.log(paragraph(JSON.stringify(root)));
    if (local?.installed) {
      console.log(
        paragraph(
          [
            `${local.mode === "personal" ? "Personal" : "Team"} · ${local.paused ? "Paused" : "Installed"} · ${local.workers} subagent profiles`,
            `History ${local.history ? "on" : "off"} · Worker hook ${local.execution ? "on" : "off"} · Follow-ups ${local.followUps ? "on" : "off"}`,
          ].join("\n"),
        ),
      );
      console.log(
        muted(
          paragraph(
            local.paused
              ? "New prompts stay with the main chat. Decisions is paused."
              : "Use Sol Low for coordination. Check approval in /hooks and completed workers in /subagents.",
          ),
        ),
      );
      for (const note of local.hookNotice) console.log(paragraph("!  " + note));
      menu.push(
        [["a"], "Recent activity"],
        [["s"], "Explore statistics"],
        [["t"], "Configure tracking"],
        [["p"], local.paused ? "Resume routing" : "Pause routing"],
        [["i"], "Project settings"],
        [["k"], "Key setup"],
      );
      if (!local.paused) menu.push([["v"], "Verify routing"]);
      menu.push([["w"], "Routing playground"], [["d"], "Try offline demo"]);
    } else {
      console.log(
        paragraph("Automatically choose a model and reasoning effort for each Codex prompt."),
      );
      console.log(
        paragraph("message" in state ? state.message : "Routing is off in this checkout."),
      );
      menu.push([["d"], "Try offline demo"], [["w"], "Routing playground"]);
      if (local) menu.push([["k"], "Set up this project"]);
      if (repair) menu.push([["k"], "Set up Homebrew shortcut"]);
    }
    menu.push([["c"], "Check compatibility"], [["h"], "All commands"], [["q"], "Exit"]);
    const choice = await ask(
      "Use ↑/↓ or a shortcut, then Return.",
      "What would you like to do?",
      menu,
    );
    if (choice === "q") return;
    if (choice === "h") {
      console.log(help());
      return;
    }
    if (choice === "c") {
      const { readiness } = await import("./readiness");
      readiness(process.cwd(), false);
      continue;
    }
    if (choice === "d" || choice === "w") {
      await execute([choice === "d" ? "demo" : "playground"]);
      continue;
    }
    if (!root || !("revision" in state)) continue;
    const recheck = () => {
      const next = inspect();
      if (next.revision !== state.revision)
        throw new RouterError("Checkout or routing changed. Reopen codex-router to review it.");
    };
    recheck();
    if (choice === "k") {
      await execute(["setup", root]);
      continue;
    }
    if (!local?.installed) continue;
    if (choice === "t" || choice === "p") {
      let args: string[];
      let explanation: string;
      if (choice === "p") {
        args = [local.paused ? "resume" : "pause"];
        explanation = local.paused
          ? [
              ...local.hookNotice,
              "New prompts and applicable notes can go to Decisions and use API credits.",
            ].join("\n")
          : "New prompts stay with the main chat. Work already started can finish.";
      } else {
        const tracking: Menu = [
          [["b"], "Back"],
          [["h"], local.history ? "Turn history off" : "Turn history on"],
        ];
        if (local.history || local.execution)
          tracking.push([["w"], local.execution ? "Remove worker hook" : "Add worker hook"]);
        const action = await ask(
          "History records future selections in Git metadata. The optional worker hook records separate model observations and needs history. Turning history off keeps existing records and leaves the hook in place.",
          "Tracking",
          tracking,
        );
        if (action === "b") continue;
        args =
          action === "h"
            ? ["history", local.history ? "off" : "on"]
            : ["execution", local.execution ? "off" : "on"];
        explanation =
          (local.mode === "team"
            ? "Team mode changes files for review in Git. "
            : "Personal mode keeps these changes local. ") +
          (action === "w"
            ? "Review the changed hook in /hooks and start a fresh chat."
            : "This changes the history preference only. No prompts are stored.");
      }
      if (
        (await ask(explanation, "Run codex-router " + args.join(" ") + "?", [
          [["b"], "Back"],
          [["y"], "Confirm"],
        ])) === "y"
      ) {
        recheck();
        await execute([...args, local.root]);
      }
      continue;
    }
    try {
      if (choice === "a") await execute(["activity", local.root]);
      if (choice === "s") await execute(["stats", "--interactive", local.root]);
      if (choice === "v") await execute(["verify", local.root]);
      if (choice === "i") await execute(["status", local.root]);
    } catch (e) {
      if (!(e instanceof RouterError) || e.message === "Cancelled.") throw e;
      console.log(error(e.message));
    }
  }
}
