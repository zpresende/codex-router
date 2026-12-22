import { profileLabel, RouterError, worker } from "./decision";
import { doctor } from "./doctor";
import { routerCommand } from "./installation";
import { startProbe } from "./probe";
import { checkoutIdentity, projectPaths, status } from "./project";
import { ask, terminal } from "./terminal";

const command = routerCommand + " hook";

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
  const blockers = local.checks.filter((check) => check.status === "fail");
  const warnings = local.checks.filter((check) => check.status === "warn");
  const summary = {
    status: !local.ok ? "blocked" : warnings.length ? "warning" : "passed",
    blockers: blockers.length,
    warnings: warnings.length,
  };
  const retry = "Fix the local checks, then run codex-router verify again.";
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
          next: !local.ok
            ? retry
            : (warnings.length ? review + " " : "") +
              "Run codex-router verify in a terminal in this project.",
        },
        null,
        2,
      ),
    );
    if (!local.ok) process.exitCode = 1;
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
      "  " + bold([local.ok ? "Local checks" : "Verification blocked", ...counts].join(" · ")),
    );
    for (const check of [...blockers, ...warnings]) {
      console.log(
        check.status === "fail" ? error(check.message) : paragraph("!  " + check.message),
      );
      if (check.fix) console.log(paragraph("→  " + check.fix));
    }
  }
  const credentials = local.checks.find((check) => check.id === "credentials");
  if (credentials?.status === "skip") console.log(paragraph("Credential lookup skipped."));
  if (credentials?.status === "pass") console.log(paragraph(credentials.message));
  console.log(paragraph("No API request was sent."));
  if (!local.ok || !local.root) {
    console.log(next(retry));
    process.exitCode = 1;
    return;
  }

  const root = local.root;
  const identity = checkoutIdentity(projectPaths(root));
  const initial = status(root);
  if (!initial.installed) throw new RouterError("Routing changed. Run codex-router doctor.");
  const recheck = () => {
    const project = projectPaths(root);
    if (
      checkoutIdentity(project) !== identity ||
      JSON.stringify(status(root)) !== JSON.stringify(initial)
    )
      throw new RouterError("The checkout or installation changed. Restart codex-router verify.");
    return project;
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
  let result: string | undefined;
  try {
    console.log(
      [
        "",
        "  " + bold("Copy this line into the new Codex chat once"),
        "",
        "  " + probe.prompt,
        "",
        paragraph(
          initial.showRoute
            ? "Look for the selected profile in the first progress update."
            : "Route updates are off. You can still check the selection here.",
        ),
      ].join("\n"),
    );
    while (!result) {
      const action = await ask(
        "After Codex replies, return here and press Return. Checking again uses no credits.",
        "Check this prompt",
        [
          [["c"], "Check result"],
          [["q"], "Stop checking"],
        ],
      );
      if (action === "q") {
        console.log(paragraph("Stopped checking. Any prompt already submitted may still run."));
        return;
      }
      recheck();
      result = probe.result();
      if (!result)
        console.log(
          paragraph(
            "No matching hook result yet. Check /hooks and the exact prompt. Use the same checkout and Mac for both terminals. Check again here without resending the prompt.",
          ),
        );
    }
  } finally {
    probe.close();
  }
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

  const role = worker(result);
  console.log(
    [
      "",
      success("The submission hook selected " + profileLabel(role) + "."),
      paragraph(role.name + " · " + role.model + " · " + role.effort),
      "",
      "  " + bold("4  Check the worker in Codex"),
      paragraph(
        "Open /subagents in Codex and inspect the child task for this turn. Compare the worker, model and effort above. Check that the worker finished and returned 42. A selection alone cannot confirm execution.",
      ),
    ].join("\n"),
  );
  const answer = await ask("If any detail is hidden, choose Could not confirm.", "Worker result", [
    [["u"], "Could not confirm"],
    [["m"], "Matched and returned 42"],
    [["n"], "No worker ran"],
    [["d"], "Different or incomplete"],
  ]);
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
