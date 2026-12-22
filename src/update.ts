import {
  chmodSync,
  lstatSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { version } from "../package.json";
import { RouterError } from "./decision";

const releases = "https://github.com/zpresende/codex-router/releases";
const stableTag = z.string().regex(/^v(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/);
const system = { PATH: "/usr/bin:/bin:/usr/sbin:/sbin" };

// Use system curl without user configuration, credentials or project-local tools.
// Resolve latest once, then pin both downloads to that exact tag.
function download(url: string) {
  const latest = url === releases + "/latest";
  const limit = url.endsWith(".gz") ? 64 * 1024 * 1024 : 65536;
  const result = Bun.spawnSync(
    [
      "/usr/bin/curl",
      "-qfsS",
      "--proto",
      "=https",
      "--proto-redir",
      "=https",
      "--connect-timeout",
      "10",
      "--max-time",
      latest ? "20" : "180",
      "--max-filesize",
      String(limit),
      ...(latest ? ["-o", "/dev/null", "-w", "%{redirect_url}"] : ["-L"]),
      url,
    ],
    { env: system, cwd: "/", stdin: "ignore" },
  );
  if (result.exitCode !== 0 || !result.stdout.length || result.stdout.length > limit)
    throw new RouterError(
      "Could not download the GitHub release. Check your connection and try again.",
    );
  return result.stdout;
}

function nativeArch() {
  if (process.platform !== "darwin") throw new RouterError("Automatic updates require macOS.");
  if (process.arch === "arm64") return "arm64";
  if (process.arch === "x64") {
    const translated = Bun.spawnSync(["/usr/sbin/sysctl", "-in", "sysctl.proc_translated"], {
      env: system,
    });
    return translated.stdout.toString().trim() === "1" ? "arm64" : "x64";
  }
  throw new RouterError("Unsupported Mac architecture.");
}

function inspect(home: string, executable: string) {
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
    throw new RouterError("Check permissions on ~/.local/bin/codex-router before updating.");
  return { bin, dest, linked, mode, identity: [stat.dev, stat.ino, stat.ctimeNs].join("/") };
}

type Options = {
  check?: boolean;
  useBinary?: boolean;
  home?: string;
  executable?: string;
  arch?: "arm64" | "x64";
  get?: typeof download;
};

export function update(options: Options = {}) {
  const {
    check,
    useBinary,
    home = process.env.HOME ?? "",
    executable = process.execPath,
    arch = nativeArch(),
    get = download,
  } = options;
  const original = inspect(home, executable);
  const redirect = get(releases + "/latest").toString();
  const prefix = releases + "/tag/";
  const tag = stableTag.safeParse(redirect.slice(prefix.length));
  if (!redirect.startsWith(prefix) || !tag.success || !stableTag.safeParse("v" + version).success)
    throw new RouterError("Could not identify a stable Codex Router release.");
  const latest = tag.data.slice(1);
  const order = Bun.semver.order(latest, version);
  const report = {
    current: version,
    latest,
    updateAvailable: order > 0,
    linked: original.linked,
    updated: false as const,
  };
  if (check || order < 0 || (order === 0 && !(original.linked && useBinary))) return report;
  if (original.linked && !useBinary)
    throw new RouterError(
      "This CLI is linked to a source build. Rebuild the checkout or run codex-router update --use-binary to replace only the shortcut.",
    );
  const base = releases + "/download/" + tag.data + "/";
  const asset = "codex-router-darwin-" + arch + ".gz";
  const matches = get(base + "SHA256SUMS")
    .toString()
    .split(/\r?\n/)
    .filter((line) => line.endsWith("  " + asset));
  const digest = matches[0]?.split("  ")[0];
  if (
    matches.length !== 1 ||
    !digest ||
    !/^[a-f0-9]{64}$/.test(digest) ||
    matches[0] !== digest + "  " + asset
  )
    throw new RouterError("Missing or invalid checksum for the macOS release.");
  const archive = get(base + asset);
  if (new Bun.CryptoHasher("sha256").update(archive).digest("hex") !== digest)
    throw new RouterError("Release checksum mismatch. The CLI was not updated.");
  let binary: Buffer;
  try {
    binary = gunzipSync(archive, { maxOutputLength: 160 * 1024 * 1024 });
  } catch {
    throw new RouterError("Could not unpack the release. The CLI was not updated.");
  }

  // Stage on the destination filesystem. Hooks see either the old CLI or the
  // fully verified new CLI, with no unlink window.
  function unchanged() {
    if (inspect(home, executable).identity !== original.identity)
      throw new RouterError(
        "The installed command changed during the update. Check it before retrying.",
      );
  }
  unchanged();
  const stage = mkdtempSync(join(original.bin, ".codex-router-"));
  try {
    const file = join(stage, "codex-router");
    writeFileSync(file, binary, { flag: "wx", mode: 0o600 });
    chmodSync(file, 0o700);
    const test = Bun.spawnSync([file, "--version"], {
      cwd: stage,
      env: system,
      stdin: "ignore",
      timeout: 10000,
    });
    if (test.exitCode !== 0 || test.stdout.toString().trim() !== latest)
      throw new RouterError("Release failed its version check. The CLI was not updated.");
    if (!original.linked) chmodSync(file, original.mode);
    unchanged();
    renameSync(file, original.dest);
    return {
      previous: version,
      current: latest,
      latest,
      updateAvailable: false,
      linked: false,
      updated: true as const,
      switchedToBinary: original.linked,
    };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
