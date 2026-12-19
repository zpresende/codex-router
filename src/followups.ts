import { Database } from "bun:sqlite";
import { z } from "zod";
import { worker } from "./decision";
import type { ProjectPaths } from "./project";
import { location } from "./history";
import { hash } from "./installation";

const lifetime = 30 * 60 * 1000;

// Retain only the latest recommendation per chat. Switching contexts invalidates the old hint.
export function openFollowUps(
  project: ProjectPaths,
  session: string,
  turn: string | undefined,
  context: string,
  now = Date.now(),
) {
  const scope = hash(JSON.stringify([project.root, session]));
  const contextKey = hash(JSON.stringify([scope, context]));
  const turnKey = turn ? hash(turn) : null;
  const db = new Database(location(project, "codex-router-followups.sqlite"), { create: true });
  try {
    db.run(`CREATE TABLE IF NOT EXISTS follow_ups(
      scope TEXT PRIMARY KEY, context_key TEXT NOT NULL, turn TEXT, profile TEXT NOT NULL, started INTEGER NOT NULL)`);
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    read() {
      const row = db
        .query(`SELECT profile FROM follow_ups WHERE scope = ? AND context_key = ?
        AND started > ? AND started <= ? AND (? IS NULL OR turn IS NOT ?)`)
        .get(scope, contextKey, now - lifetime, now, turnKey, turnKey);
      if (!row) return undefined;
      return worker(z.object({ profile: z.string() }).parse(row).profile).name;
    },
    save(profile: string) {
      // A late API response must not replace a more recent submission.
      db.transaction(() => {
        db.run("DELETE FROM follow_ups WHERE started <= ?", [now - lifetime]);
        // Give accepted refreshes the attempted insert's new rowid so they also
        // count as recent when several submissions start in one millisecond.
        db.run(
          `INSERT INTO follow_ups(scope,context_key,turn,profile,started) VALUES(?,?,?,?,?)
          ON CONFLICT(scope) DO UPDATE SET rowid=excluded.rowid, context_key=excluded.context_key,
          turn=excluded.turn,profile=excluded.profile,started=excluded.started
          WHERE excluded.started >= follow_ups.started`,
          [scope, contextKey, turnKey, worker(profile).name, now],
        );
        db.run(
          "DELETE FROM follow_ups WHERE rowid IN (SELECT rowid FROM follow_ups ORDER BY started DESC, rowid DESC LIMIT -1 OFFSET 64)",
        );
      })();
    },
    close() {
      db.close();
    },
  };
}
