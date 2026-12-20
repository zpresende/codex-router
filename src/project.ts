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
  writeFileSync,
  unlinkSync,
  renameSync,
} from "node:fs";
import { join, dirname, isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import { configSchema, RouterError, worker, workers, type RoutingConfig } from "./decision";
import {
  agents,
  config,
  guidance,
  hash,
  hookFile,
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
function findProject(path: string) {
  const result = Bun.spawnSync(["git", "rev-parse", "--show-toplevel", "--absolute-git-dir"], {
    cwd: realpathSync(path),
    stderr: "pipe",
  });
  if (result.exitCode !== 0) return undefined;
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
export function findProjectRoot(path = process.cwd()) {
  return findProject(path)?.root;
}
export function projectRoot(path = process.cwd()) {
  return projectPaths(path).root;
}

// The compiled CLI must not install a hook that would launch a different build.
// Source tools generate fixtures without relying on the developer's global CLI.
export function verifyShortcut(home = process.env.HOME) {
  const shortcut = home && join(home, ".local/bin/codex-router");
  if (!shortcut || !isAbsolute(shortcut) || !existsSync(shortcut))
    throw new RouterError("Missing or broken ~/.local/bin/codex-router.");
  if (!statSync(shortcut).isFile())
    throw new RouterError("Expected a file at ~/.local/bin/codex-router.");
  try {
    accessSync(shortcut, constants.X_OK);
  } catch {
    throw new RouterError("Cannot execute ~/.local/bin/codex-router.");
  }
  const file = realpathSync(shortcut);
  if (import.meta.dir.startsWith("/$bunfs/") && file !== realpathSync(process.execPath))
    throw new RouterError("~/.local/bin/codex-router points to a different build.");
  return file;
}

function checkShortcut() {
  if (!import.meta.dir.startsWith("/$bunfs/")) return;
  try {
    verifyShortcut();
  } catch {
    throw new RouterError(
      "Check ~/.local/bin/codex-router. Reinstall the CLI or relink the built checkout.",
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
// Never derive a filesystem path from arbitrary manifest data. Only the fixed
// Personal settings name belongs in Git metadata. All other paths are checkout files.
function metadataDirectory({ root, gitDir }: ProjectPaths) {
  const local = relative(root, gitDir);
  if (local !== ".git" && !local.startsWith(".git/") && local !== ".." && !local.startsWith("../"))
    throw new RouterError(
      "Git metadata is inside the working tree. Move it outside the checkout before storing settings.",
    );
  if (lstatSync(join(root, ".git")).isSymbolicLink() || !lstatSync(gitDir).isDirectory())
    throw new RouterError("Expected a Git directory without symbolic links.");
  return gitDir;
}

function fileRoot(project: ProjectPaths, name: string) {
  return name === personalSettings ? metadataDirectory(project) : project.root;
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
function replace(project: ProjectPaths, [name, old, next, restoreMode]: Edit): Edit {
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
      ? join(metadataDirectory(project), "codex-router-team.json")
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
function apply(project: ProjectPaths, changes: Edit[], verify?: () => void) {
  const done: Edit[] = [];
  try {
    for (const edit of changes) {
      if (edit[1] !== edit[2]) done.push(replace(project, edit));
    }
    for (const [name, , after] of changes) {
      if (read(fileRoot(project, name), name) !== after)
        throw new RouterError(`Could not verify ${name}.`);
    }
    verify?.();
  } catch (error) {
    let incomplete = false;
    for (const edit of done.reverse()) {
      try {
        replace(project, edit);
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
  hooks: z.object({ UserPromptSubmit: z.unknown().optional() }).optional(),
  agents: z.looseObject({ enabled: z.boolean().optional() }).optional(),
});

// User defaults can be overridden by project or session settings. Only doctor
// reads this file, and it reports the names of disabled switches as advice.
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

function checkCompatibility(root: string, prior: string | null, instructions: string) {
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
  if (parsed.hooks?.UserPromptSubmit !== undefined || parsed.agents?.enabled === false)
    throw new RouterError("Project hooks or disabled agents conflict with automatic routing.");
  if (workers.some((w) => Object.hasOwn(parsed.agents ?? {}, w.name)))
    throw new RouterError("Conflicting router agent name in .codex/config.toml.");
  checkAgentNames(root);
  const limit = parsed.project_doc_max_bytes ?? 32768;
  if (Buffer.byteLength(instructions) > limit)
    throw new RouterError(
      `AGENTS.md with routing exceeds the ${limit}-byte project instruction limit.`,
    );
  return parsed.model === "gpt-6.2-sol" && parsed.model_reasoning_effort === "low";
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

function planInstall(target: string, mode: InstallMode) {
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
  checkCompatibility(root, prior, instructions);
  checkShortcut();
  const files = managedFiles(prior === null, mode);
  for (const name of files.keys())
    if (read(fileRoot(project, name), name) !== null)
      throw new RouterError(`Existing ${name} would be overwritten. No files changed.`);
  const info = {
    version: 1,
    ...(personal ? { mode } : { createdAgentsFile: existing === null }),
    files: Object.fromEntries([...files].map(([n, s]) => [n, hash(s)])),
  };
  const edits: Edit[] = [...files].map(([name, content]) => [name, null, content]);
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
  return { project, edits, createConfig: prior === null, names, ignored };
}

export function preflight(target: string, mode: InstallMode = "team") {
  const { project, names, ignored } = planInstall(target, mode);
  const { root } = project;
  if (mode === "personal") names.push(settingsPath(project, mode));
  return { root, mode, canInstall: true, files: names, ignoredTeamFiles: ignored };
}

export function install(target: string, mode: InstallMode = "team") {
  const { project, edits, createConfig, names, ignored } = planInstall(target, mode);
  const { root } = project;
  apply(project, edits, mode === "personal" ? () => checkIgnored(root, names) : undefined);
  return {
    root,
    mode,
    settingsPath: settingsPath(project, mode),
    ignoredTeamFiles: ignored,
    workers: workers.length,
    coordinator: createConfig
      ? "Sol Low default"
      : "Existing config preserved. Select Sol Low in Codex.",
    next: "Review the project hook in /hooks or Settings > Hooks. Start a new chat.",
  };
}

export function remove(target: string) {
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
    if (content !== null && hash(content) !== digest) {
      if (name === settingsName(info.mode)) {
        retainedEditedSettings = true;
        continue;
      }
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
  apply(project, edits);
  return {
    removed: true,
    mode: info.mode,
    retainedEditedSettings,
    settingsPath: settingsPath(project, info.mode),
  };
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
  apply(project, [[name, before, after]], () => {
    const current = projectStatus(project);
    if (!current.installed || current.mode !== mode || current.history !== enabled)
      throw new RouterError("Installation changed while setting history.");
  });
  return { history: enabled, mode, changed: true };
}

// Match only explicitly configured directory boundaries. Never include a path in API input.
export function routingConfig(
  project: ProjectPaths,
  cwd: string,
): RoutingConfig & { mode: InstallMode } {
  const { root } = project;
  const raw = read(root, manifest);
  if (raw === null)
    throw new RouterError(
      "Router is not installed. Run codex-router status and review the project hook.",
    );
  const cfg = installedConfig(project, parseManifest(raw));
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
  return checkCompatibility(root, prior, instructions);
}

export function checkHook(root: string) {
  if (read(root, hooks) !== hookFile)
    throw new RouterError("Missing or inconsistent UserPromptSubmit hook in .codex/hooks.json.");
}

// Callers already resolved the Git root. An edited router.json can outlive removal.
function installedConfig(project: ProjectPaths, info: Installation) {
  const { root } = project;
  const cfg = configuration(project, info.mode);
  checkProjectConfig(root, info, checkInstructions(root, info));
  for (const w of workers) checkWorker(root, w.name);
  checkHook(root);
  checkShortcut();
  return { ...cfg, mode: info.mode };
}

export function installationInfo(root: string) {
  const raw = read(root, manifest);
  if (raw === null) {
    if (
      hasMarker(read(root, agents) ?? "") ||
      workers.some((w) => read(root, roleFile(w.name)) !== null) ||
      read(root, hooks) === hookFile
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
function projectStatus(project: ProjectPaths) {
  const { root } = project;
  const info = installationInfo(root);
  if (!info) return { root, installed: false as const };
  const cfg = installedConfig(project, info);
  return {
    root,
    mode: cfg.mode,
    settingsPath: settingsPath(project, cfg.mode),
    ignoredTeamFiles: checkVisibility(root, info),
    installed: true as const,
    filesPresent: true,
    workers: workers.length,
    history: cfg.history,
    showRoute: cfg.showRoute !== false,
    followUps: cfg.followUps,
    directoryContexts: Object.keys(cfg.directoryContexts).length,
    contextConfigured: Boolean(cfg.context),
    hookTrust: "Check /hooks in Codex",
  };
}
