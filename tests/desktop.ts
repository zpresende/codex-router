// Explicit integration check for the app's local engine. Never starts a chat.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";
import { version } from "../package.json";
import { config, hooks, routerCommand, type InstallMode } from "../src/installation";
import { install, remove, setExecution, setHistory, status } from "../src/project";
import { message } from "./outcomes";

const executable = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex";
const id = z.string().min(1);
const result = z.object({
  data: z.tuple([
    z.object({
      errors: z.array(z.unknown()).length(0),
      hooks: z.array(
        z.object({
          eventName: id,
          command: id,
          sourcePath: id,
          enabled: z.literal(true),
          async: z.boolean(),
          trustStatus: id,
          key: id,
          currentHash: id,
        }),
      ),
    }),
  ]),
});
const defaults = z.object({
  config: z.object({
    model: z.literal("gpt-6.2-sol"),
    model_reasoning_effort: z.literal("low"),
    agents: z.object({ enabled: z.literal(true) }),
  }),
});

async function inspect(dir: string, checkDefaults: boolean) {
  const cwd = join(dir, "project");
  const server = spawn(executable, ["app-server", "--stdio"], {
    cwd,
    env: { HOME: dir, CODEX_HOME: join(dir, "codex"), PATH: "/usr/bin:/bin" },
    stdio: ["pipe", "pipe", "ignore"],
  });
  const exit = new Promise<void>((resolve) => {
    server.once("exit", () => resolve());
    server.once("error", () => resolve());
  });
  const timer = setTimeout(() => server.kill("SIGKILL"), 15000);
  server.stdin.on("error", () => server.kill());
  const reader = createInterface({ input: server.stdout });
  const lines = reader[Symbol.asyncIterator]();
  const send = (method: string, params: object, id?: number) =>
    server.stdin.write(JSON.stringify({ method, params, id }) + "\n");
  async function response(expected: number) {
    for (;;) {
      const row = await lines.next();
      if (row.done) throw Error();
      const m = message.parse(JSON.parse(row.value));
      if (m.id === undefined) continue;
      if (m.error || m.method || m.id !== expected) throw Error();
      return m.result;
    }
  }
  try {
    send(
      "initialize",
      { clientInfo: { name: "router_desktop", version }, capabilities: { experimentalApi: true } },
      1,
    );
    await response(1);
    send("initialized", {});
    send("hooks/list", { cwds: [cwd] }, 2);
    const list = result.parse(await response(2)).data[0].hooks;
    if (checkDefaults) {
      send("config/read", { cwd }, 3);
      defaults.parse(await response(3));
    }
    return list;
  } finally {
    reader.close();
    server.stdin.end();
    server.kill();
    await exit;
    clearTimeout(timer);
  }
}

async function check(mode: InstallMode, existing: boolean) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "router-desktop-")));
  const cwd = join(dir, "project"),
    home = join(dir, "codex");
  const trust = join(home, "config.toml");
  const source = existing && mode === "personal" ? config : hooks;
  const path = join(cwd, source);
  const original = '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"true"}]}]}}\n';
  async function routerHooks(installed: boolean) {
    const list = await inspect(dir, installed);
    if (!existing) return list;
    const other = list.filter((h) => h.eventName === "sessionStart");
    if (
      other.length !== 1 ||
      other[0]?.sourcePath !== join(cwd, hooks) ||
      other[0].command !== "true" ||
      other[0].trustStatus !== "untrusted"
    )
      throw Error();
    return list.filter((h) => h.eventName !== "sessionStart");
  }
  try {
    mkdirSync(home, { mode: 0o700 });
    if (Bun.spawnSync(["git", "init", "-q", cwd], { stderr: "pipe" }).exitCode !== 0) throw Error();
    if (existing) {
      mkdirSync(join(cwd, ".codex"));
      writeFileSync(join(cwd, hooks), original);
    }
    install(cwd, mode);
    if ((await inspect(dir, false)).length) throw Error();
    const project = `[projects.${JSON.stringify(cwd)}]\ntrust_level = "trusted"\n`;
    writeFileSync(trust, project);
    const submission = z.object({
      eventName: z.literal("userPromptSubmit"),
      command: z.literal(routerCommand + " hook"),
      sourcePath: z.literal(path),
      async: z.literal(false),
    });
    const first = await routerHooks(true);
    if (first.length !== 1 || first[0]?.trustStatus !== "untrusted") throw Error();
    submission.parse(first[0]);
    // Approve only the exact submission command in this temporary Codex home.
    const entry = first[0];
    writeFileSync(
      trust,
      project +
        `[hooks.state.${JSON.stringify(entry.key)}]\ntrusted_hash = ${JSON.stringify(entry.currentHash)}\n`,
    );
    const trusted = await routerHooks(true);
    if (trusted.length !== 1 || trusted[0]?.trustStatus !== "trusted") throw Error();
    submission.parse(trusted[0]);
    setHistory(cwd, true);
    setExecution(cwd, true);
    const both = await routerHooks(true);
    if (both.length !== 2) throw Error();
    submission.parse(both.find((h) => h.eventName === "userPromptSubmit"));
    z.object({
      eventName: z.literal("postModelRequest"),
      command: z.literal(routerCommand + " observe"),
      sourcePath: z.literal(path),
      async: z.literal(true),
      trustStatus: z.literal("untrusted"),
    }).parse(both.find((h) => h.eventName === "postModelRequest"));
    setExecution(cwd, false);
    setHistory(cwd, false);
    remove(cwd);
    if (status(cwd).installed || (await routerHooks(false)).length) throw Error();
    if (existing && readFileSync(join(cwd, hooks), "utf8") !== original) throw Error();
    return { mode, existing, source };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  if (process.argv.length !== 3 || process.argv[2] !== "--offline") {
    console.error("Usage: bun --no-env-file tests/desktop.ts --offline");
    process.exitCode = 1;
  } else {
    let stage = "bundled executable";
    try {
      const build = Bun.spawnSync([executable, "--version"], {
        env: { PATH: "/usr/bin:/bin" },
        stderr: "pipe",
      });
      if (build.exitCode !== 0) throw Error();
      const engine = z
        .string()
        .regex(/^codex-cli [\w.+-]+$/)
        .parse(build.stdout.toString().trim());
      const checked = [];
      for (const mode of ["team", "personal"] as const)
        for (const existing of [false, true]) {
          stage = mode + (existing ? " with existing hooks" : " with no existing hooks");
          checked.push(await check(mode, existing));
        }
      console.log(
        JSON.stringify({ engine, checked, desktopUI: "unchecked", workerExecution: "unchecked" }),
      );
    } catch {
      console.error(
        `Desktop engine check failed (${stage}). Check the ChatGPT app installation and project hook discovery.`,
      );
      process.exitCode = 1;
    }
  }
}
