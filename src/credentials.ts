import { existsSync, lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { configSchema, decide, estimatedStandardUsd, RouterError, type Send } from "./decision";
import { hash, type InstallMode } from "./installation";
import { ask, chooseSettings, terminal } from "./terminal";
import { brewShortcut } from "./homebrew";
import {
  checkoutIdentity,
  installationOptions,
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
function routingGuide() {
  const cost = estimatedStandardUsd(1_000 * 1_000).toFixed(2);
  return [
    "Your ChatGPT plan covers the chat and workers.",
    "OpenAI bills the Decisions API separately.",
    "Each routed prompt uses one request. A retry adds one request.",
    `About $${cost} for 1,000 requests at 1,000 uncached input tokens each.`,
    "Decisions receives prompts, pasted text, project notes and any follow-up hint.",
    "The router excludes chat history, workspace files and image attachments.",
    "Keep secrets out of prompts and notes.",
  ].join("\n");
}
const keyGuide = [
  "Open https://platform.openai.com/api-keys",
  "Choose Create new secret key in the project with your API credits.",
  "Permissions → Restricted → Model capabilities → Decisions → Request",
  "Allow only POST /v1/decisions. Leave other permissions at None.",
  "Monthly spend limit → Set hard limit if available. Consider $1/month.",
  "Limits can take time to apply. Spending may exceed the limit.",
  "Select Create secret key and copy it.",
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
            ? "A default key is available for this project."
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
            "\nPaste your OpenAI API key and press Return. Input is masked.",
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
        "Keychain stores the key on this Mac.\n" +
          (local !== null ? "Choosing this project will replace its current key.\n" : "") +
          (common !== null
            ? "Changing the default key affects every project that uses it."
            : "Projects without their own key will use the default key.") +
          (current === null ? "\nFor a first try, choose This project only." : ""),
        "Where should this key be used?",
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
async function applyChanges(
  store: Store,
  { changes, key, source }: Selection,
  project: string | undefined,
  checkTarget: () => void,
) {
  if (source === "shared" && project && !changes.some((change) => change.name === project)) {
    if ((await readKey(store, project)) !== null) throw new RouterError(changedKey);
  }
  if (!changes.length) {
    const account = source === "project" && project ? project : shared;
    if (validate(await readKey(store, account), changedKey) !== key)
      throw new RouterError(changedKey);
    checkTarget();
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
      // The final read may have waited for a Keychain approval dialog.
      checkTarget();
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

export async function configure(
  { root, env, store, ask, send }: SetupOptions,
  recheck?: () => void,
) {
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
        "Skip to stay offline. Testing sends one sample request without project notes.\n" +
        "It starts no workers but can spend API credits. Check your balance first.\n" +
        "https://platform.openai.com/settings/organization/billing/credit-grants",
      "Test your key (optional)",
      [
        [["skip"], "Skip test"],
        [["verify"], "Send test request"],
      ],
    )
  ).toLowerCase();
  if (choice && choice !== "verify" && choice !== "skip") throw new RouterError(cancelled);

  function checkTarget() {
    recheck?.();
    if (project && root && projectAccount(root) !== project)
      throw new RouterError("The project changed during setup. Run setup again.");
  }
  let verification: { latencyMs: number; inputTokens: number | null } | undefined;
  if (choice === "verify") {
    checkTarget();
    const { latencyMs, inputTokens } = await decide(
      "What is 2 + 2?",
      configSchema.parse({}),
      selection.key,
      undefined,
      send,
    );
    verification = { latencyMs, inputTokens };
  }
  checkTarget();
  if (store && selection.source !== "DECISIONS_API_KEY") {
    await applyChanges(store, selection, project, checkTarget);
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
  if (!Bun.which("git"))
    throw new RouterError(
      "Install Git or add it to PATH. For default key setup only, use codex-router setup --shared.",
    );
  if (target === undefined) return findProjectRoot();
  if (!target || target.startsWith("-") || !existsSync(target))
    throw new RouterError("Choose a Git project or use codex-router setup --shared.");
  return projectRoot(target);
}

function requireSetupTerminal() {
  if (!process.stdin.isTTY || !process.stderr.isTTY)
    throw new RouterError("Run codex-router setup in an interactive terminal.");
}

export async function setup(options: Omit<SetupOptions, "ask"> & { sharedOnly?: boolean }) {
  requireSetupTerminal();
  const { root, sharedOnly, env } = options;
  const { header, bold, muted, success, accent, paragraph } = terminal(process.stderr);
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

  let identity: string | undefined;
  function checkCheckout() {
    if (root && checkoutIdentity(projectPaths(root)) !== identity)
      throw new RouterError("The project changed during setup. Run setup again.");
  }
  let initial: ReturnType<typeof inspectSetupProject>;
  try {
    identity = root && checkoutIdentity(projectPaths(root));
    if (
      root &&
      import.meta.dir.startsWith("/$bunfs/") &&
      brewShortcut(process.env.HOME ?? "", process.execPath, true)
    )
      write(paragraph("Homebrew hook shortcut ready at ~/.local/bin/codex-router."));
    initial = inspectSetupProject(root);
  } catch (error) {
    throw setupProblem(error, "No API keys were read or changed.", true);
  }
  for (const note of initial?.hookNotice ?? []) write(paragraph(note));
  if (initial?.conflict) {
    write(paragraph(initial.conflict));
    write(
      paragraph(
        initial.available.includes("personal")
          ? "Personal mode is available. You can also leave routing off."
          : "Only Team mode is available. It creates changes for Git. You can leave routing off.",
      ),
    );
  }
  let keyOnly = false;
  if (initial?.available.length) {
    write(success("Git checkout checked · Available modes · " + initial.available.join(", ")));
    const { beforeActivation } = await import("./readiness");
    keyOnly = !(await beforeActivation());
    recheck();
    if (keyOnly)
      write(paragraph("Key setup only. Run codex-router setup again when Codex is available."));
  }
  if (initial?.available.length && !keyOnly) {
    write("\n  " + bold("1 of 2 · Set up your API key"));
    write(paragraph("Routing is off. You'll choose whether to enable it next."));
  } else if (initial?.current.installed) {
    const mode = initial.current.mode === "personal" ? "Personal" : "Team";
    write(paragraph(`${mode} routing is already installed. Setup will leave it in place.`));
    if (initial.current.paused)
      write(paragraph("Routing will stay paused. The optional key test can still send a request."));
  }
  write("\n  " + bold("Costs and privacy"));
  write(paragraph(routingGuide()));
  write(muted(paragraph("Use ↑/↓ or type a shortcut. Return confirms. Ctrl+C cancels.")));
  // A checkout can change while waiting for input, Keychain or the API.
  function recheck() {
    checkCheckout();
    const latest = inspectSetupProject(root);
    if (
      (latest?.current.installed && latest.current.mode) !==
        (initial?.current.installed && initial.current.mode) ||
      latest?.hookNotice.join() !== initial?.hookNotice.join() ||
      latest?.available.join() !== initial?.available.join()
    )
      throw new RouterError("Routing options changed during setup.");
    return latest;
  }
  const result = await configure({ ...options, ask }, () => {
    try {
      recheck();
    } catch (error) {
      throw setupProblem(error, "No API keys were changed.");
    }
  });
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
  try {
    const latest = recheck();
    if (latest?.current.installed)
      return { setup: result, routing: "existing" as const, project: latest.current };
    if (!latest?.available.length) return { setup: result, root, routing: "source" as const };
    const { available } = latest;
    if (keyOnly) return { setup: result, root, available, routing: "keyOnly" as const };
    const choices: [string[], string][] = [[no, "Leave routing off"]];
    const descriptions: string[] = [];
    if (available.includes("personal")) {
      choices.push([["p", "personal"], "Enable Personal mode"]);
      descriptions.push(
        "Personal (recommended) keeps router files out of Git. No AGENTS.md edits.",
      );
    }
    if (available.includes("team")) {
      choices.push([["t", "team"], "Enable Team mode"]);
      descriptions.push("Team edits AGENTS.md and creates files you can share in Git.");
    }
    descriptions.push(
      available.length > 1
        ? "Your key stays private and works with either mode."
        : "Your key stays private.",
      "Once approved in Codex, the hook sends prompts and notes to Decisions.",
      "Select a mode to install the hook. The default leaves routing off.",
    );
    const answer = await ask(descriptions.join("\n"), "2 of 2 · Enable routing?", choices);
    if (answer !== "p" && answer !== "t")
      return { setup: result, root, available, routing: "off" as const };
    recheck();
    const installation = await interactiveInstall(
      root,
      answer === "p" ? "personal" : "team",
      chooseSettings,
    );
    if (!installation) return { setup: result, root, available, routing: "cancelled" as const };
    const installed = status(root);
    if (
      !installed.installed ||
      installed.mode !== installation.mode ||
      installed.root !== installation.root
    )
      throw new RouterError("Installation changed during setup.");
    return {
      setup: result,
      routing: "installed" as const,
      project: { ...installation, ...installed },
    };
  } catch (error) {
    const saved = result.saved
      ? `The ${result.source === "project" ? "project" : "default"} key remains saved in Keychain.`
      : "";
    throw setupProblem(error, saved);
  }
}

function inspectSetupProject(root?: string) {
  if (!root) return;
  const current = status(root);
  const source =
    process.execPath === join(root, "dist/codex-router") || import.meta.dir === join(root, "src");
  if (current.installed || source)
    return {
      current,
      available: [] as InstallMode[],
      conflict: undefined,
      hookNotice: current.installed ? current.hookNotice : [],
    };
  const modes = installationOptions(root);
  if (!modes.available.length)
    throw new RouterError(modes.conflict ?? "Neither installation mode is available.");
  return { current, ...modes };
}

function setupProblem(error: unknown, keyState: string, initial = false) {
  const reason = error instanceof RouterError ? error.message : "Could not finish project setup.";
  return new RouterError(
    [
      reason,
      keyState,
      "Run codex-router doctor to check this checkout.",
      initial && "To manage only the default key, run codex-router setup --shared.",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

export function runSetup(target?: string) {
  requireSetupTerminal();
  return setup({
    root: setupTarget(target),
    sharedOnly: target === "--shared",
    env: process.env.DECISIONS_API_KEY,
    store: macStore,
    send: fetch,
  });
}

// Address one saved item directly, even when invalid or shadowed by an override.
// Only the deletion closure retains the original value across confirmation.
export type RemovalStore = Pick<Store, "get" | "delete">;
export async function prepareKeyRemoval(
  root: string | undefined,
  store: RemovalStore | undefined = macStore,
) {
  if (!store) throw new RouterError("Saved API keys require macOS Keychain.");
  const identity = root && checkoutIdentity(projectPaths(root));
  const account = root ? projectAccount(root) : shared;
  const check = () => {
    if (
      root &&
      (checkoutIdentity(projectPaths(root)) !== identity || projectAccount(root) !== account)
    )
      throw new RouterError("The checkout changed. Run key removal again.");
  };
  const read = async () => {
    try {
      return await store.get(account);
    } catch {
      throw new RouterError("Cannot read the saved key. Check macOS Keychain access.");
    }
  };
  const previous = await read();
  check();
  if (previous === null) return;
  const verify = async () => {
    if ((await read()) !== previous)
      throw new RouterError("The saved key changed. Run key removal again.");
    check();
  };
  const forget = async (recheck: () => void) => {
    await verify();
    recheck();
    try {
      if (!(await store.delete(account))) throw Error();
    } catch {
      throw new RouterError("Could not remove the saved key. Check macOS Keychain access.");
    }
    if ((await read()) !== null)
      throw new RouterError("A key is still saved. Check macOS Keychain.");
  };
  return { verify, forget };
}
