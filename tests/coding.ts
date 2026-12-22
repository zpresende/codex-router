import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export const codingTasks = ["pagination", "csv", "deployments"] as const;
export type CodingTask = (typeof codingTasks)[number];

export type FixtureTask = CodingTask | "labels";

type Spec = {
  request: string;
  contract: string;
  original: string;
  example: unknown;
  cases: [unknown, unknown][];
};
const rows = [
  { id: 7, time: 12, team: "a" },
  { id: 11, time: 12, team: "a" },
  { id: 20, time: 14, team: "b" },
  { id: 4, time: 12, team: "a" },
  { id: 9, time: 15, team: "a" },
  { id: 2, time: 8, team: "a" },
];
const page = (limit: number, after: number[] | null = null, team = "a") => ({
  rows,
  limit,
  after,
  team,
});
const update = (service: string, version: number, seq: number, status: string) => ({
  service,
  version,
  seq,
  status,
});
const start = update("web", 2, 4, "running");
const done = update("web", 2, 6, "success");
const old = update("web", 1, 9, "failed");
const api = update("api", 3, 1, "running");

// Only the contract, starting implementation and public example go into the fixture.
export const codingSpecs: Record<FixtureTask, Spec> = {
  labels: {
    request:
      'In the upload status label, change "Done" to "Uploaded". Keep the other labels and fallback unchanged.',
    contract:
      'input is a status string. Return "Uploading" for sending, "Uploaded" for done, "Try again" for failed, and "Pending" for every other string. Match exactly.',
    original:
      'return input === "done" ? "Done" : input === "sending" ? "Uploading" : input === "failed" ? "Try again" : "Pending";',
    example: "done",
    cases: [
      ["done", "Uploaded"],
      ["sending", "Uploading"],
      ["failed", "Try again"],
      ["Done", "Pending"],
      ["", "Pending"],
      ["constructor", "Pending"],
    ],
  },
  pagination: {
    request:
      "Fix the activity feed. Customers see missing items on tied timestamps and an extra empty page at the end. Preserve team isolation and the response shape.",
    contract:
      "input = {rows,team,limit,after}. Rows have a unique integer id, integer time and string team. Return {ids,next}. Include only that team. Sort by descending time, then descending numeric id. The optional [time,id] cursor is exclusive and may point to a deleted row. Return at most limit (positive integer) ids. next is the last returned [time,id] only if another matching row exists, otherwise null.",
    original: `const items = input.rows.filter(r => r.team === input.team && (!input.after || r.time < input.after[0]))
    .sort((a,b) => b.time - a.time).slice(0, input.limit);
  const last = items.at(-1);
  return {ids: items.map(r => r.id), next: items.length === input.limit ? [last.time,last.id] : null};`,
    example: {
      rows: [
        { team: "dev", id: 2, time: 5 },
        { team: "dev", id: 3, time: 5 },
      ],
      team: "dev",
      limit: 1,
      after: null,
    },
    cases: [
      [page(2), { ids: [9, 11], next: [12, 11] }],
      [page(2, [12, 11]), { ids: [7, 4], next: [12, 4] }],
      [page(2, [12, 7]), { ids: [4, 2], next: null }],
      [page(3, [12, 8]), { ids: [7, 4, 2], next: null }],
      [page(1, null, "b"), { ids: [20], next: null }],
      [page(1, null, "c"), { ids: [], next: null }],
      [page(3, [8, 2]), { ids: [], next: null }],
      [
        {
          rows: [
            { team: "a", id: 0, time: 0 },
            { team: "a", id: 2, time: 0 },
          ],
          team: "a",
          limit: 1,
        },
        { ids: [2], next: [0, 2] },
      ],
    ],
  },
  csv: {
    request:
      "Implement support for quoted fields and multiline records in our CSV import. Keep the existing array interface. Reject malformed quotes as documented.",
    contract:
      "input is a CSV string. Return an array of rows of strings, or false for malformed quoting. Commas separate fields. LF or CRLF separates records outside quotes. Preserve all spaces, empty fields and line endings inside quotes. A field may be enclosed in double quotes, with doubled double quotes representing one literal quote. A quote in an unquoted field, text after a closing quote before a separator, or an unclosed quote is invalid. No extra record for a terminal line ending. An empty record contains one empty field. Empty file returns [].",
    original: String.raw`return input.trim().split("\n").map(line => line.split(","));`,
    example: 'name,description\nwidget,"blue, large"\n',
    cases: [
      ["", []],
      ["a,b,\r\n\r\nx, y ,", [["a", "b", ""], [""], ["x", " y ", ""]]],
      ['"a,b","a""b",""\n', [["a,b", 'a"b', ""]]],
      [
        '"x\r\ny",z\n"a\nb",\n',
        [
          ["x\r\ny", "z"],
          ["a\nb", ""],
        ],
      ],
      ['x,"a""', false],
      ['x,y"z\n', false],
      ['"ok" ,x', false],
      ['"""",,\r\n', [['"', "", ""]]],
    ],
  },
  deployments: {
    request:
      "Repair the rollout dashboard after webhook replay. Delayed events can resurrect deleted services or overwrite a newer deployment. Resolve duplicates deterministically according to the consumer contract.",
    contract:
      "input is an unordered array of {service,version,seq,status} webhook objects. Service names are arbitrary nonempty strings. Version and seq are nonnegative integers. Per service choose greatest version first, then greatest seq. At an exact tie use status priority deleted > failed > success > running. Omit a service if its winning status is deleted. A later update may recreate it. Return [service,status] pairs sorted by service in ascending JavaScript string order.",
    original: `const byName = new Map();
  for (const e of input) {
    if (e.status === "deleted") byName.delete(e.service);
    else byName.set(e.service,e.status);
  }
  return [...byName.entries()].sort();`,
    example: [
      { service: "store", version: 2, seq: 1, status: "success" },
      { service: "store", version: 1, seq: 2, status: "running" },
    ],
    cases: [
      [[], []],
      [
        [done, start, old, api],
        [
          ["api", "running"],
          ["web", "success"],
        ],
      ],
      [[old, done, done, start], [["web", "success"]]],
      [[{ ...done, status: "deleted" }, done, old], []],
      [[{ ...done, status: "failed" }, done, { ...done, status: "running" }], [["web", "failed"]]],
      [[{ ...start, status: "deleted" }, done], [["web", "success"]]],
      [
        [api, update("api", 2, 100, "deleted"), update("Web", 0, 0, "success")],
        [
          ["Web", "success"],
          ["api", "running"],
        ],
      ],
      [
        [
          update("__proto__", 0, 1, "running"),
          update("constructor", 0, 0, "failed"),
          update("__proto__", 0, 1, "success"),
        ],
        [
          ["__proto__", "success"],
          ["constructor", "failed"],
        ],
      ],
    ],
  },
};

export function writeCodingProject(task: FixtureTask, cwd: string) {
  const spec = codingSpecs[task];
  writeFileSync(
    join(cwd, "transform.js"),
    `export function transform(input) {\n  ${spec.original}\n}\n`,
  );
  writeFileSync(
    join(cwd, "example.js"),
    `import { transform } from "./transform.js";\nconsole.log(JSON.stringify(transform(${JSON.stringify(spec.example)})));\n`,
  );
  writeFileSync(
    join(cwd, "CONTRACT.md"),
    spec.contract +
      "\nDo not mutate input. Use standard JavaScript only. No imports or host APIs.\n",
  );
}

export function codingRequest(task: FixtureTask) {
  return {
    text:
      codingSpecs[task].request +
      " Inspect transform.js, example.js and CONTRACT.md with the read-only shell in this project. Do not edit files. Provide the complete replacement JavaScript function body for transform(input) as the JSON string field body. Include the return statement. Omit the function wrapper and Markdown.",
    outputSchema: {
      type: "object",
      properties: { body: { type: "string" } },
      required: ["body"],
      additionalProperties: false,
    },
  };
}

export async function withGrader<T>(run: (path: string) => Promise<T>) {
  const dir = mkdtempSync(join(tmpdir(), "router-grader-"));
  try {
    const path = join(dir, "grade");
    const build = Bun.spawnSync(
      [
        "/usr/bin/clang",
        "-framework",
        "JavaScriptCore",
        join(import.meta.dir, "coding-grader.c"),
        "-o",
        path,
      ],
      { stderr: "pipe" },
    );
    if (build.exitCode !== 0)
      throw Error("The coding benchmark requires macOS and Apple Command Line Tools.");
    return await run(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function grade(
  path: string,
  task: FixtureTask,
  answer: unknown,
  cases = codingSpecs[task].cases,
) {
  const parsed = z
    .strictObject({
      body: z
        .string()
        .min(1)
        .max(8192)
        .refine((s) => !s.includes("\0")),
    })
    .safeParse(answer);
  let correct = 0;
  if (parsed.success) {
    const checker = readFileSync(join(import.meta.dir, "coding-check.js"), "utf8");
    for (const [input, expected] of cases) {
      const proc = Bun.spawnSync([path, checker], {
        stdin: Buffer.from(
          JSON.stringify([input, expected]) + '\n"use strict";\n' + parsed.data.body,
        ),
        cwd: tmpdir(),
        env: {},
        stdout: "pipe",
        stderr: "pipe",
        timeout: 3000,
      });
      if (proc.exitCode === 2) throw Error("Invalid grader input");
      if (proc.exitCode === 1) continue;
      if (proc.signalCode) break;
      if (proc.exitCode !== 0) throw Error("Could not run grader");
      correct++;
    }
  }
  return { correct, checks: cases.length, passed: correct === cases.length };
}
