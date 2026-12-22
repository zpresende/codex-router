import {
  configuration,
  installationInfo,
  isPaused,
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
  paused?: boolean;
} {
  try {
    const info = installationInfo(project.root);
    if (!info) return { history: "uninstalled", execution: false };
    return {
      history: configuration(project, info.mode).history ? "on" : "off",
      execution: observesExecution(info),
      paused: isPaused(project),
    };
  } catch {
    // A damaged installation must not make retained metrics inaccessible.
    return { history: "unknown", execution: false };
  }
}

const profileSchema = () => z.enum(workers.map(({ name }) => name));
const timestamp = () => z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
const observationSchema = () =>
  z.object({
    role: profileSchema(),
    model: z.enum([...models, "other", "mixed"]),
    created_at: timestamp(),
  });

function hasWorkerTurns(db: Database) {
  return db.query("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='worker_turns'").get();
}

function compareModel(turn: z.infer<ReturnType<typeof observationSchema>>) {
  return {
    ...turn,
    modelMatchesRole:
      turn.model === "other" || turn.model === "mixed"
        ? null
        : worker(turn.role).model === turn.model,
  };
}

// Read only the two independent feeds. Filter before limiting so manual tests,
// retries and legacy rows cannot displace the last recorded prompt.
export function recentActivity(project: ProjectPaths) {
  return load(location(project), (db) => {
    const promptSelections =
      db && hasSource(db)
        ? z
            .array(
              z.object({
                created_at: timestamp(),
                worker: profileSchema(),
                latency_ms: z.int().nonnegative(),
              }),
            )
            .parse(
              db
                .query(`SELECT created_at, worker, latency_ms FROM routes
          WHERE source='hook' AND retry=0 ORDER BY id DESC LIMIT 3`)
                .all(),
            )
        : [];
    const workerObservations =
      db && hasWorkerTurns(db)
        ? z
            .array(observationSchema())
            .parse(
              db
                .query(`SELECT created_at,role,model FROM worker_turns
          ORDER BY rowid DESC LIMIT 3`)
                .all(),
            )
            .map(compareModel)
        : [];
    return { promptSelections, workerObservations };
  });
}

function readStats(
  db: Database | undefined,
  since: string | null,
  until: string | null,
  details: boolean,
) {
  if (!db) return { groups: [], recent: [], observed: [], turns: 0 };
  const count = z.int().nonnegative();
  const profile = profileSchema();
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
    created_at: timestamp(),
    worker: profile,
    latency_ms: count,
    input_tokens: count.nullable(),
    retry: z.union([z.literal(0), z.literal(1)]),
    source: z.enum(["hook", "route", "retry", "unknown"]),
  });

  const source = hasSource(db) ? "source" : "NULL";
  const range = "WHERE (?1 IS NULL OR created_at >= ?1) AND (?2 IS NULL OR created_at < ?2)";
  const from = `FROM routes ${range}`;
  const groups = z.array(group).parse(
    db
      .query(`
      SELECT worker, count(*) AS requests, sum(retry) AS retries,
        count(*) FILTER (WHERE ${source}='hook') AS submissions,
        count(*) FILTER (WHERE ${source}='route') AS manual,
        sum(latency_ms) AS total_ms, count(input_tokens) AS reported,
        sum(input_tokens) AS known_input_tokens
      ${from} GROUP BY worker ORDER BY requests DESC, worker`)
      .all(since, until),
  );
  // A comparison only needs aggregates, never individual rows.
  const recent = !details
    ? []
    : z.array(entry).parse(
        db
          .query(`
      SELECT created_at, worker, latency_ms, input_tokens, retry,
        coalesce(${source}, CASE WHEN retry THEN 'retry' ELSE 'unknown' END) AS source
      ${from} ORDER BY id DESC LIMIT 10`)
          .all(since, until),
      );
  const hasTurns = hasWorkerTurns(db);
  const turn = observationSchema();
  const where = `FROM worker_turns ${range}`;
  const observed =
    hasTurns && details
      ? z
          .array(turn)
          .parse(
            db
              .query(`SELECT created_at,role,model ${where} ORDER BY rowid DESC LIMIT 10`)
              .all(since, until),
          )
      : [];
  const turns = hasTurns
    ? z.object({ n: count }).parse(db.query(`SELECT count(*) n ${where}`).get(since, until)).n
    : 0;
  return { groups, recent, observed, turns };
}

function load<T>(path: string, query: (db?: Database) => T) {
  if (!existsSync(path)) return query();
  try {
    const db = new Database(path, { readonly: true });
    try {
      // Both comparison periods, or the summary and recent entries, share one snapshot.
      return db.transaction(() => query(db))();
    } finally {
      db.close();
    }
  } catch {
    throw new RouterError(
      "Cannot read routing history. Check access to codex-router.sqlite in Git metadata and restore a valid backup if damaged.",
    );
  }
}

function summarize(groups: ReturnType<typeof readStats>["groups"]) {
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
  };
}

function utc(ms: number) {
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}

// Include the current SQLite timestamp second exactly once in a half-open range.
function periodEnd(now: number) {
  return Math.floor(now / 1000) * 1000 + 1000;
}

export function stats(project: ProjectPaths, days?: number) {
  const end = periodEnd(Date.now());
  const since = days ? utc(end - days * 86_400_000) : null;
  const { groups, recent, observed, turns } = load(location(project), (db) =>
    readStats(db, since, days ? utc(end) : null, true),
  );
  return {
    ...historyState(project),
    workerTurns: turns,
    recentWorkerTurns: observed.map(compareModel),
    days: days ?? null,
    since_utc: since,
    ...summarize(groups),
    recent,
  };
}

export function compareUsage(project: ProjectPaths, days = 7, now = Date.now()) {
  const end = periodEnd(now);
  const span = days * 86_400_000;
  return load(location(project), (db) => {
    function period(start: number) {
      const since = utc(start);
      const until = utc(start + span);
      const { groups, turns } = readStats(db, since, until, false);
      const { totals } = summarize(groups);
      const prompts = { sol: 0, astra: 0 };
      for (const row of groups) {
        const family = worker(row.worker).model === models[0] ? "sol" : "astra";
        prompts[family] += row.submissions;
      }
      return {
        since_utc: since,
        until_utc: until,
        totals,
        promptSelections: prompts,
        workerTurns: turns,
      };
    }
    return {
      ...historyState(project),
      days,
      current: period(end - span),
      previous: period(end - 2 * span),
      subscriptionSavings: null,
    };
  });
}
