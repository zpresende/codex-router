import type { ProjectPaths } from "./project";
import { Database } from "bun:sqlite";
import { existsSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { RouterError, type Decision } from "./decision";

export function location(
  project: ProjectPaths,
  file: "codex-router.sqlite" | "codex-router-followups.sqlite" = "codex-router.sqlite",
) {
  const path = join(project.gitDir, file);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new RouterError("Expected a regular file for router metadata.");
  return path;
}

export function record(project: ProjectPaths, decision: Decision, retry: boolean) {
  const db = new Database(location(project), { create: true });
  try {
    db.run(`CREATE TABLE IF NOT EXISTS routes(
  id INTEGER PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  worker TEXT NOT NULL, latency_ms INTEGER NOT NULL, input_tokens INTEGER, retry INTEGER NOT NULL)`);
    db.run("INSERT INTO routes(worker,latency_ms,input_tokens,retry) VALUES(?,?,?,?)", [
      decision.name,
      decision.latencyMs,
      decision.inputTokens,
      Number(retry),
    ]);
  } finally {
    db.close();
  }
}

export function stats(project: ProjectPaths) {
  const path = location(project);
  if (!existsSync(path)) return { routes: [], note: "No local history recorded." };
  const db = new Database(path, { readonly: true });
  try {
    return {
      routes: db
        .query(`SELECT worker, count(*) AS requests, sum(retry) AS retries,
 round(avg(latency_ms),1) AS mean_ms, sum(input_tokens) AS known_input_tokens
 FROM routes GROUP BY worker ORDER BY requests DESC, worker`)
        .all(),
      recent: db
        .query(
          "SELECT created_at,worker,latency_ms,input_tokens,retry FROM routes ORDER BY id DESC LIMIT 10",
        )
        .all(),
    };
  } finally {
    db.close();
  }
}
