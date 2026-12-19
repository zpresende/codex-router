import { existsSync, lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { configSchema, decide, RouterError, type Send } from "./decision";
import { hash, manifest } from "./installation";
import { ask, terminal } from "./terminal";
import { install, projectRoot, findProjectRoot } from "./project";

const service = "Codex Decisions";
const shared = "router";
type Store = {
  get(name: string): Promise<string | null>;
  set(name: string, key: string): Promise<void>;
  delete(name: string): Promise<boolean>;
};
const macStore: Store | undefined =
  process.platform === "darwin"
    ? {
        get: (name) => Bun.secrets.get({ service, name }),
        set: (name, value) => Bun.secrets.set({ service, name, value }),
        delete: (name) => Bun.secrets.delete({ service, name }),
      }
    : undefined;

// Keep worktrees separate. A new clone at an old path must not inherit its predecessor's key.
function projectAccount(root: string) {
  const path = realpathSync(root);
  const git = lstatSync(join(path, ".git"), { bigint: true, throwIfNoEntry: false });
  if (!git || !(git.isFile() || git.isDirectory()))
    throw new RouterError("Cannot identify this Git checkout. Check its .git file or directory.");
  return "project-" + hash([path, git.ino, git.birthtimeNs].join("\0"));
}

const keySchema = z
  .string()
  .trim()
  .min(1)
  .regex(/^[!-~]+$/);
function validate(value: string | null, message: string) {
  const key = keySchema.safeParse(value);
  if (!key.success) throw new RouterError(message);
  return key.data;
}

async function readKey(store: Store, name: string) {
  try {
    return await store.get(name);
  } catch {
    throw new RouterError("Keychain unavailable. Check access or set DECISIONS_API_KEY.");
  }
}

const invalidEnv = "Invalid DECISIONS_API_KEY. Correct it or unset it.";
const missing = "Run codex-router setup in a terminal or set DECISIONS_API_KEY.";
const invalidSaved = "This saved API key is invalid. Run codex-router setup to replace it.";

export async function credential(
  root: string,
  store = macStore,
  env = process.env.DECISIONS_API_KEY,
) {
  if (env) return validate(env, invalidEnv);
  if (!store) throw new RouterError(missing);
  const key = (await readKey(store, projectAccount(root))) ?? (await readKey(store, shared));
  return validate(key, key === null ? missing : invalidSaved);
}

async function writeKey(store: Store, name: string, value: string | null) {
  try {
    if (value !== null) await store.set(name, value);
    else if (!(await store.delete(name))) throw Error();
  } catch {
    throw new RouterError("Could not update the key. Check macOS Keychain access.");
  }
}

export async function saveKey(value: string) {
  if (!macStore) throw new RouterError("Use DECISIONS_API_KEY outside macOS.");
  await writeKey(macStore, shared, validate(value, "Invalid API key."));
  return { saved: "macOS Keychain", service, name: shared };
}

const yes = ["y", "yes"];
const no = ["n", "no"];
const projectScope = ["1", "project"];
const sharedScope = ["2", "shared"];

type SetupOptions = {
  root?: string;
  env: string | undefined;
  store: Store | undefined;
  ask: typeof ask;
  send: Send;
};
type Change = { name: string; before: string | null; after: string | null };
type Selection = {
  key: string;
  source: "project" | "shared" | "DECISIONS_API_KEY";
  changes: Change[];
};
const cancelled = "Setup cancelled. No keys were changed.";

async function selectKey(
  store: Store,
  project: string | undefined,
  ask: SetupOptions["ask"],
): Promise<Selection> {
  const local = project ? await readKey(store, project) : null;
  let common = local === null ? await readKey(store, shared) : null;
  const current = local ?? common;
  let switchToShared = false;
  if (current !== null) {
    const answer = (
      await ask(
        local !== null
          ? "This project has its own API key."
          : project
            ? "Would you like to use the default API key for this project?"
            : "Keep the default API key saved in Keychain?",
        "Saved API key",
        local !== null
          ? [
              [yes, "Keep project key"],
              [no, "Enter a new key"],
              [["shared"], "Use default key"],
            ]
          : [
              [yes, project ? "Use default key" : "Keep default key"],
              [no, "Enter a new key"],
            ],
      )
    ).toLowerCase();
    if (!answer || yes.includes(answer))
      return {
        key: validate(current, invalidSaved),
        source: local !== null ? "project" : "shared",
        changes: [],
      };
    switchToShared = local !== null && answer === "shared";
    if (!switchToShared && !no.includes(answer)) throw new RouterError(cancelled);
  }

  const entered = switchToShared
    ? null
    : validate(
        await ask(
          (current === null
            ? "Codex Router uses OpenAI Decisions to choose a model for each task.\n" +
              "Create a key at https://platform.openai.com/api-keys\n"
            : !project
              ? "This will replace the default key for every project that uses it.\n"
              : "") + "Paste your OpenAI API key and press Return. Your key stays masked.",
          "API key",
        ),
        "The key is empty or invalid. No keys were changed.",
      );
  if (local !== null) common = await readKey(store, shared);
  if (switchToShared && common === null)
    throw new RouterError("No default key is saved. Run codex-router setup --shared to add one.");

  if (project && entered !== null) {
    const scope = (
      await ask(
        (local !== null ? "Choosing this project will replace its current key.\n" : "") +
          (common !== null
            ? "Changing the default key affects every project that uses it."
            : "Projects without their own key will use the default key."),
        "Projects",
        [
          [projectScope, "This project only"],
          [sharedScope, "Set as default"],
        ],
      )
    ).toLowerCase();
    if (projectScope.includes(scope))
      return {
        key: entered,
        source: "project",
        changes: [{ name: project, before: local, after: entered }],
      };
    if (!sharedScope.includes(scope)) throw new RouterError(cancelled);
  }

  const changes: Change[] = [];
  if (entered !== null) changes.push({ name: shared, before: common, after: entered });
  if (project && local !== null) {
    const answer = await ask(
      "This will remove the project's own key from Keychain. Continue?",
      "Switch to the default key",
      [
        [no, "Cancel"],
        [yes, "Use default key"],
      ],
    );
    if (!yes.includes(answer.toLowerCase())) throw new RouterError(cancelled);
    changes.push({ name: project, before: local, after: null });
  }
  return { key: entered ?? validate(common, invalidSaved), source: "shared", changes };
}

const changedKey = "The saved key changed during setup. Run setup again.";

// A newly created project key would take precedence over a verified default.
// Check even when the user chose to keep a key and there are no edits.
async function applyChanges(store: Store, { changes, key, source }: Selection, project?: string) {
  if (source === "shared" && project && !changes.some((change) => change.name === project)) {
    if ((await readKey(store, project)) !== null) throw new RouterError(changedKey);
  }
  if (!changes.length) {
    const account = source === "project" && project ? project : shared;
    if (validate(await readKey(store, account), changedKey) !== key)
      throw new RouterError(changedKey);
    return;
  }

  // Restore the previous default if deleting the project key fails.
  const applied: Change[] = [];
  try {
    for (const change of changes) {
      if (
        (change.after === null && (await readKey(store, shared)) !== key) ||
        (await readKey(store, change.name)) !== change.before
      )
        throw new RouterError(changedKey);
      await writeKey(store, change.name, change.after);
      applied.push(change);
    }
  } catch (error) {
    for (const change of applied.reverse()) {
      try {
        if ((await readKey(store, change.name)) !== change.after) throw Error();
        await writeKey(store, change.name, change.before);
      } catch {
        throw new RouterError(
          "Could not restore the default key. Check Keychain before routing more requests.",
        );
      }
    }
    throw error;
  }
}

export async function configure({ root, env, store, ask, send }: SetupOptions) {
  const project = root && !env ? projectAccount(root) : undefined;
  let selection: Selection;
  if (env) {
    selection = { key: validate(env, invalidEnv), source: "DECISIONS_API_KEY", changes: [] };
  } else {
    if (!store) throw new RouterError("Use DECISIONS_API_KEY outside macOS.");
    selection = await selectKey(store, project, ask);
  }
  const choice = (
    await ask(
      (env
        ? "DECISIONS_API_KEY takes priority. Unset it to use or change keys in Keychain.\n"
        : "") +
        "One request to OpenAI Decisions may use API credits.\n" +
        "Check your credits before choosing “Send test request”.",
      "Test your key (optional)",
      [
        [["skip"], "Skip test"],
        [["verify"], "Send test request"],
      ],
    )
  ).toLowerCase();
  if (choice && choice !== "verify" && choice !== "skip") throw new RouterError(cancelled);

  let verification: { latencyMs: number; inputTokens: number | null } | undefined;
  if (choice === "verify") {
    const { latencyMs, inputTokens } = await decide(
      "What is 2 + 2?",
      configSchema.parse({}),
      selection.key,
      undefined,
      send,
    );
    verification = { latencyMs, inputTokens };
  }
  if (store && selection.source !== "DECISIONS_API_KEY") {
    if (project && root && projectAccount(root) !== project)
      throw new RouterError("The project changed during setup. Run setup again.");
    await applyChanges(store, selection, project);
  }
  return {
    source: selection.source,
    saved: selection.changes.some((change) => change.after !== null),
    verified: Boolean(verification),
    verification,
  };
}

export function setupTarget(target?: string) {
  if (target === "--shared") return undefined;
  if (target === undefined) return findProjectRoot();
  if (!target || target.startsWith("-") || !existsSync(target))
    throw new RouterError("Choose a Git project or use codex-router setup --shared.");
  return projectRoot(target);
}

export async function setup(options: Omit<SetupOptions, "ask"> & { sharedOnly?: boolean }) {
  if (!process.stdin.isTTY || !process.stderr.isTTY)
    throw new RouterError("Run codex-router setup in an interactive terminal.");
  const { root, sharedOnly, env } = options;
  const { header, muted, success, next, accent, paragraph } = terminal(process.stderr);
  const write = (line: string) => process.stderr.write(line + "\n");
  write(header("Setup"));
  if (root) write("  Project  " + accent(JSON.stringify(root)));
  else if (!env) {
    if (sharedOnly)
      write(paragraph("Projects use the default API key unless you set a key for them."));
    else {
      write(paragraph("No Git project found here. You can set your default API key now."));
      write(paragraph("To use a key for just one project, run codex-router setup in its folder."));
    }
  }
  write(muted(paragraph("Use ↑/↓ or type a shortcut. Return confirms. Ctrl+C cancels.")));

  const result = await configure({ ...options, ask });
  write("");
  if (result.saved) write(success("API key saved in macOS Keychain."));
  if (result.source === "DECISIONS_API_KEY") write(success("Using DECISIONS_API_KEY."));
  else if (root)
    write(
      success(
        result.source === "project"
          ? "This project will use its own API key."
          : "This project will use the default API key.",
      ),
    );
  else if (!result.saved) write(success("Your default API key is unchanged."));
  if (result.verification) {
    const { latencyMs, inputTokens } = result.verification;
    write(
      success("Key verified") +
        muted(
          `  ${latencyMs} ms` + (inputTokens === null ? "" : `  ·  ${inputTokens} input tokens`),
        ),
    );
  } else write(muted("     Verification skipped."));
  if (!root) {
    write(
      "\n" +
        next("To enable routing, run " + accent("codex-router setup") + " in a Git project.") +
        "\n",
    );
    return;
  }
  if (
    existsSync(join(root, manifest)) ||
    process.execPath === join(root, "dist/codex-router") ||
    import.meta.dir === join(root, "src")
  )
    return;
  const answer = await ask(
    "Setup will add a hook, worker profiles and project instructions.\n" +
      "Once approved in Codex, the hook sends your prompts and any project notes you configure to OpenAI Decisions.\n" +
      "Would you like to enable routing in this project?",
    "Project routing",
    [
      [no, "Leave routing off"],
      [yes, "Enable routing"],
    ],
  );
  if (yes.includes(answer.toLowerCase())) return install(root);
  write("  Routing remains disabled.\n");
}

export function runSetup(target?: string) {
  return setup({
    root: setupTarget(target),
    sharedOnly: target === "--shared",
    env: process.env.DECISIONS_API_KEY,
    store: macStore,
    send: fetch,
  });
}
