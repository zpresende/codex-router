import {
  existsSync,
  openSync,
  fchmodSync,
  closeSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  mkdirSync,
  writeFileSync,
  unlinkSync,
  renameSync,
} from "node:fs";
import { join, dirname, isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import { configSchema, RouterError, worker, workers } from "./decision";
import {
  agents,
  config,
  guidance,
  hash,
  hookFile,
  hooks,
  json,
  managedFiles,
  manifest,
  parseManifest,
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
function checkShortcut() {
  if (!import.meta.dir.startsWith("/$bunfs/")) return;
  const home = process.env.HOME;
  const shortcut = home && join(home, ".local/bin/codex-router");
  if (
    !shortcut ||
    !existsSync(shortcut) ||
    realpathSync(shortcut) !== realpathSync(process.execPath)
  )
    throw new RouterError(
      "Check ~/.local/bin/codex-router. Run zsh scripts/setup.command --link from the built checkout.",
    );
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
// Save permission bits for rollback, including files that are deleted and recreated.
type Edit = [string, string | null, string | null, number?];
function replace(root: string, [name, old, next, restoreMode]: Edit): Edit {
  const path = checked(root, name);
  if (read(root, name) !== old) throw new RouterError(`${name} changed. Stopping.`);
  const mode = old === null ? undefined : lstatSync(path).mode & 0o777;
  const undo: Edit = [name, next, old, mode];
  if (next === null) {
    unlinkSync(path);
    return undo;
  }
  mkdirSync(dirname(path), { recursive: true });
  const output = old === null ? path : path + ".tmp-" + crypto.randomUUID();
  const permissions = restoreMode ?? mode;
  const fd = openSync(output, "wx", permissions === undefined ? 0o666 : 0o600);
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
function apply(root: string, changes: Edit[]) {
  const done: Edit[] = [];
  try {
    for (const edit of changes) {
      if (edit[1] !== edit[2]) done.push(replace(root, edit));
    }
    for (const [name, , after] of changes) {
      if (read(root, name) !== after) throw new RouterError(`Could not verify ${name}.`);
    }
  } catch (error) {
    let incomplete = false;
    for (const edit of done.reverse()) {
      try {
        replace(root, edit);
      } catch {
        incomplete = true;
      }
    }
    if (incomplete)
      throw new RouterError("Rollback incomplete. Inspect .codex and AGENTS.md before retrying.");
    throw error;
  }
}

const projectSchema = z.object({
  features: z
    .object({ hooks: z.boolean().optional(), multi_agent: z.boolean().optional() })
    .optional(),
  project_doc_max_bytes: z.int().nonnegative().optional(),
  hooks: z.object({ UserPromptSubmit: z.unknown().optional() }).optional(),
  agents: z.looseObject({ enabled: z.boolean().optional() }).optional(),
});

function checkAgentNames(root: string) {
  const dir = checked(root, ".codex/agents");
  if (!existsSync(dir)) return;
  if (!lstatSync(dir).isDirectory())
    throw new RouterError("Expected a directory at .codex/agents.");
  for (const file of readdirSync(dir)) {
    const path = `.codex/agents/${file}`;
    if (!file.endsWith(".toml") || workers.some((w) => roleFile(w.name) === path)) continue;
    const raw = read(root, path);
    if (raw === null) continue;
    let name: string | undefined;
    try {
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

function planInstall(target: string) {
  const root = projectRoot(target);
  if (root !== realpathSync(resolve(target)))
    throw new RouterError("Run init at the repository root.");
  if (read(root, manifest) !== null)
    throw new RouterError("Router already installed. Use status or remove first.");
  const existing = read(root, agents);
  if (hasMarker(existing ?? "")) throw new RouterError("Existing coordinator instructions found.");
  const prior = read(root, config);
  const instructions = existing === null ? guidance + "\n" : existing + prefix;
  checkCompatibility(root, prior, instructions);
  checkShortcut();
  const files = managedFiles(prior === null);
  for (const name of files.keys())
    if (read(root, name) !== null)
      throw new RouterError(`Existing ${name} would be overwritten. No files changed.`);
  const info = {
    version: 1,
    createdAgentsFile: existing === null,
    files: Object.fromEntries([...files].map(([n, s]) => [n, hash(s)])),
  };
  const edits: Edit[] = [...files].map(([name, content]) => [name, null, content]);
  edits.push([agents, existing, instructions], [manifest, null, json(info)]);
  return { root, edits, createConfig: prior === null };
}

export function preflight(target: string) {
  const { root } = planInstall(target);
  return { root, canInstall: true };
}

export function install(target: string) {
  const { root, edits, createConfig } = planInstall(target);
  apply(root, edits);
  return {
    root,
    workers: workers.length,
    coordinator: createConfig
      ? "Sol Low default"
      : "Existing config preserved. Select Sol Low in Codex.",
    next: "Review the project hook in /hooks or Settings > Hooks. Start a new chat.",
  };
}

export function remove(target: string) {
  const root = projectRoot(target);
  if (root !== realpathSync(target)) throw new RouterError("Run remove at the repository root.");
  const raw = read(root, manifest);
  if (raw === null) throw new RouterError("Router manifest missing. No files changed.");
  const info = parseManifest(raw);
  const edits: Edit[] = [];
  let retainedEditedSettings = false;
  for (const [name, digest] of Object.entries(info.files)) {
    const content = read(root, name);
    if (content !== null && hash(content) !== digest) {
      if (name === settings) {
        retainedEditedSettings = true;
        continue;
      }
      throw new RouterError(
        `${name} was edited. Restore or move it before removing. No files changed.`,
      );
    }
    edits.push([name, content, null]);
  }
  const before = read(root, agents);
  const after = withoutGuidance(before, info.createdAgentsFile);
  edits.push(
    [agents, before, info.createdAgentsFile && !after ? null : after],
    [manifest, raw, null],
  );
  apply(root, edits);
  return { removed: true, retainedEditedSettings };
}

export function configuration(root: string) {
  const data = read(root, settings);
  if (!data) throw new RouterError("Missing .codex/router.json. Run init first.");
  try {
    return configSchema.parse(JSON.parse(data));
  } catch {
    throw new RouterError(
      "Invalid .codex/router.json. Check context, directoryContexts, followUps, history and timeoutMs.",
    );
  }
}

// Match only explicitly configured directory boundaries. Never include a path in API input.
export function routingConfig(root: string, cwd: string) {
  const cfg = installedConfig(root);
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

// Callers already resolved the Git root. An edited router.json can outlive removal.
function installedConfig(root: string, raw = read(root, manifest)) {
  if (raw === null)
    throw new RouterError(
      "Router is not installed. Run codex-router status and review the project hook.",
    );
  const info = parseManifest(raw);
  const cfg = configuration(root);
  const instructions = read(root, agents);
  withoutGuidance(instructions, info.createdAgentsFile);
  const prior = read(root, config);
  if (info.files[config] && (prior === null || hash(prior) !== info.files[config]))
    throw new RouterError("Missing or edited managed .codex/config.toml.");
  checkCompatibility(root, prior, instructions ?? "");
  for (const w of workers) checkWorker(root, w.name);
  if (read(root, hooks) !== hookFile)
    throw new RouterError("Missing or inconsistent UserPromptSubmit hook in .codex/hooks.json.");
  checkShortcut();
  return cfg;
}

export function status(target: string) {
  const root = projectRoot(target);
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
    return { root, installed: false as const };
  }
  const cfg = installedConfig(root, raw);
  return {
    root,
    installed: true as const,
    filesPresent: true,
    workers: workers.length,
    history: cfg.history,
    followUps: cfg.followUps,
    directoryContexts: Object.keys(cfg.directoryContexts).length,
    contextConfigured: Boolean(cfg.context),
    hookTrust: "Check /hooks in Codex",
  };
}
