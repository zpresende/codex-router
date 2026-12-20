#!/bin/zsh -f
# Release template. package-macos.command pins both downloads in the published install.sh.
set -eu
umask 077

fail() {
  print -ru2 -- "Codex Router: $1"
  exit 1
}

install_router() {
  local version='@VERSION@' arm='@ARM64@' intel='@X64@'
  local source_dir="$1" mode="$2" arch expected asset digest
  local bin="$HOME/.local/bin" dest="$HOME/.local/bin/codex-router"
  local existing
  existing=$(whence -p codex-router || true)
  local on_path=${path[(Ie)$bin]}
  # Ignore package managers and project-local programs when downloading and verifying.
  export PATH=/usr/bin:/bin:/usr/sbin:/sbin

  [[ "$mode" == "" || "$mode" == --local ]] || fail "Usage: zsh -f install.sh [--local]"
  [[ "$version" =~ '^[0-9]+\.[0-9]+\.[0-9]+$' ]] || fail "Run bun run package:macos first. Use the generated install.sh."
  [[ "$(uname -s)" == Darwin ]] || fail "This installer requires macOS."
  case "$(uname -m)" in
    arm64) arch=arm64 ;;
    x86_64)
      arch=x64
      # A Terminal opened under Rosetta reports x86_64 on Apple Silicon.
      if [[ "$(sysctl -in sysctl.proc_translated 2>/dev/null)" == 1 ]]; then arch=arm64; fi ;;
    *) fail "Unsupported Mac architecture." ;;
  esac
  if [[ "$arch" == arm64 ]]; then expected="$arm"; else expected="$intel"; fi
  [[ "$expected" =~ '^[0-9a-f]{64}$' ]] || fail "Missing release checksum."
  [[ "$HOME" == /* && -d "$HOME" && "$HOME" != / ]] || fail "Expected an absolute home directory."
  local dir
  for dir in "$HOME/.local" "$bin"; do
    [[ ! -L "$dir" && ( ! -e "$dir" || -d "$dir" ) ]] || fail "Expected a directory at $dir. Check for symbolic links."
  done
  [[ ! -e "$dest" && ! -L "$dest" ]] || fail "Already in use: $dest. Check your existing installation first."
  [[ -z "$existing" ]] || fail "Another codex-router is on PATH at $existing. Resolve the conflict first."

  mkdir -p "$bin"
  local stage
  stage=$(mktemp -d "$bin/.codex-router.XXXXXXXX")
  # Capture the quoted path now. The local variable goes out of scope on return.
  trap "/bin/rm -rf -- ${(q)stage}" EXIT
  asset="codex-router-darwin-$arch.gz"
  print -r -- "Installing Codex Router $version for macOS ($arch)…"
  if [[ "$mode" == --local ]]; then
    [[ -f "$source_dir/$asset" && ! -L "$source_dir/$asset" ]] || fail "Place $asset next to install.sh."
    cp "$source_dir/$asset" "$stage/router.gz"
  else
    curl -qfsSL --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 10 --max-time 180 \
      -o "$stage/router.gz" "https://github.com/zpresende/codex-router/releases/download/v$version/$asset" ||
      fail "Download failed. Check your connection and the v$version release."
  fi
  digest=$(shasum -a 256 < "$stage/router.gz")
  [[ "${digest%% *}" == "$expected" ]] || fail "Checksum mismatch. Nothing was installed."
  gzip -dc "$stage/router.gz" > "$stage/codex-router" || fail "Failed to unpack the download."
  chmod 700 "$stage/codex-router"
  local actual
  actual=$("$stage/codex-router" --version) && [[ "$actual" == "$version" ]] ||
    fail "The CLI failed its version check."
  # link(2) publishes the verified file without replacing a concurrent install.
  /bin/link "$stage/codex-router" "$dest" || fail "Could not install at $dest."

  print -r -- "Installed Codex Router $version at $dest"
  if (( ! on_path )); then
    print -r -- 'Add this line to ~/.zshrc and open a new terminal to use codex-router by name.'
    print -r -- 'export PATH="$HOME/.local/bin:$PATH"'
    print -r -- 'Or run ~/.local/bin/codex-router setup in your Git project now.'
  else
    print -r -- 'Run codex-router setup in your Git project to get started.'
  fi
}

(( $# <= 1 )) || fail "Usage: zsh -f install.sh [--local]"
install_router "${0:A:h}" "${1-}"
