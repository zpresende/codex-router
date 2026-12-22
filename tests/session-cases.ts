import { codingRequest, codingSpecs, grade } from "./coding";
import { references } from "./coding-keys";

export const tasks = ["pagination", "deployments"] as const;
export type Task = (typeof tasks)[number];
export const steps = [1, 2, 3] as const;
export type Step = (typeof steps)[number];
export const schedule = [
  ["pagination", "direct"],
  ["pagination", "routed"],
  ["deployments", "routed"],
  ["deployments", "direct"],
] as const;

// Follow-ups deliberately refer to the earlier solution. The checkout stays
// read-only, so the coordinator has to carry changes to a fresh worker.
const followUps = {
  pagination: [
    "Now hide archived rows (archived === true) before paginating, unless input.includeArchived is true. Preserve cursor behavior and the previous fixes.",
    "Also cap that page size at 3 even when the caller asks for more. Keep the opt-in and make sure the continuation still points to the right row.",
  ],
  deployments: [
    "Also accept {events, includeDeleted} while keeping the original array input. Only when includeDeleted is true, show winning tombstones as [service, 'deleted']. Keep all the ordering and replay fixes.",
    "Add an optional statuses array to that new input. Filter the final winners by it, with an empty list matching nothing. The deleted opt-in must still apply. Keep both input forms working.",
  ],
};
const rows = [6, 5, 4, 3, 2, 1].map((id) => ({
  id,
  time: 7,
  team: "a",
  archived: id === 5 || id === 2,
}));
const page = { rows, team: "a", limit: 2 };
const events = [
  { service: "api", version: 2, seq: 1, status: "deleted" },
  { service: "api", version: 1, seq: 9, status: "success" },
  { service: "web", version: 3, seq: 2, status: "running" },
  { service: "web", version: 3, seq: 3, status: "failed" },
];
const extra: Record<Task, [unknown, unknown][][]> = {
  pagination: [
    [
      [page, { ids: [6, 4], next: [7, 4] }],
      [
        { ...page, includeArchived: true },
        { ids: [6, 5], next: [7, 5] },
      ],
      [
        { ...page, after: [7, 5], includeArchived: false },
        { ids: [4, 3], next: [7, 3] },
      ],
      [
        { ...page, after: [7, 4] },
        { ids: [3, 1], next: null },
      ],
    ],
    [
      [
        { ...page, limit: 10 },
        { ids: [6, 4, 3], next: [7, 3] },
      ],
      [
        { ...page, limit: 4, includeArchived: true },
        { ids: [6, 5, 4], next: [7, 4] },
      ],
      [
        { ...page, limit: 9, includeArchived: true, after: [7, 4] },
        { ids: [3, 2, 1], next: null },
      ],
      [
        { ...page, limit: 9, after: [7, 3] },
        { ids: [1], next: null },
      ],
    ],
  ],
  deployments: [
    [
      [{ events }, [["web", "failed"]]],
      [
        { events, includeDeleted: true },
        [
          ["api", "deleted"],
          ["web", "failed"],
        ],
      ],
      [{ events, includeDeleted: false }, [["web", "failed"]]],
      [{ events: [], includeDeleted: true }, []],
    ],
    [
      [{ events, statuses: ["success", "running"] }, []],
      [{ events, statuses: ["deleted"] }, []],
      [{ events, statuses: [], includeDeleted: true }, []],
      [{ events, statuses: ["deleted"], includeDeleted: true }, [["api", "deleted"]]],
      [{ events, statuses: ["failed"] }, [["web", "failed"]]],
    ],
  ],
};

export function sessionCase(task: Task, step: Step) {
  const next = followUps[task][step - 2];
  return {
    task,
    text: next
      ? next +
        " Build on your last answer. Recheck the original files with the read-only shell. Return the complete updated transform(input) body in the same JSON format, without a wrapper."
      : codingRequest(task).text,
    cases: [...codingSpecs[task].cases, ...extra[task].slice(0, step - 1).flat()],
  };
}

function reference(task: Task, step: Step) {
  if (step === 1) return references[task];
  if (task === "pagination")
    return `
    input={...input, rows:input.rows.filter(r=>input.includeArchived===true||r.archived!==true),
      limit:${step === 3 ? "Math.min(input.limit,3)" : "input.limit"}};
    ${references.pagination}`;
  return `
    const {events,includeDeleted,statuses}=Array.isArray(input)?{events:input}:input;
    input=events;
    ${references.deployments.replace('winner.status==="deleted"', `(winner.status==="deleted"&&includeDeleted!==true)${step === 3 ? "||(statuses&&!statuses.includes(winner.status))" : ""}`)}`;
}

export function checkSessions(grader: string) {
  return tasks.flatMap((task) =>
    steps.map((step) => {
      const { cases } = sessionCase(task, step);
      const previous =
        step === 1 ? codingSpecs[task].original : reference(task, step === 3 ? 2 : 1);
      const before = grade(grader, task, { body: previous }, cases);
      const after = grade(grader, task, { body: reference(task, step) }, cases);
      if (before.passed || !after.passed) throw Error("Invalid session fixture");
      return {
        task,
        step,
        checks: cases.length,
        priorPassed: before.correct,
        referencePassed: after.correct,
      };
    }),
  );
}
