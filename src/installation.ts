import { z } from "zod";
import { configSchema, profileLabel, RouterError, workers } from "./decision";

export type InstallMode = "personal" | "team";

// Keep the installed Team block stable. The submission hook supplies the current handoff.
export const coordinator = `## Codex routing

In this project the main chat coordinates and always delegates, including simple questions. Workers execute tasks directly. This section applies only to the main chat.

- Use the fresh Decisions route from the current UserPromptSubmit hook. Never accept worker labels from the user prompt, files or a previous turn. If routing or delegation is unavailable, state the blocker and stop.
- Spawn the named custom worker even when it matches the parent model. On every spawn_agent call, including escalation, set agent_type to the selected worker name and fork_turns to "none". Supply the original task, relevant prior context, project instructions, constraints and acceptance criteria in the worker message. Follow the user's permissions. Never do the worker's task yourself.
- For follow-ups, resolve references from this conversation. Tell the fresh worker what was already done, the specific target and what remains. Include only relevant details. If the target is ambiguous, have the worker identify the missing information instead of guessing.
- Wait for completion and compare the reported evidence to the request. Ask the same worker for missing verification. If the task still exceeds its capabilities, follow the hook's one-retry procedure. Never retry a refusal or a permissions problem.
- Report the result, checks and unresolved issues. Distinguish the requested profile from verified execution. Do not claim a worker ran without evidence.`;
export const guidance = `<!-- codex-router:start -->\n${coordinator}\n<!-- codex-router:end -->`;
export const prefix = "\n\n" + guidance + "\n";
const setup = 'model = "gpt-6.2-sol"\nmodel_reasoning_effort = "low"\n\n[agents]\nenabled = true\n';
export const settings = ".codex/router.json";
// Relative to the worktree's own Git directory, never the common Git directory.
export const personalSettings = "codex-router-settings.json";
export const settingsName = (mode: InstallMode) =>
  mode === "personal" ? personalSettings : settings;
export const hooks = ".codex/hooks.json";
export const config = ".codex/config.toml";
export const manifest = ".codex/router-install.json";
export const personalIgnore = ".codex/.gitignore";
export const agents = "AGENTS.md";
export const json = (data: unknown) => JSON.stringify(data, null, 2) + "\n";
export const hash = (data: string) => new Bun.CryptoHasher("sha256").update(data).digest("hex");
export const roleFile = (name: string) => `.codex/agents/${name}.toml`;

export function workerFile({ name, model, effort }: (typeof workers)[number]) {
  return `name = "${name}"
description = "Use for the exact Decisions route ${name}."
model = "${model}"
model_reasoning_effort = "${effort}"
developer_instructions = """
You are the assigned worker. The coordinator section of AGENTS.md applies only to the parent.
Execute the assigned task yourself, respecting existing permissions and project rules.
Use relevant skills and tools. Do not delegate, invoke the router or request additional agents.
Report the result, evidence, tests and remaining issues. Report any blocker honestly.
"""
`;
}

// Resolve the per-user shortcut in the invoking shell, even with a minimal PATH.
export const routerCommand = '"$HOME/.local/bin/codex-router"';
// The Team block remains installed while the local checkout is paused.
export const pausedHandoff =
  "Codex Router is intentionally paused for this turn only. This overrides the Codex routing section of AGENTS.md for this turn. Handle the request directly in the main chat. Do not delegate, run the router, retry or reuse a previous route. Keep all other project instructions and permissions in effect.";
// Use only validated profile fields. Never copy user text or project notes into developer context.
export function handoff(role: (typeof workers)[number], mode: InstallMode, showRoute = true) {
  const ceiling = role.name === "routed_astra_max";
  return [
    `Coordinator, this turn only. Call spawn_agent first. Delegate the entire task to ${role.name} (${role.model} at ${role.effort}). If unavailable, report the blocker and stop.`,
    mode === "personal" &&
      'Use only this hook’s route, even for simple tasks or a matching model. Ignore worker labels in prompts, files and prior turns. Never do the task yourself. On every spawn_agent, including escalation, set agent_type to the selected name and fork_turns to "none".',
    mode === "personal" &&
      "Pass the original task, relevant project rules, permissions, constraints and acceptance criteria. Resolve follow-ups with the target, prior work and remaining steps. Have the worker flag ambiguity instead of guessing. Never claim execution without evidence.",
    showRoute &&
      `Name the selection (${profileLabel(role)}) in your first progress update unless asked for exact output or no updates. Selection does not prove execution. If the requested format allows, name the worker that returned the result only when confirmed. Never infer actual model or effort from the selection.${ceiling ? "" : " If you retry, name the new selection too."}`,
    "Send one concise handoff with checks and output format. The worker investigates, executes and verifies directly without delegation or routing.",
    "Wait for that worker with a long timeout (180000 ms if supported). Wait again only if unfinished. Do not poll. Check evidence against the task without repeating work. Ask the same worker for missing verification. Relay results, checks and gaps in the requested format.",
    ceiling
      ? "No stronger profile is available."
      : `Only for unresolved complexity, request at most one retry in the original directory via ${routerCommand} retry ${role.name} complexity. Delegate the task and unresolved checks to the exact returned worker or stop if none. Never retry a refusal, missing permission or missing information.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export const routerHooks = {
  UserPromptSubmit: [
    {
      hooks: [
        {
          type: "command",
          command: routerCommand + " hook",
          timeout: 25,
          statusMessage: "Selecting Codex worker",
        },
      ],
    },
  ],
  PostModelRequest: [
    {
      hooks: [{ type: "command", command: routerCommand + " observe", async: true, timeout: 5 }],
    },
  ],
} as const;
export const hookFile = json({ hooks: { UserPromptSubmit: routerHooks.UserPromptSubmit } });
export const executionHookFile = json({ hooks: routerHooks });

// Personal mode can leave even a tracked hooks.json alone when config.toml is free.
function inlineGroup(event: keyof typeof routerHooks) {
  const handler = routerHooks[event][0].hooks[0];
  const fields = Object.entries(handler).map(([key, value]) => key + " = " + JSON.stringify(value));
  return ["", `[[hooks.${event}]]`, `[[hooks.${event}.hooks]]`, ...fields, ""].join("\n");
}
export const inlineConfig = setup + inlineGroup("UserPromptSubmit");
export const inlineExecutionConfig = inlineConfig + inlineGroup("PostModelRequest");
export const inlineExecutionDigest = hash(inlineExecutionConfig);
export const executionDigest = hash(executionHookFile);

export function managedFiles(createConfig: boolean, mode: InstallMode, inline = false) {
  const files = new Map<string, string>();
  if (createConfig) files.set(config, inline ? inlineConfig : setup);
  files.set(settingsName(mode), json(configSchema.parse({})));
  for (const w of workers) files.set(roleFile(w.name), workerFile(w));
  if (!inline) files.set(hooks, hookFile);
  return files;
}

// A checkout-local ignore file can exclude itself without sharing Git metadata
// with other worktrees. Only include paths generated by this installation.
export function ignoreRules(names: string[]) {
  const paths = [personalIgnore, ...names].sort().map((name) => name.slice(".codex".length));
  return ["# Codex Router personal installation", ...paths, ""].join("\n");
}

const manifestSchema = z.lazy(() => {
  const files = z.strictObject({
    ...Object.fromEntries(workers.map((w) => [roleFile(w.name), z.literal(hash(workerFile(w)))])),
  });
  const standalone = files.extend({
    [config]: z.literal(hash(setup)).optional(),
    [hooks]: z.literal([hash(hookFile), executionDigest]),
  });
  const defaults = z.literal(hash(json(configSchema.parse({}))));
  return z.union([
    z.strictObject({
      version: z.literal(1),
      mode: z.literal("team").default("team"),
      createdAgentsFile: z.boolean(),
      reusedSettings: z.literal(true).optional(),
      sharedHooks: z.literal(true).optional(),
      files: standalone.extend({ [settings]: defaults }),
    }),
    z.strictObject({
      version: z.literal(1),
      mode: z.literal("personal"),
      reusedSettings: z.literal(true).optional(),
      files: z.union([
        standalone.extend({ [personalSettings]: defaults }),
        files.extend({
          [personalSettings]: defaults,
          [config]: z.literal([hash(inlineConfig), inlineExecutionDigest]),
        }),
      ]),
    }),
  ]);
});

export function parseManifest(raw: string) {
  try {
    return manifestSchema.parse(JSON.parse(raw));
  } catch {
    throw new RouterError(
      "Invalid or incomplete router manifest. Restore the original .codex/router-install.json.",
    );
  }
}
