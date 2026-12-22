import { codingRequest, codingSpecs, grade } from "./coding";
import { references } from "./coding-keys";
import { numericRequest, score, trials, tuningData } from "./outcomes";
import { sessionCase, checkSessions } from "./session-cases";

export const workloads = ["labels", "csv", "pagination", "tuning"] as const;
export type Workload = (typeof workloads)[number];
export const variants = ["direct", "current", "grouped"] as const;
export type Variant = (typeof variants)[number];

// Reverse both the worker comparison and direct-first/last ordering for
// equal-length sessions. Each routed variant gets three live and three
// replayed selections.
export const plan = [
  ["labels", ["direct", "current", "grouped"]],
  ["csv", ["direct", "grouped", "current"]],
  ["pagination", ["grouped", "current", "direct"]],
  ["tuning", ["current", "grouped", "direct"]],
] as const;

const extra: [unknown, unknown][] = [
  [{ status: "done", count: 0 }, "Uploaded 0 files"],
  [{ status: "done", count: 1 }, "Uploaded 1 file"],
  [{ status: "done", count: 21 }, "Uploaded 21 files"],
  [{ status: "failed", count: 1 }, "Try again"],
  [{ status: "sending", count: 0 }, "Uploading"],
  [{ status: "unknown", count: 4 }, "Pending"],
];

export function casesFor(task: Workload) {
  if (task === "tuning")
    return [
      {
        task,
        text: numericRequest(task, true).text,
        checks: Object.keys(trials.tuning.expected).length,
      },
    ];
  if (task === "pagination")
    return ([1, 2] as const).map((step) => {
      const trial = sessionCase(task, step);
      return { ...trial, checks: trial.cases.length };
    });
  const first = {
    task,
    text: codingRequest(task).text,
    cases: codingSpecs[task].cases,
    checks: codingSpecs[task].cases.length,
  };
  if (task === "csv") return [first];
  return [
    first,
    {
      task,
      text: 'Also accept {status, count} while preserving all string inputs. For a done object show "Uploaded 1 file" or "Uploaded N files" for other nonnegative integer counts, including zero. For other statuses keep the existing label. Recheck the original files with the read-only shell and return the entire updated function body in the same JSON format.',
      cases: [...first.cases, ...extra],
      checks: first.checks + extra.length,
    },
  ];
}

// Recompute the numeric answer independently from the generated CSV.
function checkTuning() {
  const data = tuningData()
    .trim()
    .split("\n")
    .slice(1)
    .map((row) => row.split(",").map(Number));
  const ranked = Array.from({ length: 16 }, (_, i) => i + 1)
    .flatMap((id) => {
      const rows = data.filter((row) => row[0] === id);
      if (rows.length !== 3 || rows.some((row) => row.length !== 9)) throw Error();
      if (rows.some((row) => row[2]! > 220 || row[3] !== 0)) return [];
      const medians = rows.map((row) => row.slice(4).sort((a, b) => a - b)[2]!);
      return [{ id, minimum: Math.min(...medians), sum: medians.reduce((a, b) => a + b) }];
    })
    .sort((a, b) => b.minimum - a.minimum || b.sum - a.sum || a.id - b.id);
  const { id, minimum, sum } = ranked[0]!;
  if (
    !score("tuning", {
      survivors: ranked.length,
      winner: id,
      minimum,
      sum,
      runnerUp: ranked[1]!.id,
    }).passed
  )
    throw Error();
}

export function checkMixed(grader: string) {
  checkTuning();
  checkSessions(grader);
  const label =
    'switch(input){case "done":return "Uploaded";case "failed":return "Try again";case "sending":return "Uploading";default:return "Pending";}';
  const counted =
    'if(typeof input==="object"){if(input.status==="done")return "Uploaded "+input.count+(input.count===1?" file":" files");input=input.status;}' +
    label;
  return workloads.flatMap((task) =>
    casesFor(task).map((trial, i) => {
      if ("cases" in trial && (task === "csv" || task === "labels")) {
        const old = i ? label : codingSpecs[task].original;
        const body = task === "csv" ? references.csv : i ? counted : label;
        if (
          grade(grader, task, { body: old }, trial.cases).passed ||
          !grade(grader, task, { body }, trial.cases).passed
        )
          throw Error();
      }
      return { task, step: i + 1, checks: trial.checks };
    }),
  );
}
