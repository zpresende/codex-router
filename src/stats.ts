import { models, profileLabel, worker } from "./decision";
import type { compareUsage, stats } from "./history";
import type { terminal } from "./terminal";

export type StatsReport = ReturnType<typeof stats>;
type Style = ReturnType<typeof terminal>;
export type StatsView = "overview" | "profiles" | "recent" | "workers";

const count = (n: number) => n.toLocaleString("en-US");
const time = (ms: number) => count(ms) + " ms";
const sources = { hook: "Prompt", route: "Manual", retry: "Retry", unknown: "Unknown" };

// Measure the plain cells first. If even the minimum spacing won't fit,
// switch to labeled rows instead of cutting off values or wrapping columns.
function table(
  ui: Style,
  headings: string[],
  rows: string[][],
  numericFrom: number,
  compact: () => string[],
) {
  const widths = headings.map((title, i) =>
    Math.max(title.length, ...rows.map((row) => row[i]?.length ?? 0)),
  );
  const space = ui.width - 2 - widths.reduce((a, b) => a + b, 0);
  const gap = Math.min(5, Math.floor(space / (headings.length - 1)));
  if (gap < 2) return compact();
  const line = (cells: string[]) =>
    "  " +
    cells
      .map((value, i) => (i < numericFrom ? value.padEnd(widths[i]!) : value.padStart(widths[i]!)))
      .join(" ".repeat(gap))
      .trimEnd();
  return [ui.muted(line(headings)), ...rows.map(line)];
}

function share(n: number, total: number) {
  const pct = (100 * n) / total;
  if (n && pct < 0.05) return "<0.1%";
  if (n < total && pct >= 99.95) return ">99.9%";
  return pct.toFixed(1) + "%";
}

function decisions(t: StatsReport["totals"], ui: Style) {
  const { width, muted, paragraph } = ui;
  const labels = [
    "Avg latency",
    "Input tokens",
    "Token coverage",
    t.reported && t.reported < t.requests ? "Partial estimate" : "Est. input cost",
  ];
  const values = [
    t.mean_ms === null ? "Unavailable" : time(t.mean_ms),
    t.known_input_tokens === null ? "Unreported" : count(t.known_input_tokens),
    `${count(t.reported)} of ${count(t.requests)}`,
    t.estimated_standard_usd === null ? "Unavailable" : "$" + t.estimated_standard_usd.toFixed(7),
  ];
  const rows = table(ui, labels, [values], 0, () =>
    labels.map((label, i) => {
      const value = values[i]!;
      return label.length + value.length + 4 <= width
        ? "  " + muted(label.padEnd(Math.min(width - value.length - 2, 18))) + value
        : paragraph(label + " " + value);
    }),
  );
  const note = t.reported
    ? "Decisions latency only. Estimate uses the uncached rate for reported tokens."
    : "Decisions latency only. No tokens reported, so input cost is unknown.";

  return [...rows, muted(paragraph(note))];
}

function modelBars(report: StatsReport, ui: Style) {
  const { totals: t } = report;
  const { width, muted, accent, paragraph } = ui;
  const digits = count(t.requests).length;
  // Leave room for the label, two column gaps and the percentage.
  const scale = Math.min(32, width - 2 - 7 - 4 - digits - 7);
  return models.map((model) => {
    const n = report.routes.reduce(
      (sum, row) => (worker(row.worker).model === model ? sum + row.requests : sum),
      0,
    );
    const name = model === models[0] ? "Sol" : "Astra";
    if (scale < 5) return paragraph(`${name}  ${count(n)}  ·  ${share(n, t.requests)}`);
    const filled =
      n === 0
        ? 0
        : n === t.requests
          ? scale
          : Math.min(scale - 1, Math.max(1, Math.round((n / t.requests) * scale)));
    const bar = accent("█".repeat(filled)) + muted("░".repeat(scale - filled));
    return (
      "  " +
      name.padEnd(7) +
      bar +
      "  " +
      count(n).padStart(digits) +
      "  " +
      share(n, t.requests).padStart(7)
    );
  });
}

export function formatStats(report: StatsReport, ui: Style, view?: StatsView) {
  const { totals: t, days, history, execution, workerTurns, recentWorkerTurns } = report;
  const { header, muted, bold, paragraph } = ui;
  const period =
    days === null ? "All time" : days === 1 ? "Last 24 hours" : `Last ${count(days)} days`;
  const recording = history === "uninstalled" ? "Routing uninstalled" : "History " + history;
  const tracking =
    history === "unknown"
      ? "unknown"
      : !execution
        ? "off"
        : history === "on" && !report.paused
          ? "configured"
          : "paused";
  const lines = [
    header("Stats").trimEnd(),
    paragraph([period, recording, "Worker tracking " + tracking].join(" · ")),
  ];
  const section = (name: string) => lines.push("", bold(paragraph(name)));
  const hint = (text: string) => lines.push(muted(paragraph(text)));
  if (report.paused) hint("Routing paused. Run codex-router resume to restore routing.");
  else if (history === "off") hint("Run codex-router history on to record future selections.");
  if (history === "uninstalled") hint("Run codex-router setup to enable routing.");
  if (history === "unknown") hint("Recording settings could not be read. Run codex-router doctor.");

  if (!t.requests && view !== "workers") {
    section(days ? "No selections in this period." : "No selections recorded yet.");
    if (days) hint(view ? "Choose a longer time range." : "Run codex-router stats for all time.");
    else if (history === "on" && !report.paused)
      hint("After a routed prompt, check here again. Use codex-router verify to check the hook.");
  }
  if (t.requests && (!view || view === "overview")) {
    const total = count(t.requests) + (t.requests === 1 ? " selection" : " selections");
    section(total);
    lines.push(
      paragraph(
        [
          "Prompts " + count(t.submissions),
          "Manual " + count(t.manual),
          "Retries " + count(t.retries),
          ...(t.unknown ? ["Unknown " + count(t.unknown)] : []),
        ].join(" · "),
      ),
      "",
    );
    lines.push(...decisions(t, ui));
    section("Selections by model");
    lines.push(...modelBars(report, ui));
  }

  if (t.requests && (!view || view === "profiles")) {
    section("Selected profiles");
    if (view) hint("Share of all selections · Average Decisions latency");
    const rows = report.routes.map((row) => [
      profileLabel(worker(row.worker)),
      count(row.requests),
      share(row.requests, t.requests),
      time(row.mean_ms),
      count(row.retries),
    ]);
    lines.push(
      ...table(ui, ["Profile", "Count", "Share", "Avg latency", "Retries"], rows, 1, () =>
        rows.map(([name, n, pct, avg, retries]) =>
          paragraph(`${name} · ${n} (${pct})\nAvg ${avg} · Retries ${retries}`),
        ),
      ),
    );
  }
  if (t.requests && (!view || view === "recent")) {
    section("Recent selections · UTC");
    const rows = report.recent.map((row) => [
      row.created_at,
      profileLabel(worker(row.worker)),
      sources[row.source],
      time(row.latency_ms),
      row.input_tokens === null ? "—" : count(row.input_tokens),
    ]);
    lines.push(
      ...table(ui, ["Time", "Profile", "Source", "Latency", "Tokens"], rows, 3, () =>
        rows.map(([stamp, name, source, latency, tokens]) =>
          paragraph(`${stamp} · ${source}\n${name} · ${latency} · Tokens ${tokens}`),
        ),
      ),
    );
    if (report.recent.some((row) => row.input_tokens === null)) hint("—  Token count unreported");
  }

  if (view === "workers" || (!view && (execution || workerTurns))) {
    section("Worker activity");
    if (workerTurns) {
      lines.push(
        paragraph(
          count(workerTurns) +
            (workerTurns === 1 ? " observed turn" : " observed turns") +
            " · Latest in UTC",
        ),
      );
      const rows = recentWorkerTurns.map((turn) => [
        turn.created_at,
        profileLabel(worker(turn.role)),
        turn.model,
        turn.modelMatchesRole === false
          ? "! model mismatch"
          : turn.modelMatchesRole === null
            ? "unknown"
            : "match",
      ]);
      lines.push(
        ...table(ui, ["Time", "Role preset", "Observed model", "Comparison"], rows, 4, () =>
          rows.map(([stamp, role, model, match]) =>
            paragraph(`${stamp} · ${role}\n${model} · ${match}`),
          ),
        ),
      );
      hint(
        "These turns are separate from selections. The hook cannot verify effort or task success.",
      );
    } else if (execution && history === "on" && !report.paused)
      hint("No worker turns observed in this period. Check approval in /hooks.");
    else hint("No worker turns observed in this period.");
  }
  if (view === "overview" && (execution || workerTurns)) {
    hint("Worker turns observed separately · " + count(workerTurns));
  }
  if (
    (view === "workers" || (!view && (t.requests || workerTurns))) &&
    !report.paused &&
    !execution &&
    history === "on"
  )
    hint("Run codex-router execution on to record worker activity.");
  if (!view && (t.requests || workerTurns)) {
    lines.push("");
    hint("Check execution in Codex. Subscription savings are not measured.");
    hint("Explore time ranges and details with codex-router stats --interactive.");
  }
  if (view) return lines.filter(Boolean).join("\n").replace(/^\n/, "");
  return lines.join("\n") + "\n";
}

export function formatComparison(report: ReturnType<typeof compareUsage>, ui: Style) {
  const { current, previous, days } = report;
  const { header, muted, paragraph, bold } = ui;
  const lines = [
    header("Usage").trimEnd(),
    paragraph(`Last ${days === 1 ? "24 hours" : count(days) + " days"} and the preceding period`),
    muted(
      paragraph(`Current from ${current.since_utc} UTC\nPrevious from ${previous.since_utc} UTC`),
    ),
  ];
  if (report.history === "unknown")
    lines.push(muted(paragraph("Recording settings could not be read. Run codex-router doctor.")));
  if (report.history === "uninstalled")
    lines.push(muted(paragraph("Routing uninstalled. Showing retained records.")));
  if (report.paused)
    lines.push(
      muted(
        paragraph(
          "Routing paused. Showing retained records. Run codex-router resume to restore routing.",
        ),
      ),
    );
  else if (report.history === "off")
    lines.push(
      muted(paragraph("History is off. Run codex-router history on to record future selections.")),
    );
  if (
    !current.totals.requests &&
    !previous.totals.requests &&
    !current.workerTurns &&
    !previous.workerTurns
  ) {
    lines.push("", paragraph("No selections or worker observations recorded in either period."));
    return lines.join("\n") + "\n";
  }
  const metric = (label: string, value: (period: typeof current) => string) => [
    label,
    value(current),
    value(previous),
  ];
  const rows = [
    metric("Prompt selections", (p) => count(p.totals.submissions)),
    metric("  Sol prompts", (p) => count(p.promptSelections.sol)),
    metric("  Astra prompts", (p) => count(p.promptSelections.astra)),
    metric("Manual checks", (p) => count(p.totals.manual)),
    metric("Retries", (p) => count(p.totals.retries)),
    ...(current.totals.unknown || previous.totals.unknown
      ? [metric("Unknown source", (p) => count(p.totals.unknown))]
      : []),
    metric("Avg Decisions time", (p) => (p.totals.mean_ms === null ? "—" : time(p.totals.mean_ms))),
    metric("Token coverage", (p) =>
      p.totals.requests ? `${count(p.totals.reported)} of ${count(p.totals.requests)}` : "—",
    ),
    metric("Input tokens", (p) =>
      p.totals.known_input_tokens === null ? "—" : count(p.totals.known_input_tokens),
    ),
    metric("Est. input cost", (p) => {
      const t = p.totals;
      if (t.estimated_standard_usd === null) return "—";
      return "$" + t.estimated_standard_usd.toFixed(7) + (t.reported < t.requests ? "*" : "");
    }),
  ];
  lines.push(
    "",
    table(ui, ["Recorded usage", "Current", "Previous"], rows, 1, () =>
      rows.map(([name, a, b]) => paragraph(`${name}\nCurrent ${a} · Previous ${b}`)),
    ).join("\n"),
  );
  if ([current, previous].some(({ totals: t }) => t.reported && t.reported < t.requests))
    lines.push(muted(paragraph("* Partial estimate. Some requests lack token counts.")));
  lines.push(
    muted(
      paragraph(
        "Decisions estimates use reported input at the uncached rate across all selections. — means unavailable.",
      ),
    ),
  );
  if (report.execution || current.workerTurns || previous.workerTurns) {
    lines.push(
      "",
      bold(paragraph("Worker activity")),
      paragraph(
        `Observed turns · Current ${count(current.workerTurns)} · Previous ${count(previous.workerTurns)}`,
      ),
      muted(
        paragraph("Worker turns are separate from prompt selections. Activity may be missing."),
      ),
    );
  }
  lines.push(
    "",
    paragraph(
      "Recording gaps and different tasks can change these totals. History lacks coordinator and worker token counts, so subscription savings are unknown.",
    ),
  );
  return lines.join("\n") + "\n";
}
