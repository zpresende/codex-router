import { readFileSync } from "node:fs";
import { join } from "node:path";
import { version } from "../package.json";

export function checkVersion(changelog: string, tag?: string) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw Error("Expected a stable package version.");
  if (tag !== undefined && tag !== `v${version}`)
    throw Error(`The release tag must be v${version}.`);
  if (/^## (\S+) — \d{4}-\d{2}-\d{2}$/m.exec(changelog)?.[1] !== version)
    throw Error(`Expected the latest dated changelog entry to be ${version}.`);
}

export function checkAssets(directory: string, formula?: string) {
  // Hash fixed filenames. Never interpret paths supplied by a downloaded manifest.
  const hash = (name: string) =>
    new Bun.CryptoHasher("sha256").update(readFileSync(join(directory, name))).digest("hex");
  const arm = hash("codex-router-darwin-arm64.gz");
  const intel = hash("codex-router-darwin-x64.gz");
  const manifest =
    [
      `${hash("install.sh")}  install.sh`,
      `${arm}  codex-router-darwin-arm64.gz`,
      `${intel}  codex-router-darwin-x64.gz`,
    ].join("\n") + "\n";
  if (readFileSync(join(directory, "SHA256SUMS"), "utf8") !== manifest)
    throw Error("SHA256SUMS must match the installer and both archives exactly.");

  const template = (file: string) =>
    readFileSync(join(import.meta.dir, "../scripts", file), "utf8");
  const render = (text: string) =>
    text.replaceAll("@VERSION@", version).replaceAll("@ARM64@", arm).replaceAll("@X64@", intel);
  const marker = "# @INSTALL_PATH@\n";
  const installer = render(template("install-macos.sh")).replace(
    marker,
    () => marker + template("install-path.zsh"),
  );
  if (!readFileSync(join(directory, "install.sh")).equals(Buffer.from(installer)))
    throw Error("The installer does not match the tagged source and archive checksums.");

  // The formula belongs to the separate tap, so only check it during packaging.
  if (formula !== undefined && formula !== render(template("codex-router.rb")))
    throw Error("The Homebrew formula does not match the release version and archives.");
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const published = args[0] === "--published";
  if (args.length && (!published || args.length !== 1))
    throw Error("Usage: bun tests/release.ts [--published]");
  const tag =
    published || process.env.GITHUB_REF_TYPE === "tag"
      ? (process.env.GITHUB_REF_NAME ?? "")
      : undefined;
  checkVersion(readFileSync("CHANGELOG.md", "utf8"), tag);
  checkAssets(
    "dist/macos",
    published ? undefined : readFileSync("dist/homebrew/Formula/codex-router.rb", "utf8"),
  );
  console.log(`Verified ${published ? "published" : "local"} v${version} assets.`);
}
