import { profileLabel, RouterError, worker } from "./decision";
import { doctor } from "./doctor";
import { hash, routerCommand } from "./installation";
import { startProbe } from "./probe";
import {
  checkoutIdentity,
  configuration,
  projectPaths,
  projectStatus,
  resumeHint,
} from "./project";
import { ask, terminal } from "./terminal";

const command = routerCommand + " hook";

// Public status deliberately omits note contents and request timeouts. Bind the
// guide to all validated settings without exposing those values in its output.
function verificationState(root: string) {
  const project = projectPaths(root);
  const local = projectStatus(project);
  if (!local.installed) throw new RouterError("Routing changed. Run codex-router doctor.");
  if (local.paused) throw new RouterError(resumeHint);
  const revision = hash(
    JSON.stringify([checkoutIdentity(project), local, configuration(project, local.mode)]),
  );
  return { project, local, revision };
}

export async function runVerify(target: string, json: boolean) {
  const interactive = !json && process.stdin.isTTY && process.stdout.isTTY && process.stderr.isTTY;
  const { header, paragraph, bold, success, next, error } = terminal(process.stdout);
  if (interactive) {
    console.log(header("First-run verification"));
    console.log("  " + bold("1  Check the project locally"));
    console.log(
      paragraph(
        "Checking project files and the local key source. macOS may ask for Keychain access.",
      ),
    );
  }
  const local = await doctor(target);
  // Pausing is intentional and healthy, but prevents a live verification.
  const blockers = local.checks.filter(
    (check) => check.status === "fail" || (local.paused && check.id === "routing"),
  );
  const warnings = local.checks.filter(
    (check) => check.status === "warn" && check.id !== "routing",
  );
  const blocked = blockers.length > 0;
  const summary = {
    status: blocked ? "blocked" : warnings.length ? "warning" : "passed",
    blockers: blockers.length,
    warnings: warnings.length,
  };
  const retry =
    local.ok && local.paused
      ? "Run codex-router resume, then run codex-router verify again."
      : "Fix the local checks, then run codex-router verify again.";
  const review = "Review the warnings before trying a prompt in Codex.";
  const warningCount = `${warnings.length} warning${warnings.length === 1 ? "" : "s"}`;
  if (!interactive) {
    console.log(
      JSON.stringify(
        {
          local,
          summary,
          hookApproval: "unchecked",
          selection: null,
          workerExecution: "unchecked",
          next: blocked
            ? retry
            : (warnings.length ? review + " " : "") +
              "Run codex-router verify in a terminal in this project.",
        },
        null,
        2,
      ),
    );
    if (blocked) process.exitCode = 1;
    return;
  }

  if (local.root) console.log(paragraph(JSON.stringify(local.root)));
  console.log();
  if (summary.status === "passed") console.log(success("Local checks passed."));
  else {
    const counts = [
      blockers.length && `${blockers.length} blocker${blockers.length === 1 ? "" : "s"}`,
      warnings.length && warningCount,
    ].filter(Boolean);
    console.log(
      "  " + bold([blocked ? "Verification blocked" : "Local checks", ...counts].join(" · ")),
    );
    for (const check of [...blockers, ...warnings]) {
      console.log(
        check.status === "fail" ? error(check.message) : paragraph("!  " + check.message),
      );
      if (check.fix && !(check.id === "routing" && local.ok))
        console.log(paragraph("→  " + check.fix));
    }
  }
  const credentials = local.checks.find((check) => check.id === "credentials");
  if (credentials?.status === "skip") console.log(paragraph("Credential lookup skipped."));
  if (credentials?.status === "pass") console.log(paragraph(credentials.message));
  console.log(paragraph("No API request was sent."));
  if (blocked || !local.root) {
    console.log(next(retry));
    process.exitCode = 1;
    return;
  }

  const root = local.root;
  const { local: initial, revision } = verificationState(root);
  const recheck = () => {
    const current = verificationState(root);
    if (current.revision !== revision)
      throw new RouterError("The checkout or installation changed. Restart codex-router verify.");
    return current.project;
  };
  console.log(
    [
      ...(warnings.length ? [paragraph(review)] : []),
      ...(local.credentialSource === "DECISIONS_API_KEY"
        ? [paragraph("Codex also needs DECISIONS_API_KEY in its environment.")]
        : []),
      "",
      "  " + bold("2  Review the hook in Codex"),
      paragraph(
        "Keep this terminal open. In a second terminal, open Codex in the same checkout and sign in with ChatGPT. In /hooks, look for UserPromptSubmit in " +
          initial.hookPath +
          ".",
      ),
      "    " + command,
      paragraph(
        "Check that the command appears once. Approve only if you trust the project and command. Start a fresh chat with /new, then use /model to select Sol Low.",
      ),
      "",
      "  " + bold("3  Try one prompt"),
      paragraph(
        "Submitting the prompt in Codex uses your ChatGPT plan and sends the prompt and applicable notes to Decisions. Each request can use API credits. A retry adds one request.",
      ),
      ...(initial.contextConfigured || initial.directoryContexts
        ? [paragraph("Project notes are configured. Review them before continuing.")]
        : []),
      paragraph(
        "Check your balance at https://platform.openai.com/settings/organization/billing/credit-grants",
      ),
    ].join("\n"),
  );
  const choice = await ask(
    "Choose Show prompt only after reviewing the hook and checking credits. Use ↑/↓ and Return. The guide never submits the prompt.",
    warnings.length ? `Ready to continue? · ${warningCount} to review` : "Ready to continue?",
    [
      [["q"], "Finish offline"],
      [["s"], "Show prompt"],
      [["h"], "Hook missing or disabled"],
    ],
  );
  if (choice === "q") {
    console.log(
      paragraph(
        "Stopped after local checks. Hook approval, routing and worker execution remain unchecked.",
      ),
    );
    return;
  }
  if (choice === "h") {
    console.log(
      paragraph(
        "Check project trust and the hook source path in /hooks. Reopen Codex in this checkout. For a linked worktree, check the main checkout or use a separate clone.",
      ),
    );
    process.exitCode = 1;
    return;
  }

  const probe = await startProbe(recheck());
  let answer: string | undefined;
  try {
    console.log(
      [
        "",
        "  " + bold("Copy this line exactly into the new Codex chat once"),
        "",
        probe.prompt,
        "",
        paragraph(
          initial.showRoute
            ? "Look for the selected profile in the first progress update."
            : "Route updates are off in Codex. The selection will still appear here.",
        ),
      ].join("\n"),
    );
    while (!probe.result()) {
      const action = await ask(
        "The result will appear here automatically. Press Return for help.",
        "Waiting for the routing result",
        [
          [["h"], "Show help"],
          [["q"], "Stop checking"],
        ],
        0,
        probe.received,
      );
      if (action === "q") {
        console.log(paragraph("Stopped checking. Any prompt already submitted may still run."));
        return;
      }
      if (!probe.result()) {
        recheck();
        console.log(
          paragraph(
            "No matching hook result yet. Check /hooks and the exact prompt. Use the same checkout and Mac for both terminals. Keep this guide open and avoid resending the prompt.",
          ),
        );
      }
    }
    recheck();
    const selection = probe.result();
    if (selection && selection !== "blocked" && selection !== "duplicate") {
      answer = await confirmWorker(selection, probe.duplicate);
      recheck();
    }
  } finally {
    probe.close();
  }
  const result = probe.result();
  if (result === "blocked" || result === "duplicate") {
    console.log(
      error(
        result === "blocked"
          ? "The submission hook blocked routing. Review the error in Codex and run codex-router doctor."
          : "Multiple hook results arrived. Check /hooks for duplicate commands and review API usage.",
      ),
    );
    process.exitCode = 1;
    return;
  }

  if (answer === "m") {
    console.log(success("You confirmed the selected worker ran and returned 42."));
    return;
  }
  process.exitCode = 1;
  console.log(
    paragraph(
      answer === "n"
        ? "Selection succeeded. Check subagent support, project instructions and any permission messages in Codex."
        : answer === "d"
          ? "Review the worker details, any escalation and errors in this turn. Run codex-router doctor to check worker definitions."
          : "Selection succeeded. Worker execution remains unconfirmed. Inspect the completed child task in Codex.",
    ),
  );
}

async function confirmWorker(selection: string, duplicate: AbortSignal) {
  const { bold, paragraph, success } = terminal(process.stdout);
  const role = worker(selection);
  console.log(
    [
      "",
      success("The submission hook selected " + profileLabel(role) + "."),
      paragraph(role.name + " · " + role.model + " · " + role.effort),
      "",
      "  " + bold("4  Check the worker in Codex"),
      paragraph(
        "Wait for Codex to finish. Open /subagents and inspect the child task for this turn. Compare the worker, model and effort above. Check that the worker finished and returned 42. A selection alone cannot confirm execution.",
      ),
    ].join("\n"),
  );
  return ask(
    "If any detail is hidden, choose Could not confirm.",
    "Worker result",
    [
      [["u"], "Could not confirm"],
      [["m"], "Matched and returned 42"],
      [["n"], "No worker ran"],
      [["d"], "Different or incomplete"],
    ],
    0,
    duplicate,
  );
}
