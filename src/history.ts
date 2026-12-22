import {
  configuration,
  installationInfo,
  metadataDirectory,
  observesExecution,
  type ProjectPaths,
} from "./project";
import { Database } from "bun:sqlite";
import { existsSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  estimatedStandardUsd,
  models,
  RouterError,
  worker,
  workers,
  type Decision,
} from "./decision";

export function location(
  project: ProjectPaths,
  file: "codex-router.sqlite" | "codex-router-followups.sqlite" = "codex-router.sqlite",
) {
  const path = join(metadataDirectory(project), file);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new RouterError("Expected a regular file for router metadata.");
  return path;
}

type Source = "hook" | "route" | "retry";

function hasSource(db: Database) {
  return !!db.query("SELECT 1 FROM pragma_table_info('routes') WHERE name = 'source'").get();
}

function write(project: ProjectPaths, save: (db: Database) => void) {
  const db = new Database(location(project), { create: true });
  try {
    db.transaction(() => {
      db.run(`CREATE TABLE IF NOT EXISTS routes(
        id INTEGER PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        worker TEXT NOT NULL, latency_ms INTEGER NOT NULL, input_tokens INTEGER,
        retry INTEGER NOT NULL, source TEXT)`);
      save(db);
    }).immediate();
  } finally {
    db.close();
  }
}

export function record(project: ProjectPaths, decision: Decision, source: Source) {
  write(project, (db) => {
    // Old non-retry rows could be either hook submissions or manual tests.
    if (!hasSource(db)) db.run("ALTER TABLE routes ADD COLUMN source TEXT");
    db.run("INSERT INTO routes(worker,latency_ms,input_tokens,retry,source) VALUES(?,?,?,?,?)", [
      decision.name,
      decision.latencyMs,
      decision.inputTokens,
      Number(source === "retry"),
      source,
    ]);
  });
}

export function recordExecution(
  project: ProjectPaths,
  turn: string,
  role: string,
  model: (typeof models)[number] | "other",
) {
  write(project, (db) => {
    // Multiple requests and duplicate deliveries within a child turn count once.
    db.run(`CREATE TABLE IF NOT EXISTS worker_turns(
      turn_key TEXT PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      role TEXT NOT NULL, model TEXT NOT NULL)`);
    db.run(
      `INSERT INTO worker_turns(turn_key,role,model) VALUES(?,?,?)
      ON CONFLICT(turn_key) DO UPDATE SET model='mixed'
      WHERE role=excluded.role AND model<>excluded.model`,
      [turn, role, model],
    );
  });
}

function historyState(project: ProjectPaths): {
  history: "on" | "off" | "uninstalled" | "unknown";
  execution: boolean;
} {
  try {
    const info = installationInfo(project.root);
    if (!info) return { history: "uninstalled", execution: false };
    return {
      history: configuration(project, info.mode).history ? "on" : "off",
      execution: observesExecution(info),
    };
  } catch {
    // A damaged installation must not make retained metrics inaccessible.
    return { history: "unknown", execution: false };
  }
}

function readStats(db: Database, since: string | null) {
  const count = z.int().nonnegative();
  const profile = z.enum(workers.map(({ name }) => name));
  const group = z.object({
    worker: profile,
    requests: count,
    retries: count,
    submissions: count,
    manual: count,
    total_ms: count,
    reported: count,
    known_input_tokens: count.nullable(),
  });
  const entry = z.object({
    created_at: z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/),
    worker: profile,
    latency_ms: count,
    input_tokens: count.nullable(),
    retry: z.union([z.literal(0), z.literal(1)]),
    source: z.enum(["hook", "route", "retry", "unknown"]),
  });
  // Keep the summary and the ten latest entries on the same snapshot.
  return db.transaction(() => {
    const source = hasSource(db) ? "source" : "NULL";
    const from = `FROM routes WHERE (?1 IS NULL OR created_at >= ?1)`;
    const groups = z.array(group).parse(
      db
        .query(`
      SELECT worker, count(*) AS requests, sum(retry) AS retries,
        count(*) FILTER (WHERE ${source}='hook') AS submissions,
        count(*) FILTER (WHERE ${source}='route') AS manual,
        sum(latency_ms) AS total_ms, count(input_tokens) AS reported,
        sum(input_tokens) AS known_input_tokens
      ${from} GROUP BY worker ORDER BY requests DESC, worker`)
        .all(since),
    );
    const recent = z.array(entry).parse(
      db
        .query(`
      SELECT created_at, worker, latency_ms, input_tokens, retry,
        coalesce(${source}, CASE WHEN retry THEN 'retry' ELSE 'unknown' END) AS source
      ${from} ORDER BY id DESC LIMIT 10`)
        .all(since),
    );
    const hasTurns = db
      .query("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='worker_turns'")
      .get();
    const turn = z.object({
      role: profile,
      model: z.enum([...models, "other", "mixed"]),
      created_at: entry.shape.created_at,
    });
    const where = "FROM worker_turns WHERE (?1 IS NULL OR created_at >= ?1)";
    const observed = hasTurns
      ? z
          .array(turn)
          .parse(
            db
              .query(`SELECT created_at,role,model ${where} ORDER BY rowid DESC LIMIT 10`)
              .all(since),
          )
      : [];
    const turns = hasTurns
      ? z.object({ n: count }).parse(db.query(`SELECT count(*) n ${where}`).get(since)).n
      : 0;
    return { groups, recent, observed, turns };
  })();
}

function load(path: string, since: string | null) {
  if (!existsSync(path)) return { groups: [], recent: [], observed: [], turns: 0 };
  try {
    const db = new Database(path, { readonly: true });
    try {
      return readStats(db, since);
    } finally {
      db.close();
    }
  } catch {
    throw new RouterError(
      "Cannot read routing history. Check access to codex-router.sqlite in Git metadata and restore a valid backup if damaged.",
    );
  }
}

export function stats(project: ProjectPaths, days?: number) {
  const since = days
    ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace("T", " ")
    : null;
  const { groups, recent, observed, turns } = load(location(project), since);
  const mean = (total: number, n: number) => Math.round((total * 10) / n) / 10;
  let requests = 0,
    retries = 0,
    submissions = 0,
    manual = 0,
    reported = 0,
    tokens = 0,
    latency = 0;
  const routes = groups.map(({ total_ms, ...row }) => {
    requests += row.requests;
    retries += row.retries;
    submissions += row.submissions;
    manual += row.manual;
    reported += row.reported;
    tokens += row.known_input_tokens ?? 0;
    latency += total_ms;
    return { ...row, mean_ms: mean(total_ms, row.requests) };
  });
  return {
    ...historyState(project),
    workerTurns: turns,
    recentWorkerTurns: observed.map((turn) => ({
      ...turn,
      modelMatchesRole:
        turn.model === "other" || turn.model === "mixed"
          ? null
          : worker(turn.role).model === turn.model,
    })),
    days: days ?? null,
    since_utc: since,
    totals: {
      requests,
      submissions,
      manual,
      retries,
      unknown: requests - submissions - manual - retries,
      mean_ms: requests ? mean(latency, requests) : null,
      reported,
      known_input_tokens: reported ? tokens : null,
      estimated_standard_usd: reported ? estimatedStandardUsd(tokens) : null,
    },
    routes,
    recent,
  };
}
