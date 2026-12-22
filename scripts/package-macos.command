#!/bin/zsh -f
# Build the release assets locally. There are no Git or publishing operations here.
set -eu
setopt pipefail
cd "${0:A:h:h}"
root="$PWD"

[[ "$(uname -s)" == Darwin ]] || { echo "Build these assets on macOS." >&2; exit 1; }
[[ "bun@$(bun --version)" == "$(bun --no-env-file -p 'require("./package.json").packageManager')" ]] ||
  { echo "Use the Bun version pinned in package.json." >&2; exit 1; }
version=$(bun --no-env-file -p 'require("./package.json").version')
[[ "$version" =~ '^[0-9]+\.[0-9]+\.[0-9]+$' ]] || { echo "Expected a stable version." >&2; exit 1; }
macos="$root/dist/macos"
formula="$root/dist/homebrew/Formula"
assets=(install.sh codex-router-darwin-arm64.gz codex-router-darwin-x64.gz SHA256SUMS)
check_outputs() {
  local dir dest
  for dir in "$root/dist" "$macos" "$root/dist/homebrew" "$formula"; do
    [[ ! -L "$dir" && ( ! -e "$dir" || -d "$dir" ) ]] ||
      { echo "Expected an unlinked output directory at $dir." >&2; exit 1; }
  done
  for dest in "$macos"/${^assets} "$formula/codex-router.rb"; do
    [[ ! -L "$dest" && ( ! -e "$dest" || -f "$dest" ) ]] ||
      { echo "Refusing unsafe release output at $dest." >&2; exit 1; }
  done
}
check_outputs
mkdir -p dist/macos dist/homebrew/Formula
stage=$(mktemp -d "$root/dist/.package.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT

# Relative entry points keep local checkout paths out of the bundled modules.
mkdir "$stage/node_modules" "$stage/assets"
cp -R src package.json tsconfig.json "$stage/"
cp -RL node_modules/zod "$stage/node_modules/"
cd "$stage"
for arch in arm64 x64; do
  if [[ "$arch" == arm64 ]]; then
    target=bun-darwin-arm64
    cpu=arm64
  else
    target=bun-darwin-x64-baseline
    cpu=x86_64
  fi
  bun run build --target="$target"
  exe=dist/codex-router
  [[ "$(lipo -archs "$exe")" == "$cpu" ]] || { echo "Unexpected architecture." >&2; exit 1; }
  # A cross-compiled runtime can still carry the original runtime's invalid signature.
  codesign --force --sign - --identifier com.github.zpresende.codex-router "$exe"
  codesign --verify --strict "$exe"
  if LC_ALL=C grep -aFq -e '/Users/' -e "$root" -e "$HOME/" "$exe"; then
    echo "Local paths found in the $arch build." >&2
    exit 1
  fi
  if [[ "$cpu" == "$(uname -m)" ]]; then
    actual=$("$exe" --version)
    [[ "$actual" == "$version" ]] || { echo "Unexpected CLI version." >&2; exit 1; }
  fi
  gzip -nc "$exe" > "assets/codex-router-darwin-$arch.gz"
done

cd assets
arm=$(shasum -a 256 < codex-router-darwin-arm64.gz)
intel=$(shasum -a 256 < codex-router-darwin-x64.gz)
sed -e "s/@VERSION@/$version/g" -e "s/@ARM64@/${arm%% *}/g" -e "s/@X64@/${intel%% *}/g" \
  "$root/scripts/codex-router.rb" > ../codex-router.rb
sed -e "/^# @INSTALL_PATH@\$/r $root/scripts/install-path.zsh" \
  -e "s/@VERSION@/$version/g" -e "s/@ARM64@/${arm%% *}/g" -e "s/@X64@/${intel%% *}/g" \
  "$root/scripts/install-macos.sh" > install.sh
grep -q '^router_next_steps()' install.sh || { echo "Missing PATH helper." >&2; exit 1; }
zsh -fn install.sh
shasum -a 256 install.sh *.gz > SHA256SUMS
shasum -a 256 -c SHA256SUMS
# Recheck the whole set after compilation, before replacing the first file.
# Give mv the parent directory so a leaf can never redirect the move into it.
check_outputs
mv -f "${assets[@]}" "$macos/"
mv -f ../codex-router.rb "$formula/"
echo "Prepared the Homebrew tap formula in dist/homebrew/Formula/codex-router.rb"
echo "Prepared v$version in dist/macos. Test with zsh -f dist/macos/install.sh --local"
