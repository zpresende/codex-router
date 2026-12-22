// Explicit discovery check for the bundled engine or CLI. Never starts a chat.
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

export const bundled = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex";
const id = z.string().min(1);
const result = z.object({
  data: z.tuple([
    z.object({
      cwd: id,
      errors: z.array(z.unknown()).length(0),
      hooks: z.array(
        z.object({
          handlerType: z.literal("command"),
          eventName: id,
          command: id,
          source: id,
          sourcePath: id,
          enabled: z.boolean(),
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

type Hooks = z.infer<typeof result>["data"][0]["hooks"];
export async function withLocalHooks<T>(
  executable: string,
  dir: string,
  cwd: string,
  run: (
    hooks: Hooks,
    request: (method: string, params: object) => Promise<unknown>,
    receive: () => Promise<z.infer<typeof message>>,
  ) => Promise<T>,
) {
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
  async function receive() {
    const row = await lines.next();
    if (row.done) throw Error();
    return message.parse(JSON.parse(row.value));
  }
  let id = 0;
  async function request(method: string, params: object) {
    send(method, params, ++id);
    for (;;) {
      const m = await receive();
      if (m.id === undefined) continue;
      if (m.error || m.method || m.id !== id) throw Error();
      return m.result;
    }
  }
  try {
    await request("initialize", {
      clientInfo: { name: "router_desktop", version },
      capabilities: { experimentalApi: true },
    });
    send("initialized", {});
    const entry = result.parse(await request("hooks/list", { cwds: [cwd] })).data[0];
    if (entry.cwd !== cwd) throw Error();
    return await run(entry.hooks, request, receive);
  } finally {
    reader.close();
    server.stdin.end();
    server.kill();
    await exit;
    clearTimeout(timer);
  }
}

function inspect(executable: string, dir: string, cwd: string, checkDefaults = false) {
  return withLocalHooks(executable, dir, cwd, async (list, request) => {
    if (checkDefaults) defaults.parse(await request("config/read", { cwd }));
    return list;
  });
}

// Report the engine's behavior rather than requiring it to ignore local hooks
// forever. Identical commands can point at two different project files.
async function worktreeSources(executable: string) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "router-worktree-")));
  const main = join(dir, "main");
  const linked = join(dir, "linked");
  const home = join(dir, "codex");
  const git = (...args: string[]) => {
    const proc = Bun.spawnSync(["/usr/bin/git", "-c", "core.hooksPath=/dev/null", ...args], {
      cwd: dir,
      env: { HOME: dir, PATH: "/usr/bin:/bin" },
    });
    if (proc.exitCode !== 0) throw Error();
  };
  async function source() {
    const list = await inspect(executable, dir, linked);
    if (!list.length) return "missing";
    if (list.length > 1) return "multiple";
    const entry = list[0];
    if (
      entry?.eventName !== "userPromptSubmit" ||
      entry.command !== routerCommand + " hook" ||
      entry.source !== "project"
    )
      throw Error();
    if (entry.sourcePath === join(main, hooks)) return "main";
    if (entry.sourcePath === join(linked, hooks)) return "linked";
    throw Error();
  }
  try {
    mkdirSync(home, { mode: 0o700 });
    git("init", "-q", main);
    git(
      "-C",
      main,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-qm",
      "fixture",
    );
    git("-C", main, "worktree", "add", "-q", "--detach", linked);
    writeFileSync(
      join(home, "config.toml"),
      [main, linked]
        .map((path) => `[projects.${JSON.stringify(path)}]\ntrust_level="trusted"\n`)
        .join(""),
    );
    install(main, "personal");
    install(linked, "personal");
    const both = await source();
    remove(main);
    return { both, linkedOnly: await source() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function check(executable: string, mode: InstallMode, existing: boolean) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "router-desktop-")));
  const cwd = join(dir, "project"),
    home = join(dir, "codex");
  const trust = join(home, "config.toml");
  const source = existing && mode === "personal" ? config : hooks;
  const path = join(cwd, source);
  const original = '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"true"}]}]}}\n';
  async function routerHooks(installed: boolean) {
    const list = await inspect(executable, dir, cwd, installed);
    if (list.some((hook) => !hook.enabled || hook.source !== "project")) throw Error();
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
    if ((await inspect(executable, dir, cwd)).length) throw Error();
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
    const approved =
      project +
      `[hooks.state.${JSON.stringify(entry.key)}]\ntrusted_hash = ${JSON.stringify(entry.currentHash)}\n`;
    writeFileSync(trust, approved);
    const trusted = await routerHooks(true);
    if (trusted.length !== 1 || trusted[0]?.trustStatus !== "trusted") throw Error();
    submission.parse(trusted[0]);
    if (mode === "personal" && !existing) {
      // Exercise failure cases in a fresh installation before adding the observer.
      const read = () => inspect(executable, dir, cwd);
      writeFileSync(trust, approved + "enabled = false\n");
      const disabled = await read();
      if (disabled.length !== 1 || disabled[0]?.enabled || disabled[0]?.trustStatus !== "trusted")
        throw Error();
      submission.parse(disabled[0]);
      writeFileSync(trust, "[features]\nhooks = false\n" + approved);
      if ((await read()).length) throw Error();
      writeFileSync(trust, approved);

      const installed = readFileSync(path, "utf8");
      writeFileSync(path, installed.replace("Selecting Codex worker", "Changed message"));
      const changed = await read();
      if (changed.length !== 1 || changed[0]?.trustStatus !== "modified") throw Error();
      submission.parse(changed[0]);
      writeFileSync(path, installed);

      const userHooks = join(home, "hooks.json");
      writeFileSync(userHooks, installed);
      const duplicate = await read();
      if (
        duplicate.length !== 2 ||
        duplicate.some(
          (hook) => hook.command !== entry.command || hook.eventName !== entry.eventName,
        ) ||
        !duplicate.some((hook) => hook.source === "user" && hook.sourcePath === userHooks) ||
        !duplicate.some((hook) => hook.source === "project" && hook.sourcePath === path)
      )
        throw Error();
      rmSync(userHooks);
    }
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
  const args = process.argv.slice(2);
  const cli = args.length === 2 && args[1] === "--cli";
  if (args[0] !== "--offline" || (args.length !== 1 && !cli)) {
    console.error("Usage: bun --no-env-file tests/desktop.ts --offline [--cli]");
    process.exitCode = 1;
  } else {
    let stage = cli ? "CLI executable" : "bundled executable";
    try {
      const executable = cli ? Bun.which("codex") : bundled;
      if (!executable) throw Error();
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
          checked.push(await check(executable, mode, existing));
        }
      stage = "linked worktree";
      const worktree = await worktreeSources(executable);
      console.log(
        JSON.stringify({
          engine,
          checked,
          hookChecks: ["disabled", "hooksOff", "modified", "duplicate"],
          worktree,
          desktopUI: "unchecked",
          workerExecution: "unchecked",
        }),
      );
    } catch {
      console.error(
        `Hook discovery check failed (${stage}). Check the Codex installation and project hooks.`,
      );
      process.exitCode = 1;
    }
  }
}
