// Probe the submission boundary only. No account, model endpoint or installed router.
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { bundled, withLocalHooks } from "./desktop";

const label = "[worker astra high]";
const task = "Fix the test.";
const line = label + " " + task;
const text = (value: string) => ({ type: "text", text: value, text_elements: [] });
const probes = [
  ["plain", [text(line)], "same"],
  ["clientMetadata", [text(line)], "same"],
  [
    "marked",
    [
      {
        ...text(line),
        text_elements: [{ byteRange: { start: 0, end: label.length }, placeholder: "synthetic" }],
      },
    ],
    "same",
  ],
  ["splitLabel", [text(line.slice(0, 12)), text(line.slice(12))], "same"],
  ["noGap", [text(label), text(task)], "joined"],
  ["spaces", [text("  " + line + "  ")], "spaces"],
  ["newlines", [text("\n" + line + "\n")], "newlines"],
] as const;

// Compare ephemeral IDs in memory using a digest. Reject changes to the hook fields.
// Never echo input, retain identifiers or open the transcript.
const handler = `
const input = JSON.parse(await Bun.stdin.text());
const fields = "cwd hook_event_name model permission_mode prompt session_id transcript_path turn_id";
const shapes = new Map(${JSON.stringify([
  [line, "same"],
  [label + task, "joined"],
  ["  " + line + "  ", "spaces"],
  ["\n" + line + "\n", "newlines"],
])});
const match = Object.keys(input).sort().join(" ") === fields &&
  input.hook_event_name === "UserPromptSubmit" && shapes.get(input.prompt);
const digest = Bun.SHA256.hash(JSON.stringify([input.session_id, input.turn_id]), "hex");
console.log(JSON.stringify({decision:"block",reason:match ? match + "/" + digest : "unexpected"}));
`;

const started = z.object({
  modelProvider: z.literal("offline"),
  thread: z.object({ id: z.string().min(1), ephemeral: z.literal(true) }),
  approvalPolicy: z.literal("never"),
  sandbox: z.object({ type: z.literal("readOnly"), networkAccess: z.literal(false) }),
});

async function check(executable: string) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "router-override-")));
  const home = join(dir, "codex");
  const cwd = join(dir, "project");
  const config = join(home, "config.toml");
  const path = join(home, "hooks.json");
  const command = '"$HOME/bun" --no-env-file "$HOME/block.mjs"';
  try {
    mkdirSync(home, { mode: 0o700 });
    const env = { HOME: dir, CODEX_HOME: home, PATH: "/usr/bin:/bin" };
    if (Bun.spawnSync(["/usr/bin/git", "init", "-q", cwd], { env, cwd: dir }).exitCode !== 0)
      throw Error();
    const version = Bun.spawnSync([executable, "--version"], { env, cwd });
    if (version.exitCode !== 0) throw Error();
    const engine = z
      .string()
      .regex(/^codex-cli [\w.+-]+$/)
      .parse(version.stdout.toString().trim());
    symlinkSync(process.execPath, join(dir, "bun"));
    writeFileSync(join(dir, "block.mjs"), handler);
    writeFileSync(
      path,
      JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command }] }] } }),
    );
    writeFileSync(
      config,
      `model_provider="offline"
[model_providers.offline]
name="Offline"
base_url="http://127.0.0.1:1/v1"
wire_api="responses"
request_max_retries=0
stream_max_retries=0
[analytics]
enabled=false
[projects.${JSON.stringify(cwd)}]
trust_level="trusted"
`,
    );
    const exact = z.tuple([
      z.object({
        command: z.literal(command),
        eventName: z.literal("userPromptSubmit"),
        sourcePath: z.literal(path),
        source: z.literal("user"),
        enabled: z.literal(true),
        async: z.literal(false),
        key: z.string().min(1),
        currentHash: z.string().min(1),
        trustStatus: z.string(),
      }),
    ]);
    const [entry] = await withLocalHooks(executable, dir, cwd, async (list) => exact.parse(list));
    if (entry.trustStatus !== "untrusted") throw Error();
    appendFileSync(
      config,
      `[hooks.state.${JSON.stringify(entry.key)}]\ntrusted_hash=${JSON.stringify(entry.currentHash)}\n`,
    );
    return await withLocalHooks(executable, dir, cwd, async (list, request, receive) => {
      const [hook] = exact.parse(list);
      if (hook.trustStatus !== "trusted" || hook.currentHash !== entry.currentHash) throw Error();
      const checked: Record<string, string> = {};
      for (const [name, input, expected] of probes) {
        const { thread } = started.parse(
          await request("thread/start", {
            cwd,
            modelProvider: "offline",
            model: "gpt-6.2-sol",
            allowProviderModelFallback: false,
            ephemeral: true,
            approvalPolicy: "never",
            sandbox: "read-only",
          }),
        );
        const { turn } = z.object({ turn: z.object({ id: z.string().min(1) }) }).parse(
          await request("turn/start", {
            threadId: thread.id,
            input,
            ...(name === "clientMetadata"
              ? { clientUserMessageId: crypto.randomUUID(), turnTrigger: "synthetic" }
              : {}),
          }),
        );
        const digest = Bun.SHA256.hash(JSON.stringify([thread.id, turn.id]), "hex");
        let blocked = false;
        for (;;) {
          const m = await receive();
          if (m.id !== undefined || m.error || m.method === "error") throw Error();
          if (m.method === "hook/completed") {
            if (blocked) throw Error();
            z.object({
              threadId: z.literal(thread.id),
              turnId: z.literal(turn.id),
              run: z.object({
                eventName: z.literal("userPromptSubmit"),
                sourcePath: z.literal(path),
                status: z.literal("blocked"),
                entries: z.tuple([
                  z.object({
                    kind: z.literal("feedback"),
                    text: z.literal(expected + "/" + digest),
                  }),
                ]),
              }),
            }).parse(m.params);
            blocked = true;
          }
          if (m.method === "turn/completed") {
            if (
              !blocked ||
              m.params?.threadId !== thread.id ||
              z.object({ id: z.string() }).parse(m.params.turn).id !== turn.id
            )
              throw Error();
            checked[name] = expected;
            break;
          }
        }
      }
      return { engine, blocked: checked };
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (
    args[0] !== "--offline" ||
    !(args.length === 1 || (args.length === 2 && args[1] === "--cli"))
  ) {
    console.error("Usage: bun --no-env-file tests/overrides.ts --offline [--cli]");
    process.exitCode = 1;
  } else {
    try {
      const executable = args[1] ? Bun.which("codex") : bundled;
      if (!executable) throw Error();
      console.log(JSON.stringify(await check(executable)));
    } catch {
      console.error(
        "Offline override probe failed. Check engine availability, submission fields and blocking behavior.",
      );
      process.exitCode = 1;
    }
  }
}
