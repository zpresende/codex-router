import { ask, terminal } from "./terminal";

// Keep the replay independent of project state, current profiles and pricing.
// Only the tests read the source records and compare them with these snapshots.
const mixed = {
  id: "mixed",
  title: "Mixed tasks",
  source: "docs/real-world-validation.md",
  description: "Follow one chat from a small edit to a cache bug and back to a small edit.",
  recordedOn: "2026-12-19",
  routerVersion: "0.1.0",
  paraphrased: true,
  turns: [
    {
      title: "Limit history",
      prompt: "Show only the most recent history entries, but keep the totals for all entries.",
      model: "Sol",
      effort: "Medium",
      hookMs: 592,
      turnSeconds: 54.52,
      result: "The list respected the limit and the totals still covered all 53 records.",
    },
    {
      title: "Raise the limit",
      prompt: "Raise that limit from 25 to 50.",
      model: "Sol",
      effort: "Medium",
      hookMs: 646,
      turnSeconds: 46.39,
      result: "Sol updated the same history setting without needing the user to name it again.",
    },
    {
      title: "Review the cache",
      prompt: "Could simultaneous saves cause the cache to lose a follow-up hint?",
      model: "Astra",
      effort: "Medium",
      hookMs: 422,
      turnSeconds: 31.33,
      result:
        "Astra spotted a tie in save times. Saving 65 chats in one millisecond dropped the newest hint.",
    },
    {
      title: "Fix the bug",
      prompt: "Fix it and add regression tests.",
      model: "Astra",
      effort: "High",
      hookMs: 765,
      turnSeconds: 66.92,
      result: "Astra used insertion order to break ties. Five tests passed with 77 assertions.",
    },
    {
      title: "Edit a message",
      prompt: "Change one error message and verify that nothing else changed.",
      model: "Sol",
      effort: "Medium",
      hookMs: 500,
      turnSeconds: 18.3,
      result:
        "The chat returned to Sol. A byte comparison confirmed only the requested text changed.",
    },
  ],
} as const;

const benchmark = {
  source: "docs/session-benchmark.jsonl",
  recordedOn: "2026-12-22",
  routerVersion: "1.2.0",
  development: true,
  paraphrased: true,
  direct: "Astra High",
  coordinator: "Sol Low",
  worker: "Sol High",
  creditNote: "Estimated Standard credits include coordination. API costs are separate.",
} as const;

const additionalScenarios = [
  {
    ...benchmark,
    id: "pagination",
    title: "Activity feed",
    description:
      "Compare two runs of the same chat. Routing used fewer estimated credits overall, but took longer on every turn.",
    turns: [
      {
        title: "Fix pagination",
        prompt:
          "Keep teams separate. Handle tied timestamps without losing items or leaving an empty last page.",
        checksPassedByBoth: 8,
        decisionMs: 2453,
        directMs: 26010,
        routedMs: 65416,
        directStandardCredits: 3.385,
        routedStandardCredits: 2.356,
      },
      {
        title: "Hide archived rows",
        prompt:
          "Hide archived items before paging unless the caller opts in. Keep cursors working.",
        checksPassedByBoth: 12,
        decisionMs: 290,
        directMs: 18245,
        routedMs: 57595,
        directStandardCredits: 1.385,
        routedStandardCredits: 1.217,
      },
      {
        title: "Cap page size",
        prompt:
          "Limit pages to three items. Keep the archive option and point the cursor to the correct next item.",
        checksPassedByBoth: 16,
        decisionMs: 1906,
        directMs: 18388,
        routedMs: 66046,
        directStandardCredits: 1.276,
        routedStandardCredits: 1.278,
      },
    ],
  },
  {
    ...benchmark,
    id: "deployments",
    title: "Rollout dashboard",
    description:
      "Watch the tradeoff change. Adding a status filter took longer and used more estimated credits with routing.",
    turns: [
      {
        title: "Order events",
        prompt:
          "Handle duplicate and delayed events. Use the latest version and sequence per service and respect deletions.",
        checksPassedByBoth: 8,
        decisionMs: 255,
        directMs: 19614,
        routedMs: 74646,
        directStandardCredits: 2.929,
        routedStandardCredits: 2.582,
      },
      {
        title: "Show deletions",
        prompt:
          "Support an options object as well as arrays. Let callers include deleted services.",
        checksPassedByBoth: 12,
        decisionMs: 268,
        directMs: 20145,
        routedMs: 47883,
        directStandardCredits: 1.4,
        routedStandardCredits: 1.016,
      },
      {
        title: "Filter by status",
        prompt:
          "Filter final results by status. Keep both input forms and require the opt-in for deleted services.",
        checksPassedByBoth: 17,
        decisionMs: 359,
        directMs: 23822,
        routedMs: 100499,
        directStandardCredits: 1.45,
        routedStandardCredits: 1.925,
      },
    ],
  },
  {
    id: "escalation",
    title: "Worker escalation",
    source: "docs/delegation.md",
    recordedOn: "2026-12-18",
    codexVersion: "0.179.0",
    description:
      "Independent tests with real workers, injected blockers and fixed Decisions responses.",
    cases: [
      {
        title: "Stronger worker",
        event: "Sol Low reports that the task is too complex.",
        result: "One retry. Astra Medium completed the task.",
      },
      {
        title: "Retry limit",
        event: "Both Sol Low and Astra Medium report that the task is too complex.",
        result: "The coordinator stopped after Astra Medium. There was no third worker.",
      },
      {
        title: "Stop decision",
        event: "Decisions returns stop on the retry request.",
        result: "The coordinator ran the retry command once. No second worker started.",
      },
      { title: "Permission", event: "The worker lacks permission.", result: "No retry." },
      { title: "Missing input", event: "The worker needs more information.", result: "No retry." },
      { title: "Refusal", event: "The worker refuses the request.", result: "No retry." },
    ],
  },
  {
    id: "recovery",
    title: "Routing recovery",
    source: "tests/router.test.ts",
    description: "An offline hook test with simulated API responses. No worker ran.",
    steps: [
      {
        title: "Access denied",
        status: 403,
        event: "Decisions denied access. The hook blocked the submission without retrying.",
        result:
          "Check your API project role and the key’s Decisions → Request permission for POST /v1/decisions before submitting again.",
      },
      {
        title: "New submission",
        status: 200,
        event: "The test submits the same task again. This time Decisions grants access.",
        result: "The hook selected Sol Low. Check worker execution separately in Codex.",
      },
    ],
  },
  {
    id: "uploads",
    title: "Upload labels",
    source: "docs/mixed-benchmark.jsonl",
    recordedOn: "2026-12-22",
    routerVersion: "1.4.0",
    development: true,
    paraphrased: true,
    description:
      "Two live Decisions calls in one read-only chat. Sol Low delegated both tasks. Both solutions passed the same checks as direct Astra High.",
    turns: [
      {
        title: "Rename a label",
        prompt: "Change the completion label to Uploaded. Keep all other labels.",
        model: "Sol",
        effort: "Medium",
        decisionMs: 1712,
        turnMs: 32299,
        checks: 6,
      },
      {
        title: "Handle file counts",
        prompt:
          "Support file counts and singular or plural labels. Keep the old string inputs working.",
        model: "Sol",
        effort: "High",
        decisionMs: 1734,
        turnMs: 42289,
        checks: 12,
      },
    ],
  },
] as const;

const scenarios = [mixed, ...additionalScenarios];
type Scenario = (typeof scenarios)[number];
function entries(scenario: Scenario) {
  if ("cases" in scenario) return scenario.cases;
  if ("steps" in scenario) return scenario.steps;
  return scenario.turns;
}

function numbered(items: readonly { title: string }[]): [string[], string][] {
  return items.map(({ title }, index) => [[String(index + 1)], title]);
}

export async function runDemo(json: boolean) {
  if (json || !process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY) {
    // Preserve the original five-turn recording at the top level.
    console.log(JSON.stringify({ offline: true, ...mixed, additionalScenarios }, null, 2));
    return;
  }

  const { header, accent, bold, muted, paragraph } = terminal(process.stdout);
  console.log(
    [
      header("Offline demo"),
      paragraph(
        "Follow a chat in 1, compare time and credits in 2–3, explore retries and blocks in 4–5, or see effort change in 6.",
      ),
      muted(paragraph("No API calls, workers or file changes.")),
    ].join("\n"),
  );

  async function replay(scenario: Scenario) {
    const items = entries(scenario);
    const unit = "cases" in scenario ? "Case" : "steps" in scenario ? "Step" : "Turn";
    console.log("\n" + bold(paragraph(scenario.title)));
    console.log(paragraph(scenario.description));
    if ("routerVersion" in scenario) {
      const version = scenario.routerVersion + ("development" in scenario ? " dev" : "");
      console.log(muted(paragraph(`Codex Router ${version} · Prompts paraphrased`)));
    }
    if ("worker" in scenario) {
      console.log(
        paragraph(
          `Direct · ${scenario.direct}\nRouted · ${scenario.coordinator} → ${scenario.worker}`,
        ),
      );
      console.log(muted(paragraph(scenario.creditNote)));
    }

    function show(item: (typeof items)[number], index: number) {
      console.log("\n" + bold(paragraph(`${unit} ${index + 1}/${items.length}  ${item.title}`)));
      if ("event" in item) {
        if ("status" in item) console.log(accent(paragraph(`HTTP ${item.status}`)));
        console.log(paragraph(item.event));
        console.log(accent(paragraph(item.result)));
        return;
      }
      console.log(paragraph(`“${item.prompt}”`));
      if ("turnMs" in item) {
        console.log(
          accent(
            paragraph(
              `Sol Low → ${item.model} ${item.effort} · ${item.checks}/${item.checks} checks passed`,
            ),
          ),
        );
        console.log(
          muted(
            paragraph(
              `Decisions ${item.decisionMs} ms · Full turn ${(item.turnMs / 1000).toFixed(2)} s`,
            ),
          ),
        );
        return;
      }
      if ("decisionMs" in item) {
        const measurement = (label: string, ms: number, credits: number) =>
          paragraph(`${label}  ${(ms / 1000).toFixed(2)} s · ${credits.toFixed(3)} credits`);
        console.log(measurement("Direct", item.directMs, item.directStandardCredits));
        console.log(accent(measurement("Routed", item.routedMs, item.routedStandardCredits)));
        console.log(paragraph(`Both passed all ${item.checksPassedByBoth} checks.`));
        console.log(muted(paragraph(`Decisions API · ${item.decisionMs} ms of routed time`)));
        return;
      }
      console.log(
        "  " + accent("→") + "  Worker  " + bold(item.model) + " · " + accent(item.effort),
      );
      console.log(paragraph(item.result));
      console.log(
        muted(
          paragraph(`Routing hook ${item.hookMs} ms · Full turn ${item.turnSeconds.toFixed(2)} s`),
        ),
      );
    }

    const choices = numbered(items);
    choices.push([["a"], "Replay all"], [["b"], "Back to scenarios"], [["q"], "Exit demo"]);
    let initial = 0;
    while (true) {
      const action = await ask(
        "Press Return to confirm.",
        `Choose a ${unit.toLowerCase()}`,
        choices,
        initial,
      );
      if (action === "q" || action === "b") return action;
      if (action === "a") {
        items.forEach(show);
        return action;
      }
      const index = Number(action) - 1;
      show(items[index]!, index);
      initial = index + 1 === items.length ? choices.length - 1 : index + 1;
    }
  }

  const menu = numbered(scenarios);
  menu.push([["q"], "Exit demo"]);
  let initial = 0;
  while (true) {
    const choice = await ask(
      "Use ↑/↓ or type a number. Press Return to confirm.",
      "Choose a scenario",
      menu,
      initial,
    );
    if (choice === "q") break;
    const index = Number(choice) - 1;
    const action = await replay(scenarios[index]!);
    if (action === "q") break;
    initial = action === "a" ? menu.length - 1 : index;
  }
  console.log(
    "\n" + paragraph("To try live routing, run codex-router setup in a Git project.") + "\n",
  );
}
