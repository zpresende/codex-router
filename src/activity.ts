import { profileLabel, RouterError, worker } from "./decision";
import { recentActivity } from "./history";
import { checkoutIdentity, projectPaths, projectStatus } from "./project";
import { terminal } from "./terminal";

export function activityReader(target: string) {
  let identity: string | undefined;
  function check(actual: string) {
    identity ??= actual;
    if (identity !== actual)
      throw new RouterError("Checkout changed. Run codex-router activity again.");
  }
  return () => {
    const project = projectPaths(target);
    check(checkoutIdentity(project));
    const local = projectStatus(project);
    const state = local.installed
      ? {
          routing: local.paused ? ("paused" as const) : ("installed" as const),
          mode: local.mode,
          history: local.history,
          execution: local.execution,
          showRoute: local.showRoute,
          hookPath: local.hookPath,
          hookNotice: local.hookNotice,
        }
      : {
          routing: "uninstalled" as const,
          mode: null,
          history: false,
          execution: false,
          showRoute: null,
          hookPath: null,
          hookNotice: [],
        };
    const recent = recentActivity(project);
    check(checkoutIdentity(project));
    return { root: project.root, ...state, ...recent };
  };
}

type Activity = ReturnType<ReturnType<typeof activityReader>>;

export function formatActivity(
  report: Activity,
  ui: ReturnType<typeof terminal>,
  watching = false,
) {
  const { header, muted, paragraph, bold, accent } = ui;
  const { routing, history, execution, promptSelections, workerObservations } = report;
  const installed = routing !== "uninstalled";
  const recording = routing === "installed" && history;
  // Keep the checkout visible when watching several projects in separate terminals.
  const path = JSON.stringify(report.root).slice(1, -1);
  const suffix = Array.from(path).slice(-ui.width);
  while (Bun.stringWidth(suffix.join("")) > ui.width - 3) suffix.shift();
  const tail = suffix.join("");
  const shown = tail === path ? path : "…" + tail.slice(Math.max(0, tail.indexOf("/")));
  const lines = [
    header("Activity"),
    muted("  " + shown),
    bold(
      paragraph(
        installed
          ? `Routing ${routing} · ${report.mode === "team" ? "Team" : "Personal"}`
          : "Routing not installed",
      ),
    ),
    paragraph(`History ${history ? "on" : "off"} · Worker hook ${execution ? "on" : "off"}`),
  ];
  const hint = (message: string) => lines.push(muted(paragraph(message)));
  if (installed && !report.showRoute) hint("Route updates in chat are off.");
  if (!installed) hint("Run codex-router setup to enable routing.");
  else if (routing === "paused")
    hint("New prompts stay in the main chat. Run codex-router resume to restore routing.");
  else if (!history) hint("Run codex-router history on to record future selections.");
  else if (!execution) hint("Run codex-router execution on to record worker activity.");
  if (!recording && (promptSelections.length || workerObservations.length))
    hint("Recording stopped. Showing retained records.");
  else if (!execution && workerObservations.length)
    hint("Worker tracking is off. Showing retained observations.");
  if (installed) {
    hint(`Check ${report.hookPath} in /hooks. Approval is unverified.`);
    for (const note of report.hookNotice) hint(note);
  }

  // Keep each preset and model name together on narrow screens.
  function row(left: string, right: string) {
    const line = left + " · " + right;
    return paragraph(line.length + 2 <= ui.width ? line : left + "\n" + right);
  }
  lines.push("", accent(paragraph("Prompt selections · UTC")));
  if (!promptSelections.length) hint("No prompt selections recorded.");
  for (const entry of promptSelections) {
    const profile = profileLabel(worker(entry.worker));
    const time = `Decisions ${entry.latency_ms} ms`;
    lines.push(row(entry.created_at, profile + " · " + time));
  }

  lines.push("", accent(paragraph("Worker observations · UTC")));
  if (!workerObservations.length) hint("No worker turns observed.");
  for (const entry of workerObservations) {
    const comparison =
      entry.modelMatchesRole === false
        ? "! model mismatch"
        : entry.modelMatchesRole
          ? "model matches preset"
          : "model match unknown";
    lines.push(
      row(entry.created_at, "Preset " + profileLabel(worker(entry.role))),
      row("Observed " + entry.model, comparison),
    );
  }
  lines.push("");
  hint(
    "Observations are separate from prompt selections. Check /subagents in Codex for the exact turn, effort and outcome.",
  );
  if (watching) lines.push(bold(paragraph("Watching for changes · Ctrl+C to stop")));
  return lines.join("\n");
}

export async function runActivity(target: string, json: boolean, watch: boolean) {
  const read = activityReader(target);
  if (json || !process.stdout.isTTY || (watch && (!process.stdin.isTTY || !process.stderr.isTTY)))
    return read();
  // Append changes only. No raw mode, cursor control or open database between reads.
  let previous = "";
  do {
    const frame = formatActivity(read(), terminal(process.stdout), watch);
    if (frame !== previous) console.log(frame);
    previous = frame;
    if (watch) await Bun.sleep(2000);
  } while (watch);
}
