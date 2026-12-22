import { lstatSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { RouterError } from "./decision";

export function inspectExecutable(home: string, executable: string) {
  if (!isAbsolute(home) || resolve(home) === "/")
    throw new RouterError("Expected an absolute home directory.");
  const bin = join(home, ".local/bin");
  const dest = join(bin, "codex-router");
  for (const dir of [join(home, ".local"), bin]) {
    if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory())
      throw new RouterError("Expected ~/.local/bin without symbolic links.");
  }
  const stat = lstatSync(dest, { bigint: true, throwIfNoEntry: false });
  const linked = stat?.isSymbolicLink() ?? false;
  if (
    !stat ||
    (!linked && !stat.isFile()) ||
    stat.nlink !== 1n ||
    Number(stat.uid) !== process.getuid?.() ||
    realpathSync(dest) !== realpathSync(executable)
  )
    throw new RouterError(
      "Run the installed ~/.local/bin/codex-router. Check for conflicting commands or links.",
    );
  const mode = Number(stat.mode & 0o7777n);
  if (!linked && (mode & 0o7000 || !(mode & 0o100)))
    throw new RouterError("Check permissions on ~/.local/bin/codex-router.");
  const target = statSync(dest, { bigint: true });
  const identity = [stat.dev, stat.ino, stat.ctimeNs, target.dev, target.ino, target.ctimeNs].join(
    "/",
  );
  return { bin, dest, linked, mode, identity };
}
