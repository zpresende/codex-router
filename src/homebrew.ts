import { existsSync, lstatSync, mkdirSync, readlinkSync, realpathSync, symlinkSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { RouterError } from "./decision";

// Derive the stable link from the running formula, never from PATH or a shell
// command. Homebrew switches opt to the new keg when it upgrades the package.
function optPath(resolved: string) {
  const match = /^(.*)\/Cellar\/codex-router\/[^/]+\/bin\/codex-router$/.exec(resolved);
  return match && match[1] ? join(match[1], "opt/codex-router/bin/codex-router") : undefined;
}

export function brewTarget(executable: string) {
  // Leave missing commands and broken links to the normal installation checks.
  return existsSync(executable) ? optPath(realpathSync(executable)) : undefined;
}

export function brewShortcut(home: string, executable: string, create: boolean) {
  return existsSync(executable) && checkBrewLink(home, realpathSync(executable), create);
}

// The submission path already resolved the shortcut. Ordinary builds need no more I/O.
export function checkBrewLink(home: string, resolved: string, create = false) {
  const target = optPath(resolved);
  if (!target) return false;
  if (!isAbsolute(home) || resolve(home) === "/")
    throw new RouterError("Expected an absolute home directory.");
  const bin = join(home, ".local/bin");
  const dest = join(bin, "codex-router");
  try {
    if (realpathSync(target) !== resolved)
      throw new RouterError("Run the active Homebrew version of codex-router.");
    for (const dir of [join(home, ".local"), bin]) {
      const current = lstatSync(dir, { throwIfNoEntry: false });
      if (current && !current.isDirectory())
        throw new RouterError("Expected ~/.local/bin without symbolic links.");
      if (!current && create) mkdirSync(dir, { mode: 0o700 });
    }
    const current = lstatSync(dest, { throwIfNoEntry: false });
    if (current) {
      if (current.isSymbolicLink() && readlinkSync(dest) === target) return true;
      if (current.isSymbolicLink() && existsSync(dest) && realpathSync(dest) === resolved)
        throw new RouterError(
          "Homebrew requires the stable opt link. Move the existing ~/.local/bin/codex-router link aside and run codex-router setup in this project.",
        );
      throw new RouterError(
        "Another installation uses ~/.local/bin/codex-router. Check that file or link before switching to Homebrew.",
      );
    }
    if (create) symlinkSync(target, dest);
    return true;
  } catch (error) {
    if (error instanceof RouterError) throw error;
    throw new RouterError(
      "Check ~/.local/bin permissions and the Homebrew installation. Try brew reinstall codex-router.",
    );
  }
}
