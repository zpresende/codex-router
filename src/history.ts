import { configuration, installationInfo, type ProjectPaths } from "./project";
import { Database } from "bun:sqlite";
import { existsSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { estimatedStandardUsd, RouterError, workers, type Decision } from "./decision";

export function location(
  project: ProjectPaths,
  file: "codex-router.sqlite" | "codex-router-followups.sqlite" = "codex-router.sqlite",
) {
  const path = join(project.gitDir, file);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new RouterError("Expected a regular file for router metadata.");
  return path;
}

type Source = "hook" | "route" | "retry";

function hasSource(db: Database) {
  return !!db.query("SELECT 1 FROM pragma_table_info('routes') WHERE name = 'source'").get();
}

export function record(project: ProjectPaths, decision: Decision, source: Source) {
  const db = new Database(location(project), { create: true });
  try {
    db.transaction(() => {
      db.run(`CREATE TABLE IF NOT EXISTS routes(
        id INTEGER PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        worker TEXT NOT NULL, latency_ms INTEGER NOT NULL, input_tokens INTEGER,
        retry INTEGER NOT NULL, source TEXT)`);
      // Old non-retry rows could be either hook submissions or manual tests.
      if (!hasSource(db)) db.run("ALTER TABLE routes ADD COLUMN source TEXT");
      db.run("INSERT INTO routes(worker,latency_ms,input_tokens,retry,source) VALUES(?,?,?,?,?)", [
        decision.name,
        decision.latencyMs,
        decision.inputTokens,
        Number(source === "retry"),
        source,
      ]);
    }).immediate();
  } finally {
    db.close();
  }
}

function historyState(project: ProjectPaths): "on" | "off" | "uninstalled" | "unknown" {
  try {
    const info = installationInfo(project.root);
    if (!info) return "uninstalled";
    return configuration(project, info.mode).history ? "on" : "off";
  } catch {
    // A damaged installation must not make retained metrics inaccessible.
    return "unknown";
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
    return { groups, recent };
  })();
}

function load(path: string, since: string | null) {
  if (!existsSync(path)) return { groups: [], recent: [] };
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
  const { groups, recent } = load(location(project), since);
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
    history: historyState(project),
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
