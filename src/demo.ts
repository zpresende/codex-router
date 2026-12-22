import { ask, terminal } from "./terminal";

// Historical observations from docs/real-world-validation.md. Keep this replay
// independent of current worker definitions, routing policy and project state.
const replay = {
  offline: true,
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

export async function runDemo(json: boolean) {
  if (json || !process.stdin.isTTY || !process.stdout.isTTY || !process.stderr.isTTY) {
    console.log(JSON.stringify(replay, null, 2));
    return;
  }

  const { header, accent, bold, muted, paragraph } = terminal(process.stdout);
  const { turns } = replay;
  console.log(
    [
      header("Offline demo"),
      paragraph("One Codex chat, five turns. See which model and reasoning effort each task used."),
      muted(paragraph(`Recorded with Codex Router ${replay.routerVersion} · Prompts paraphrased`)),
      paragraph("This replay makes no API calls, runs no workers and changes no files."),
    ].join("\n"),
  );

  function show(index: number) {
    const turn = turns[index];
    if (!turn) return;
    console.log(
      [
        "",
        "  " + muted(`Turn ${index + 1}/${turns.length}`) + "  " + bold(turn.title),
        paragraph(`“${turn.prompt}”`),
        "  " + accent("→") + "  Worker  " + bold(turn.model) + " · " + accent(turn.effort),
        paragraph(turn.result),
        muted(
          paragraph(`Routing hook ${turn.hookMs} ms · Full turn ${turn.turnSeconds.toFixed(2)} s`),
        ),
      ].join("\n"),
    );
  }

  const choices: [string[], string][] = turns.map((turn, index) => [
    [String(index + 1)],
    turn.title,
  ]);
  choices.push([["a"], "Replay all"], [["q"], "Exit demo"]);
  let initial = 0;
  while (true) {
    const action = await ask(
      "Use ↑/↓ or type a shortcut. Press Return to confirm.",
      "Choose a turn",
      choices,
      initial,
    );
    if (action === "q") break;
    if (action === "a") {
      turns.forEach((_, index) => show(index));
      break;
    }
    const index = Number(action) - 1;
    show(index);
    initial = index + 1 === turns.length ? choices.length - 1 : index + 1;
  }
  console.log(
    "\n" + paragraph("To try live routing, run codex-router setup in a Git project.") + "\n",
  );
}
