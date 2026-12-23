import {
  accessSync,
  constants,
  existsSync,
  openSync,
  fchmodSync,
  closeSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  statSync,
  mkdirSync,
  mkdtempSync,
  rmdirSync,
  writeFileSync,
  unlinkSync,
  renameSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import { brewShortcut, checkBrewLink } from "./homebrew";
import { configSchema, RouterError, worker, workers, type RoutingConfig } from "./decision";
import {
  checkInlineHooks,
  checkJsonHooks,
  hasOrphanHook,
  addSubmission,
  changeObserver,
  withoutRouterHooks,
} from "./hooks";
import {
  agents,
  config,
  guidance,
  hash,
  hookFile,
  executionHookFile,
  executionDigest,
  inlineConfig,
  inlineExecutionConfig,
  inlineExecutionDigest,
  hooks,
  ignoreRules,
  type InstallMode,
  json,
  managedFiles,
  manifest,
  parseManifest,
  personalIgnore,
  personalSettings,
  settingsName,
  prefix,
  roleFile,
  settings,
  workerFile,
} from "./installation";
export { guidance } from "./installation";

// Ask Git once per submission. Linked worktrees have their own metadata directory.
export function findProject(path: string) {
  const cwd = realpathSync(path);
  const result = Bun.spawnSync(["git", "rev-parse", "--show-toplevel", "--absolute-git-dir"], {
    cwd,
    env: { ...process.env, LC_ALL: "C" },
    stderr: "pipe",
  });
  if (result.exitCode !== 0) {
    // Git uses exit 128 both outside repositories and for broken checkouts.
    // Even its ordinary "not a repository" error can mean damaged metadata.
    if (
      result.exitCode === 128 &&
      result.stderr
        .toString()
        .startsWith("fatal: not a git repository (or any of the parent directories): .git")
    ) {
      for (let dir = cwd; ; dir = dirname(dir)) {
        if (
          lstatSync(join(dir, ".git"), { throwIfNoEntry: false }) ||
          lstatSync(join(dir, manifest), { throwIfNoEntry: false })
        )
          break;
        if (dir === dirname(dir)) return undefined;
      }
    }
    throw new RouterError(
      "Cannot verify the Git checkout. Check .git and run git status before retrying.",
    );
  }
  const [root, gitDir, ...extra] = result.stdout.toString().replace(/\n$/, "").split("\n");
  if (!root || !gitDir || extra.length || !isAbsolute(root) || !isAbsolute(gitDir))
    throw new RouterError("Cannot identify the Git checkout and its metadata directory.");
  return { root: realpathSync(root), gitDir: realpathSync(gitDir) };
}
export function projectPaths(path = process.cwd()) {
  const project = findProject(path);
  if (!project) throw new RouterError("Choose a local Git project.");
  return project;
}
export type ProjectPaths = ReturnType<typeof projectPaths>;

// Paths alone survive a replacement checkout. A linked worktree also has a
// .git file whose target may be replaced independently of the worktree.
export function checkoutIdentity({ root, gitDir }: ProjectPaths) {
  const entry = join(root, ".git");
  const paths = new Set([root, entry, gitDir]);
  return JSON.stringify(
    [...paths].map((path) => {
      const stat = lstatSync(path, { bigint: true });
      if (stat.isSymbolicLink())
        throw new RouterError("Expected a checkout without symbolic links.");
      // Git can rewrite a worktree pointer without replacing its inode.
      // Check the binding to the original Git lookup, including relative paths.
      if (path === entry && stat.isFile()) {
        const pointer = /^gitdir: (.+?)[\r\n]*$/.exec(readFileSync(path, "utf8"))?.[1];
        if (!pointer || realpathSync(resolve(root, pointer)) !== gitDir)
          throw new RouterError("Git metadata changed. Check codex-router status and try again.");
      }
      return [path, String(stat.dev), String(stat.ino), String(stat.birthtimeNs)];
    }),
  );
}
export function findProjectRoot(path = process.cwd()) {
  return findProject(path)?.root;
}
export function projectRoot(path = process.cwd()) {
  return projectPaths(path).root;
}

export class MissingHomebrewShortcut extends RouterError {}

// The compiled CLI must not install a hook that would launch a different build.
// Source tools generate fixtures without relying on the developer's global CLI.
export function verifyShortcut(home = process.env.HOME ?? "") {
  const shortcut = join(home, ".local/bin/codex-router");
  if (!isAbsolute(shortcut) || !existsSync(shortcut)) {
    if (import.meta.dir.startsWith("/$bunfs/") && brewShortcut(home, process.execPath, false))
      throw new MissingHomebrewShortcut(
        "Missing Homebrew hook shortcut. Run codex-router setup here to create ~/.local/bin/codex-router.",
      );
    throw new RouterError("Missing or broken ~/.local/bin/codex-router.");
  }
  if (!statSync(shortcut).isFile())
    throw new RouterError("Expected a file at ~/.local/bin/codex-router.");
  try {
    accessSync(shortcut, constants.X_OK);
  } catch {
    throw new RouterError("Cannot execute ~/.local/bin/codex-router.");
  }
  const file = realpathSync(shortcut);
  // A link pinned to the current keg resolves correctly only until the next upgrade.
  checkBrewLink(home, file);
  if (import.meta.dir.startsWith("/$bunfs/") && file !== realpathSync(process.execPath))
    throw new RouterError("~/.local/bin/codex-router points to a different build.");
  return file;
}

function checkShortcut(action?: "plan" | "install") {
  if (!import.meta.dir.startsWith("/$bunfs/")) return;
  if (action && brewShortcut(process.env.HOME ?? "", process.execPath, action === "install"))
    return;
  try {
    verifyShortcut();
  } catch (error) {
    if (error instanceof RouterError) throw error;
    throw new RouterError(
      "Check ~/.local/bin/codex-router. For Homebrew, run codex-router setup here. Otherwise reinstall the CLI or relink the built checkout.",
    );
  }
}

function checked(root: string, name: string) {
  const target = join(root, name);
  let path = root;
  for (const part of name.split("/")) {
    path = join(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) throw new RouterError(`Refusing a symbolic link at ${name}.`);
    if (stat && path !== target && !stat.isDirectory())
      throw new RouterError(`Expected a directory while checking ${name}.`);
  }
  return path;
}
function read(root: string, name: string) {
  const path = checked(root, name);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile()) throw new RouterError(`Expected a regular file at ${name}.`);
  const bytes = readFileSync(path);
  const text = bytes.toString("utf8");
  if (!Buffer.from(text).equals(bytes)) throw new RouterError(`Invalid UTF-8 in ${name}.`);
  return text;
}
// Backups are generated locally and never included in the installation manifest.
const backupPrefix = "codex-router-settings-backup-";
function visibleMetadata({ root, gitDir }: ProjectPaths) {
  const local = relative(root, gitDir);
  return (
    local !== ".git" && !local.startsWith(".git/") && local !== ".." && !local.startsWith("../")
  );
}

export function metadataDirectory(project: ProjectPaths) {
  const { root, gitDir } = project;
  if (visibleMetadata(project))
    throw new RouterError(
      "Git metadata is inside the working tree. Move it outside the checkout before storing router data.",
    );
  if (lstatSync(join(root, ".git")).isSymbolicLink() || !lstatSync(gitDir).isDirectory())
    throw new RouterError("Expected a Git directory without symbolic links.");
  return gitDir;
}

// One private marker per checkout, even for Team installs. Never interpret
// unexpected contents as permission to resume sending prompts.
const pauseFile = "codex-router-paused";
const pauseText = "Codex Router paused\n";
export const resumeHint =
  "Routing is paused in this checkout. Run codex-router resume to restore routing.";

export function isPaused(project: ProjectPaths) {
  const stat = lstatSync(join(project.gitDir, pauseFile), { throwIfNoEntry: false });
  if (!stat) return false;
  if (
    !stat.isFile() ||
    stat.nlink !== 1 ||
    stat.size !== pauseText.length ||
    read(metadataDirectory(project), pauseFile) !== pauseText
  )
    throw new RouterError(
      "Invalid codex-router-paused file in Git metadata. Inspect it before routing.",
    );
  return true;
}

export function setPaused(target: string, paused: boolean) {
  const project = projectPaths(target);
  const initial = projectStatus(project);
  if (!initial.installed)
    throw new RouterError("Routing is not installed. Run codex-router setup first.");
  const changed = initial.paused !== paused;
  if (changed) {
    const identity = checkoutIdentity(project);
    apply(
      project,
      [[pauseFile, paused ? null : pauseText, paused ? pauseText : null, 0o600]],
      () => {
        const current = projectPaths(target);
        if (checkoutIdentity(current) !== identity || isPaused(current) !== paused)
          throw new RouterError("The checkout changed. Check codex-router status.");
      },
    );
  }
  return { root: project.root, mode: initial.mode, paused, changed };
}

function fileRoot(project: ProjectPaths, name: string) {
  return name === pauseFile || name === personalSettings || name.startsWith(backupPrefix)
    ? metadataDirectory(project)
    : project.root;
}
function settingsPath(project: ProjectPaths, mode: InstallMode) {
  const name = settingsName(mode);
  return join(fileRoot(project, name), name);
}
function checkoutFiles(names: string[]) {
  return names.filter((name) => name !== personalSettings);
}

// Save permission bits for rollback, including files that are deleted and recreated.
type Edit = [string, string | null, string | null, number?];
function replace(
  project: ProjectPaths,
  [name, old, next, restoreMode]: Edit,
  optOutStage?: string,
): Edit {
  const root = fileRoot(project, name);
  const path = checked(root, name);
  if (read(root, name) !== old) throw new RouterError(`${name} changed. Stopping.`);
  const mode = old === null ? undefined : lstatSync(path).mode & 0o777;
  const undo: Edit = [name, next, old, mode];
  if (next === null) {
    unlinkSync(path);
    return undo;
  }
  mkdirSync(dirname(path), { recursive: true });
  // A crash before rename must never leave a stageable copy of project notes.
  const staging =
    name === settings && old !== null
      ? join(optOutStage ?? metadataDirectory(project), "codex-router-team.json")
      : path;
  const output = old === null ? path : staging + ".tmp-" + crypto.randomUUID();
  const permissions = restoreMode ?? mode;
  const fd = openSync(
    output,
    "wx",
    permissions === undefined && name !== personalSettings ? 0o666 : 0o600,
  );
  try {
    try {
      writeFileSync(fd, next);
      // Creation alone would drop bits masked by the current process umask.
      if (permissions !== undefined) fchmodSync(fd, permissions);
    } finally {
      closeSync(fd);
    }
    if (output !== path) renameSync(output, path);
  } catch (error) {
    unlinkSync(output);
    throw error;
  }
  return undo;
}
function apply(project: ProjectPaths, changes: Edit[], verify?: () => void, optOutStage?: string) {
  const done: Edit[] = [];
  try {
    for (const edit of changes) {
      if (edit[1] !== edit[2]) done.push(replace(project, edit, optOutStage));
    }
    for (const [name, , after] of changes) {
      if (read(fileRoot(project, name), name) !== after)
        throw new RouterError(`Could not verify ${name}.`);
    }
    verify?.();
  } catch (error) {
    let incomplete = false;
    for (const edit of done.reverse()) {
      if (incomplete && edit[0].startsWith(backupPrefix)) continue;
      try {
        replace(project, edit, optOutStage);
      } catch {
        incomplete = true;
      }
    }
    if (incomplete)
      throw new RouterError(
        "Rollback incomplete. Inspect .codex, AGENTS.md and router settings before retrying.",
      );
    throw error;
  }
}

const projectSchema = z.object({
  model: z.unknown().optional(),
  model_reasoning_effort: z.unknown().optional(),
  features: z
    .object({ hooks: z.boolean().optional(), multi_agent: z.boolean().optional() })
    .optional(),
  project_doc_max_bytes: z.int().nonnegative().optional(),
  hooks: z.unknown().optional(),
  agents: z.looseObject({ enabled: z.boolean().optional() }).optional(),
});

// User defaults can be overridden by project or session settings. Local checks
// report the names of disabled switches as advice.
export function disabledUserFeatures(home: string, codexHome?: string) {
  if (
    codexHome &&
    (!isAbsolute(codexHome) || lstatSync(codexHome, { throwIfNoEntry: false })?.isSymbolicLink())
  )
    throw new RouterError("Check CODEX_HOME.");
  const raw = codexHome ? read(codexHome, "config.toml") : read(home, config);
  if (raw === null) return [];
  const { features, agents } = projectSchema
    .pick({ features: true, agents: true })
    .parse(Bun.TOML.parse(raw));
  const disabled: string[] = [];
  if (features?.hooks === false) disabled.push("features.hooks");
  if (features?.multi_agent === false) disabled.push("features.multi_agent");
  if (agents?.enabled === false) disabled.push("agents.enabled");
  return disabled;
}

function checkAgentNames(root: string) {
  const dir = checked(root, ".codex/agents");
  if (!existsSync(dir)) return;
  if (!lstatSync(dir).isDirectory())
    throw new RouterError("Expected a directory at .codex/agents.");
  for (const file of readdirSync(dir)) {
    const path = `.codex/agents/${file}`;
    if (!file.endsWith(".toml") || workers.some((w) => roleFile(w.name) === path)) continue;
    let name: string | undefined;
    try {
      const raw = read(root, path);
      if (raw === null) continue;
      name = z.object({ name: z.string().optional() }).parse(Bun.TOML.parse(raw)).name;
    } catch {
      throw new RouterError("Cannot check agent names. Review TOML files in .codex/agents.");
    }
    if (workers.some((w) => w.name === name))
      throw new RouterError(`Another project agent uses the name ${name}.`);
  }
}

function checkCompatibility(
  root: string,
  prior: string | null,
  instructions: string,
  inline = false,
) {
  if (read(root, "AGENTS.override.md") !== null)
    throw new RouterError("Resolve the existing AGENTS.override.md before routing.");
  let parsed: z.infer<typeof projectSchema>;
  try {
    parsed = projectSchema.parse(Bun.TOML.parse(prior ?? ""));
  } catch {
    throw new RouterError("Invalid .codex/config.toml. Check project settings.");
  }
  for (const feature of ["hooks", "multi_agent"] as const) {
    if (parsed.features?.[feature] === false)
      throw new RouterError(`Routing requires features.${feature}. Check .codex/config.toml.`);
  }
  const promptHook = !inline && checkInlineHooks(parsed.hooks);
  if (parsed.agents?.enabled === false)
    throw new RouterError("Routing requires agents.enabled. Check .codex/config.toml.");
  if (workers.some((w) => Object.hasOwn(parsed.agents ?? {}, w.name)))
    throw new RouterError("Conflicting router agent name in .codex/config.toml.");
  checkAgentNames(root);
  const limit = parsed.project_doc_max_bytes ?? 32768;
  if (Buffer.byteLength(instructions) > limit)
    throw new RouterError(
      `AGENTS.md with routing exceeds the ${limit}-byte project instruction limit.`,
    );
  return {
    solLow: parsed.model === "gpt-6.2-sol" && parsed.model_reasoning_effort === "low",
    promptHook,
    hasInline: !inline && parsed.hooks !== undefined,
  };
}

const hasMarker = (text: string) => /codex-router:(start|end)/.test(text);
function withoutGuidance(text: string | null, created: boolean) {
  const marker = created ? guidance + "\n" : prefix;
  if (text?.includes(marker)) {
    const rest = text.replace(marker, "");
    if (!hasMarker(rest)) return rest;
  }
  throw new RouterError("Missing, changed or duplicate coordinator instructions in AGENTS.md.");
}

// Ignore rules never hide index entries. Check HEAD deletions too, so a deleted
// team file cannot silently turn into personal configuration on the next reset.
function checkUntracked(root: string, names: string[]) {
  for (const args of [
    ["ls-files", "--cached"],
    ["diff", "--cached", "--name-only", "--no-renames"],
  ]) {
    const result = Bun.spawnSync(["git", ...args, "-z", "--", ...names], { cwd: root });
    if (result.exitCode !== 0) throw new RouterError("Could not check the Git index.");
    if (result.stdout.length)
      throw new RouterError(
        "Personal routing files are tracked or staged. Review git status before continuing.",
      );
  }
}

function ignoredFiles(root: string, names: string[], verbose = false) {
  const result = Bun.spawnSync(
    ["git", "check-ignore", "-z", "--stdin", ...(verbose ? ["-v"] : [])],
    {
      cwd: root,
      stdin: Buffer.from(names.join("\0") + "\0"),
    },
  );
  if (result.exitCode !== 0 && result.exitCode !== 1)
    throw new RouterError("Could not check Git ignore rules.");
  return result.stdout.toString().split("\0").filter(Boolean);
}

function checkIgnored(root: string, names: string[]) {
  const ignored = new Set(ignoredFiles(root, names));
  const visible = names.find((name) => !ignored.has(name));
  if (visible)
    throw new RouterError(
      `Personal routing requires Git to ignore ${visible}. Check Git ignore rules and the index.`,
    );
}

// A more deeply nested rule can override the proposed .codex/.gitignore.
function checkWorkerIgnores(root: string) {
  const file = ".codex/agents/.gitignore";
  if (read(root, file) === null) return;
  const fields = ignoredFiles(
    root,
    workers.map((w) => roleFile(w.name)),
    true,
  );
  for (let i = 0; i + 3 < fields.length; i += 4) {
    if (fields[i] === file && fields[i + 2]?.startsWith("!"))
      throw new RouterError(`A rule in ${file} would expose a personal worker in Git.`);
  }
}

export type SettingsAction = "reuse" | "reset";

function planInstall(target: string, mode: InstallMode, action?: SettingsAction) {
  const project = projectPaths(target);
  const { root } = project;
  if (root !== realpathSync(resolve(target)))
    throw new RouterError("Run init at the repository root.");
  if (read(root, manifest) !== null)
    throw new RouterError("Router already installed. Use status or remove first.");
  const existing = read(root, agents);
  if (hasMarker(existing ?? "")) throw new RouterError("Existing coordinator instructions found.");
  const prior = read(root, config);
  const personal = mode === "personal";
  const instructions = personal ? "" : existing === null ? guidance + "\n" : existing + prefix;
  const projectConfig = checkCompatibility(root, prior, instructions);
  checkShortcut("plan");
  const original = read(root, hooks);
  const existingPrompt = checkJsonHooks(original);
  const inline = personal && original !== null;
  if (inline && prior !== null)
    throw new RouterError(
      "Both .codex/hooks.json and .codex/config.toml exist. Personal mode leaves both files untouched.",
    );
  const shared = !personal && original !== null;
  const hookNotice = hookNotes(project, projectConfig, existingPrompt, inline, shared);
  const paused = isPaused(project);
  if (paused) hookNotice.push(resumeHint);
  const files = managedFiles(prior === null, mode, inline);
  const key = settingsName(mode);
  const saved = read(fileRoot(project, key), key);
  const previous = saved === null ? undefined : parseSettings(saved, key);
  if (!previous && action)
    throw new RouterError(`No existing ${mode} settings. Run init without --${action}-settings.`);
  const edits: Edit[] = [];
  for (const [name, content] of files) {
    if (name === key) {
      edits.push([name, saved, action === "reset" ? content : (saved ?? content)]);
    } else if (name === hooks) {
      edits.push([name, original, original === null ? content : addSubmission(original)]);
    } else {
      if (read(fileRoot(project, name), name) !== null)
        throw new RouterError(`Existing ${name} would be overwritten. No project files changed.`);
      edits.push([name, null, content]);
    }
  }
  // Only default content belongs in the manifest, even when reusing custom notes.
  const info = {
    version: 1,
    ...(personal ? { mode } : { createdAgentsFile: existing === null }),
    ...(shared && { sharedHooks: true }),
    ...(action === "reuse" && { reusedSettings: true }),
    files: Object.fromEntries([...files].map(([n, s]) => [n, hash(s)])),
  };
  if (personal) {
    const rules = read(root, personalIgnore);
    if (rules !== null)
      throw new RouterError(
        "Personal routing needs its own .codex/.gitignore. Existing rules were left untouched.",
      );
    const managed = checkoutFiles([...files.keys(), manifest]);
    checkUntracked(root, [personalIgnore, ...managed]);
    checkWorkerIgnores(root);
    edits.unshift([personalIgnore, rules, ignoreRules(managed)]);
  } else {
    edits.push([agents, existing, instructions]);
  }
  edits.push([manifest, null, json(info)]);
  const names = checkoutFiles(edits.map(([name]) => name));
  const ignored = personal ? [] : ignoredFiles(root, names);
  let backupPath: string | undefined;
  if (saved !== null && action === "reset") {
    const backup = `${backupPrefix}${mode}-${crypto.randomUUID()}.json`;
    backupPath = join(metadataDirectory(project), backup);
    edits.unshift([backup, null, saved, 0o600]);
  }
  return {
    project,
    mode,
    paused,
    edits,
    createConfig: prior === null,
    hookNotice,
    names,
    ignored,
    saved,
    previous,
    action,
    backupPath,
  };
}

export function preflight(target: string, mode: InstallMode = "team", action?: SettingsAction) {
  const { project, edits, ignored, saved, hookNotice } = planInstall(target, mode, action);
  // Check existing parents without creating directories or probe files.
  const checkedDirs = new Set<string>();
  for (const [name, before, after] of edits) {
    if (before === after) continue;
    const base = fileRoot(project, name);
    let dir = dirname(join(base, name));
    while (dir !== base && !existsSync(dir)) dir = dirname(dir);
    if (checkedDirs.has(dir)) continue;
    try {
      accessSync(dir, constants.W_OK | constants.X_OK);
    } catch {
      throw new RouterError(
        `Cannot write ${name}. Check directory permissions or use a writable checkout.`,
      );
    }
    checkedDirs.add(dir);
  }
  const files = edits
    .filter(([, before, after]) => before !== after)
    .map(([name]) =>
      fileRoot(project, name) === project.root ? name : join(project.gitDir, name),
    );
  return {
    root: project.root,
    mode,
    canInstall: true,
    hookNotice,
    files,
    ignoredTeamFiles: ignored,
    settingsAction: saved === null ? undefined : (action ?? ("choose" as const)),
  };
}

// For uninstalled checkouts only. Keep the plan and any prior settings private.
export function installationOptions(root: string) {
  const available: InstallMode[] = [];
  const hookNotices = new Set<string>();
  function check(mode: InstallMode) {
    try {
      const { hookNotice } = preflight(root, mode);
      for (const note of hookNotice) hookNotices.add(note);
      available.push(mode);
    } catch (error) {
      return error instanceof RouterError
        ? error.message
        : "Cannot check project files. Review permissions and Git access.";
    }
  }
  const personal = check("personal");
  const team = check("team");
  const conflict =
    personal === team
      ? personal
      : [personal && `Personal unavailable. ${personal}`, team && `Team unavailable. ${team}`]
          .filter(Boolean)
          .join(" ");
  return { available, conflict, hookNotice: [...hookNotices] };
}

function commitInstall(plan: ReturnType<typeof planInstall>) {
  const { project, mode, edits, createConfig, names, ignored, action, backupPath, saved } = plan;
  if (saved !== null && !action)
    throw new RouterError(
      `Existing ${mode} settings found. Run init in a terminal, add --reuse-settings to keep them, or add --reset-settings to back them up and start fresh.`,
    );
  const { root } = project;
  checkShortcut("install");
  apply(project, edits, () => {
    if (mode === "personal") checkIgnored(root, names);
    const current = installationInfo(root);
    if (!current) throw new RouterError("Missing installation manifest.");
    const checkedConfig = checkProjectConfig(root, current, checkInstructions(root, current));
    const prompt = checkHook(root, current);
    const notes = hookAdvice(project, checkedConfig, prompt, current);
    if (isPaused(project)) notes.push(resumeHint);
    if (notes.join() !== plan.hookNotice.join())
      throw new RouterError("Project hooks changed. Run setup or init again.");
  });
  return {
    root,
    mode,
    paused: plan.paused,
    settingsPath: settingsPath(project, mode),
    settingsAction: action,
    backupPath,
    ignoredTeamFiles: ignored,
    workers: workers.length,
    hookNotice: plan.hookNotice,
    coordinator: createConfig
      ? "Sol Low default"
      : "Existing config preserved. Select Sol Low in Codex.",
    next: plan.paused
      ? resumeHint
      : "Run codex-router verify in the project to check hook approval and your first routed prompt.",
  };
}

export function install(target: string, mode: InstallMode = "team", action?: SettingsAction) {
  return commitInstall(planInstall(target, mode, action));
}

export async function interactiveInstall(
  target: string,
  mode: InstallMode,
  choose: typeof import("./terminal").chooseSettings,
) {
  const plan = planInstall(target, mode);
  if (!plan.previous) return commitInstall(plan);
  const identity = checkoutIdentity(plan.project);
  const { history, followUps, context, directoryContexts } = plan.previous;
  const action = await choose(mode, {
    history,
    followUps,
    hasNotes: Boolean(context || Object.keys(directoryContexts).length),
  });
  if (!action) return;
  const next = planInstall(target, mode, action);
  if (
    checkoutIdentity(next.project) !== identity ||
    next.saved !== plan.saved ||
    next.hookNotice.join() !== plan.hookNotice.join()
  )
    throw new RouterError("The checkout or settings changed. Run setup or init again.");
  return commitInstall(next);
}

function removalPlan(target: string) {
  const project = projectPaths(target);
  const { root } = project;
  if (root !== realpathSync(target)) throw new RouterError("Run remove at the repository root.");
  const raw = read(root, manifest);
  if (raw === null) throw new RouterError("Router manifest missing. No files changed.");
  const info = parseManifest(raw);
  const edits: Edit[] = [];
  let retainedEditedSettings = false;
  for (const [name, digest] of Object.entries(info.files)) {
    const content = read(fileRoot(project, name), name);
    if (name === hooks && sharesJson(info)) {
      if (content === null)
        throw new RouterError("Missing shared .codex/hooks.json. Restore it before removing.");
      edits.push([name, content, withoutRouterHooks(content, observesExecution(info)).base]);
      continue;
    }
    const changed = content !== null && hash(content) !== digest;
    if (content !== null && name === settingsName(info.mode) && (info.reusedSettings || changed)) {
      retainedEditedSettings = true;
      continue;
    }
    if (changed) {
      throw new RouterError(
        `${name} was edited. Restore or move it before removing. No files changed.`,
      );
    }
    edits.push([name, content, null]);
  }
  edits.push([manifest, raw, null]);
  if (info.mode === "personal") {
    const names = checkoutFiles([...Object.keys(info.files), manifest]);
    checkUntracked(root, [personalIgnore, ...names]);
    const rules = read(root, personalIgnore);
    if (rules !== null && rules !== ignoreRules(names))
      throw new RouterError("Edited .codex/.gitignore. Restore or move it before removing.");
    edits.push([personalIgnore, rules, null]);
  } else {
    const before = read(root, agents);
    const after = withoutGuidance(before, info.createdAgentsFile);
    edits.push([agents, before, info.createdAgentsFile && !after ? null : after]);
  }
  if (isPaused(project)) edits.push([pauseFile, pauseText, null]);
  return {
    project,
    edits,
    mode: info.mode,
    retainedEditedSettings,
    settingsPath: settingsPath(project, info.mode),
  };
}

// Rebuild the plan after interactive confirmation, including the Git index checks.
// Keep file contents and notes out of the preview and the command result.
export function previewRemoval(target: string) {
  const { edits, mode, retainedEditedSettings, settingsPath } = removalPlan(target);
  return {
    mode,
    retainedSettings: retainedEditedSettings ? settingsPath : undefined,
    revision: hash(JSON.stringify(edits)),
  };
}

export function remove(target: string, revision?: string) {
  const { project, edits, ...result } = removalPlan(target);
  if (revision !== undefined && hash(JSON.stringify(edits)) !== revision)
    throw new RouterError("The project files changed. Run uninstall again.");
  apply(project, edits);
  return { removed: true, ...result };
}

function parseSettings(data: string | null, name: string) {
  if (!data) throw new RouterError(`Missing or empty ${name}. Restore the project settings.`);
  try {
    return configSchema.parse(JSON.parse(data));
  } catch {
    throw new RouterError(
      `Invalid ${name}. Check context, directoryContexts, followUps, showRoute, history and timeoutMs.`,
    );
  }
}

export function configuration(project: ProjectPaths, mode: InstallMode) {
  const name = settingsName(mode);
  return parseSettings(read(fileRoot(project, name), name), name);
}

export function setHistory(target: string, enabled: boolean) {
  const project = projectPaths(target);
  const initial = projectStatus(project);
  if (!initial.installed)
    throw new RouterError("Run codex-router setup in this project before configuring history.");
  const { mode } = initial;
  const name = settingsName(mode);
  const before = read(fileRoot(project, name), name);
  if (!before) throw new RouterError(`Missing ${name}.`);
  const cfg = parseSettings(before, name);
  if (enabled) metadataDirectory(project);
  if (cfg.history === enabled) return { history: enabled, mode, changed: false };
  // The schema only permits boolean values at the top level. Preserve the
  // spelling, whitespace and ordering of every other setting, including notes.
  const matches = [...before.matchAll(/("(?:[a-z]|\\u[0-9a-f]{4})+")\s*:\s*(true|false)/gi)].filter(
    (match) => match[1] && JSON.parse(match[1]) === "history",
  );
  let after: string;
  if (!Object.hasOwn(JSON.parse(before), "history")) {
    const gap = before.match(/^\s*\{(\s*)/)?.[1] ?? "";
    const comma = /^\s*\{\s*\}/.test(before) ? "" : ",";
    after = before.replace("{", `{${gap}"history": true${comma}`);
  } else if (matches.length === 1 && matches[0]?.[2] === String(cfg.history)) {
    const match = matches[0];
    const end = match.index + match[0].length;
    after = before.slice(0, end - String(cfg.history).length) + String(enabled) + before.slice(end);
  } else {
    throw new RouterError('Use one "history" field in the router settings.');
  }
  if (parseSettings(after, name).history !== enabled)
    throw new RouterError("Check the history field in the router settings.");
  const verify = () => {
    const current = projectStatus(project);
    if (!current.installed || current.mode !== mode || current.history !== enabled)
      throw new RouterError("Installation changed while setting history.");
  };
  // A Team checkout can inherit history:true from Git even when its separate
  // Git directory is stageable. Allow only opt-out via a private external stage.
  if (!enabled && mode === "team" && visibleMetadata(project)) {
    const base = realpathSync(tmpdir());
    const local = relative(project.root, base);
    if (
      (local !== ".." && !local.startsWith("../")) ||
      statSync(base).dev !== statSync(join(project.root, name)).dev
    )
      throw new RouterError(
        "Cannot safely stage this change. Set history to false in .codex/router.json.",
      );
    const stage = mkdtempSync(join(base, "codex-router-opt-out-"));
    try {
      apply(project, [[name, before, after]], verify, stage);
    } finally {
      rmdirSync(stage);
    }
  } else apply(project, [[name, before, after]], verify);
  return { history: enabled, mode, changed: true };
}

// Match only explicitly configured directory boundaries. Never include a path in API input.
export function routingConfig(
  project: ProjectPaths,
  cwd: string,
  purpose: "live" | "hook" | "preview" = "live",
): RoutingConfig & { mode: InstallMode; paused: boolean } {
  const { root } = project;
  const raw = read(root, manifest);
  if (raw === null)
    throw new RouterError(
      "Router is not installed. Run codex-router status and review the project hook.",
    );
  const { cfg: settings } = installedConfig(project, parseManifest(raw));
  const paused = isPaused(project);
  if (paused && purpose === "live") throw new RouterError(resumeHint);
  const cfg = { ...settings, paused };
  const paths = Object.keys(cfg.directoryContexts);
  if (!paths.length) return cfg;
  const dir = relative(realpathSync(root), realpathSync(cwd));
  let match = "";
  for (const path of paths) {
    if (path.length > match.length && (dir === path || dir.startsWith(path + "/"))) match = path;
  }
  if (match) cfg.context = [cfg.context, cfg.directoryContexts[match]].filter(Boolean).join("\n");
  return cfg;
}

export function checkWorker(root: string, name: string) {
  const role = worker(name);
  if (read(root, roleFile(name)) !== workerFile(role))
    throw new RouterError(`Missing or inconsistent worker ${name}.`);
}

type Installation = ReturnType<typeof parseManifest>;

export function checkInstructions(root: string, info: Installation) {
  const instructions = read(root, agents);
  if (info.mode === "personal") {
    if (hasMarker(instructions ?? ""))
      throw new RouterError("Conflicting coordinator instructions in AGENTS.md.");
    if (
      read(root, personalIgnore) !==
      ignoreRules(checkoutFiles([...Object.keys(info.files), manifest]))
    )
      throw new RouterError(
        "Missing or edited personal .codex/.gitignore. Restore the original rules.",
      );
  } else {
    withoutGuidance(instructions, info.createdAgentsFile);
  }
  return info.mode === "personal" ? "" : (instructions ?? "");
}

export function checkProjectConfig(root: string, info: Installation, instructions: string) {
  const prior = read(root, config);
  if (info.files[config] && (prior === null || hash(prior) !== info.files[config]))
    throw new RouterError("Missing or edited managed .codex/config.toml.");
  return checkCompatibility(root, prior, instructions, usesInline(info));
}

function usesInline(info: Installation) {
  return !(hooks in info.files);
}
function sharesJson(info: Installation) {
  return info.mode === "team" && info.sharedHooks === true;
}

export function hookAdvice(
  project: ProjectPaths,
  projectConfig: ReturnType<typeof checkCompatibility>,
  prompt: boolean,
  info: Installation,
) {
  return hookNotes(project, projectConfig, prompt, usesInline(info), sharesJson(info));
}
function hookNotes(
  project: ProjectPaths,
  projectConfig: ReturnType<typeof checkCompatibility>,
  prompt: boolean,
  inline: boolean,
  shared: boolean,
) {
  const notes: string[] = [];
  // A separate Git directory alone does not make this a linked worktree.
  if (existsSync(join(project.gitDir, "commondir")))
    notes.push(
      "Linked worktree. Codex may load hooks from the main checkout and skip local hooks. Check the source paths in /hooks before sending prompts.",
    );
  if (shared)
    notes.push("Team mode shares .codex/hooks.json. Review the added router group in Git.");
  if (inline)
    notes.push(
      "Personal mode keeps hooks.json intact and puts router hooks in a new local .codex/config.toml.",
    );
  if (inline || projectConfig.hasInline)
    notes.push(
      "Codex may warn that it loads hooks from both project files. Review both in /hooks.",
    );
  if (prompt || projectConfig.promptHook)
    notes.push(
      "Prompt hooks run concurrently. Even if another hook blocks a prompt, Decisions may already have received it and used API credits.",
    );
  return notes;
}

export function observesExecution(info: Installation) {
  return hooks in info.files
    ? info.files[hooks] === executionDigest
    : info.files[config] === inlineExecutionDigest;
}

function template(inline: boolean, execution: boolean) {
  if (inline) return execution ? inlineExecutionConfig : inlineConfig;
  return execution ? executionHookFile : hookFile;
}

export function checkHook(root: string, info: Installation) {
  const execution = observesExecution(info);
  const raw = read(root, hooks);
  if (usesInline(info)) {
    if (read(root, config) !== template(true, execution))
      throw new RouterError("Missing or edited router hooks in .codex/config.toml.");
    return checkJsonHooks(raw);
  }
  if (sharesJson(info)) {
    if (raw === null) throw new RouterError("Missing .codex/hooks.json.");
    return withoutRouterHooks(raw, execution).prompt;
  }
  if (raw !== template(false, execution))
    throw new RouterError(
      "Missing or inconsistent UserPromptSubmit or execution hook in .codex/hooks.json.",
    );
  return false;
}

export function setExecution(target: string, enabled: boolean) {
  const project = projectPaths(target);
  const initial = projectStatus(project);
  if (!initial.installed)
    throw new RouterError("Run codex-router setup before configuring execution tracking.");
  if (enabled && !initial.history)
    throw new RouterError("Run codex-router history on first, then codex-router execution on.");
  if (enabled) metadataDirectory(project);
  const changed = initial.execution !== enabled;
  if (changed) {
    const raw = read(project.root, manifest);
    if (!raw) throw new RouterError("Missing installation manifest.");
    const info = parseManifest(raw);
    const inline = usesInline(info);
    const before = template(inline, initial.execution);
    const after = template(inline, enabled);
    const edit: Edit = [inline ? config : hooks, before, after];
    if (sharesJson(info)) {
      const current = read(project.root, hooks);
      if (current === null) throw new RouterError("Missing .codex/hooks.json.");
      edit[1] = current;
      edit[2] = changeObserver(current, enabled);
    }
    // Replace just the known digest, preserving the original manifest formatting.
    const updated = raw.replace(hash(before), hash(after));
    if (
      observesExecution(info) !== initial.execution ||
      observesExecution(parseManifest(updated)) !== enabled
    )
      throw new RouterError("Cannot safely update the router manifest.");
    apply(project, [edit, [manifest, raw, updated]], () => {
      const current = projectStatus(project);
      if (
        !current.installed ||
        current.mode !== initial.mode ||
        current.execution !== enabled ||
        (enabled && !current.history)
      )
        throw new RouterError("Installation changed while configuring execution tracking.");
    });
  }
  return { execution: enabled, changed, mode: initial.mode };
}

// Callers already resolved the Git root. An edited router.json can outlive removal.
function installedConfig(project: ProjectPaths, info: Installation) {
  const { root } = project;
  const cfg = configuration(project, info.mode);
  const projectConfig = checkProjectConfig(root, info, checkInstructions(root, info));
  for (const w of workers) checkWorker(root, w.name);
  const prompt = checkHook(root, info);
  checkShortcut();
  return { cfg: { ...cfg, mode: info.mode }, projectConfig, prompt };
}

export function installationInfo(root: string) {
  const raw = read(root, manifest);
  if (raw === null) {
    if (
      hasMarker(read(root, agents) ?? "") ||
      workers.some((w) => read(root, roleFile(w.name)) !== null) ||
      hasOrphanHook(read(root, hooks), read(root, config))
    )
      throw new RouterError(
        "Router files found without .codex/router-install.json. Restore the original manifest.",
      );
    return undefined;
  }
  return parseManifest(raw);
}

export function checkVisibility(root: string, info: Installation) {
  const names = checkoutFiles([...Object.keys(info.files), manifest]);
  if (info.mode === "personal") {
    names.push(personalIgnore);
    checkUntracked(root, names);
    checkIgnored(root, names);
    return [];
  }
  return ignoredFiles(root, [...names, agents]);
}

export function status(target: string) {
  return projectStatus(projectPaths(target));
}
export function projectStatus(project: ProjectPaths) {
  return readStatus(project).local;
}

// Bind confirmations to the exact settings used to build the public status.
// Neither the settings nor this private revision belongs in CLI results.
export function projectSnapshot(project: ProjectPaths) {
  const identity = checkoutIdentity(project);
  const { local, cfg } = readStatus(project);
  return { local, revision: hash(JSON.stringify([identity, local, cfg])) };
}

function readStatus(project: ProjectPaths) {
  const { root } = project;
  const info = installationInfo(root);
  if (!info) return { local: { root, installed: false as const } };
  const { cfg, projectConfig, prompt } = installedConfig(project, info);
  const local = {
    root,
    mode: cfg.mode,
    settingsPath: settingsPath(project, cfg.mode),
    ignoredTeamFiles: checkVisibility(root, info),
    installed: true as const,
    paused: isPaused(project),
    filesPresent: true,
    workers: workers.length,
    history: cfg.history,
    execution: observesExecution(info),
    showRoute: cfg.showRoute !== false,
    followUps: cfg.followUps,
    directoryContexts: Object.keys(cfg.directoryContexts).length,
    contextConfigured: Boolean(cfg.context),
    hookPath: usesInline(info) ? config : hooks,
    hookTrust: "Check /hooks in Codex",
    hookNotice: hookAdvice(project, projectConfig, prompt, info),
  };
  return { local, cfg };
}
