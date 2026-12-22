import { existsSync, lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { configSchema, decide, estimatedStandardUsd, RouterError, type Send } from "./decision";
import { hash } from "./installation";
import { ask, chooseSettings, terminal } from "./terminal";
import {
  checkoutIdentity,
  interactiveInstall,
  projectPaths,
  projectRoot,
  findProjectRoot,
  status,
} from "./project";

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

async function readKey(store: Pick<Store, "get">, name: string) {
  try {
    return await store.get(name);
  } catch {
    throw new RouterError("Keychain unavailable. Check access or set DECISIONS_API_KEY.");
  }
}

const invalidEnv = "Invalid DECISIONS_API_KEY. Correct it or unset it.";
const missing = "Run codex-router setup in a terminal or set DECISIONS_API_KEY.";
const invalidSaved = "This saved API key is invalid. Run codex-router setup to replace it.";

async function resolveCredential(
  root: string,
  store: Pick<Store, "get"> | undefined = macStore,
  env = process.env.DECISIONS_API_KEY,
): Promise<Pick<Selection, "source" | "key">> {
  if (env) return { source: "DECISIONS_API_KEY", key: validate(env, invalidEnv) };
  if (!store) throw new RouterError(missing);
  const project = await readKey(store, projectAccount(root));
  if (project !== null) return { source: "project", key: validate(project, invalidSaved) };
  const key = await readKey(store, shared);
  return { source: "shared", key: validate(key, key === null ? missing : invalidSaved) };
}

export async function credential(...args: Parameters<typeof resolveCredential>) {
  return (await resolveCredential(...args)).key;
}

export async function credentialSource(...args: Parameters<typeof resolveCredential>) {
  return (await resolveCredential(...args)).source;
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
const keyGuide = [
  "Codex Router uses OpenAI Decisions to choose a worker for each prompt.",
  "Open https://platform.openai.com/api-keys",
  "Select your API project and click Create new secret key.",
  "Permissions → Restricted → Model capabilities → Decisions → Request",
  "Allow only POST /v1/decisions. Leave other permissions at None.",
  "Monthly spend limit → Set hard limit. Consider $1/month if available.",
  "Click Create secret key and copy it.",
].join("\n");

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
          (current !== null && !project
            ? "This will replace the default key for every project that uses it.\n"
            : "") +
            keyGuide +
            "\nPaste your OpenAI API key and press Return. Your key stays masked.",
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
        "OpenAI bills Decisions separately from your ChatGPT subscription.\n" +
        "Each routed prompt or retry makes one request. At the standard rate, " +
        `1,000 requests with 1,000 uncached input tokens each cost about $${estimatedStandardUsd(1_000_000).toFixed(2)}.\n` +
        "The optional test sends one sample request that may use API credits.\n" +
        "Check your credits before choosing “Send test request”.\n" +
        "https://platform.openai.com/settings/organization/billing/credit-grants",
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
  const { header, muted, success, accent, paragraph } = terminal(process.stderr);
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

  // Detect incomplete installs before any Keychain access or optional test.
  // Check again after the user has finished choosing the key.
  if (root) checkRouting(root);
  const identity = root && checkoutIdentity(projectPaths(root));
  function checkCheckout() {
    if (root && checkoutIdentity(projectPaths(root)) !== identity)
      throw new RouterError("The project changed during setup. Run setup again.");
  }
  const result = await configure({ ...options, ask });
  // Key changes have already taken effect, even if the user cancels routing.
  if (result.saved || result.verification) write("");
  if (result.saved) write(success("API key saved in macOS Keychain."));
  if (result.verification) {
    const { latencyMs, inputTokens } = result.verification;
    write(
      success("Key verified") +
        muted(
          `  ${latencyMs} ms` + (inputTokens === null ? "" : `  ·  ${inputTokens} input tokens`),
        ),
    );
    if (inputTokens !== null)
      write(
        paragraph(
          `Estimated test cost · $${estimatedStandardUsd(inputTokens).toFixed(7)} at the standard uncached rate`,
        ),
      );
    write(paragraph("Review actual API usage at https://platform.openai.com/usage"));
  }
  if (!root) return { setup: result, routing: "unchanged" as const };
  checkCheckout();
  const current = checkRouting(root);
  if (current.installed) return { setup: result, routing: "existing" as const, project: current };
  if (process.execPath === join(root, "dist/codex-router") || import.meta.dir === join(root, "src"))
    return { setup: result, root, routing: "source" as const };

  const answer = await ask(
    "Personal keeps routing files out of Git and leaves AGENTS.md unchanged.\n" +
      "Team adds instructions to AGENTS.md and creates files you can commit.\n" +
      "Once approved in Codex, the hook sends your prompts and any project notes you configure to OpenAI Decisions.\n" +
      "Would you like to enable routing in this project?",
    "Project routing",
    [
      [no, "Leave routing off"],
      [["p", "personal"], "Personal · This checkout only"],
      [["t", "team"], "Team · Review changes for Git"],
    ],
  );
  if (answer !== "p" && answer !== "t") return { setup: result, root, routing: "off" as const };
  checkCheckout();
  const installation = await interactiveInstall(
    root,
    answer === "p" ? "personal" : "team",
    chooseSettings,
  );
  if (!installation) return { setup: result, root, routing: "cancelled" as const };
  const installed = checkRouting(root);
  if (
    !installed.installed ||
    installed.mode !== installation.mode ||
    installed.root !== installation.root
  )
    throw new RouterError(
      "Installation changed during setup. Run codex-router doctor in the project.",
    );
  return {
    setup: result,
    routing: "installed" as const,
    project: { ...installation, ...installed },
  };
}

// Check the local installation without another credential lookup or API request.
function checkRouting(root: string) {
  try {
    return status(root);
  } catch (error) {
    const reason = error instanceof RouterError ? error.message : "Could not check the project.";
    throw new RouterError(`${reason} Run codex-router doctor in the project.`);
  }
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
