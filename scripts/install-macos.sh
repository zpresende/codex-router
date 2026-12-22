#!/bin/zsh -f
# Release template. package-macos.command pins both downloads in the published install.sh.
set -eu
umask 077

# @INSTALL_PATH@

fail() {
  print -ru2 -- "Codex Router: $1"
  exit 1
}

# The first standalone release predates the update command. Only accept its
# published, unpacked binaries. Never execute an unknown command to identify it.
check_legacy() {
  local dest="$1" digest
  [[ -f "$dest" && -O "$dest" && -x "$dest" && ! -L "$dest" && "$(stat -f %l "$dest")" == 1 ]] ||
    fail "Expected the standalone Codex Router 1.1.0 executable."
  digest=$(shasum -a 256 < "$dest")
  case "${digest%% *}" in
    d74ce774cf05a70cd05b98fef5c010ab2705cc90f39b3922ba3179162010eded|4dc7c8180b0c36aad0ffe2926d7ad4295d4cc0067a7e1c03b1af2180cf97f81d) ;;
    *) fail "This is not the standalone 1.1.0 release. Try codex-router update." ;;
  esac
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

  [[ "$mode" == "" || "$mode" == --local || "$mode" == --upgrade-1.1.0 ]] ||
    fail "Usage: zsh -f install.sh [--local | --upgrade-1.1.0]"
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
  if [[ "$mode" == --upgrade-1.1.0 ]]; then
    check_legacy "$dest"
    [[ -z "$existing" || "$existing" == "$dest" ]] || fail "Another codex-router is on PATH at $existing."
  else
    [[ ! -e "$dest" && ! -L "$dest" ]] || fail "Already in use: $dest. Check your existing installation first."
    [[ -z "$existing" ]] || fail "Another codex-router is on PATH at $existing. Resolve the conflict first."
  fi

  mkdir -p "$bin"
  local stage
  stage=$(mktemp -d "$bin/.codex-router.XXXXXXXX")
  # Capture the quoted path now. The local variable goes out of scope on return.
  trap "/bin/rm -rf -- ${(q)stage}" EXIT
  asset="codex-router-darwin-$arch.gz"
  router_feedback '◆' "Codex Router  ·  v$version  ·  macOS ($arch)"
  print
  if [[ "$mode" == --local ]]; then
    router_feedback '1/4' "Reading local archive $asset"
    [[ -f "$source_dir/$asset" && ! -L "$source_dir/$asset" ]] || fail "Place $asset next to install.sh."
    cp "$source_dir/$asset" "$stage/router.gz" || fail "Could not copy the local archive."
  else
    router_feedback '1/4' "Downloading $asset"
    local progress=--silent
    if router_terminal; then progress=--progress-bar; fi
    curl -qfSL "$progress" --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 10 --max-time 180 \
      -o "$stage/router.gz" "https://github.com/zpresende/codex-router/releases/download/v$version/$asset" ||
      fail "Download failed. Check your connection and the v$version release."
  fi
  router_feedback '2/4' 'Verifying the SHA-256 checksum'
  digest=$(shasum -a 256 < "$stage/router.gz") || fail "Could not read the archive checksum."
  [[ "${digest%% *}" == "$expected" ]] || fail "Checksum mismatch. Nothing was installed."
  router_feedback '3/4' 'Unpacking and checking the CLI version'
  gzip -dc "$stage/router.gz" > "$stage/codex-router" || fail "Failed to unpack the download."
  chmod 700 "$stage/codex-router"
  local actual
  actual=$("$stage/codex-router" --version) && [[ "$actual" == "$version" ]] ||
    fail "The CLI failed its version check."
  if [[ "$mode" == --upgrade-1.1.0 ]]; then
    router_feedback '4/4' 'Upgrading the standalone CLI from 1.1.0'
    check_legacy "$dest"
    chmod "$(stat -f %Lp "$dest")" "$stage/codex-router"
    /bin/mv -f "$stage/codex-router" "$dest"
    print
    router_feedback '✓' "Updated Codex Router from 1.1.0 to $version."
    router_feedback '→' 'For future releases, run codex-router update.'
    return
  fi
  # link(2) publishes the verified file without replacing a concurrent install.
  router_feedback '4/4' 'Installing the CLI'
  /bin/link "$stage/codex-router" "$dest" || fail "Could not install at $dest."

  print
  router_feedback '✓' "Installed Codex Router $version at ~/.local/bin/codex-router"
  router_next_steps "$on_path"
}

(( $# <= 1 )) || fail "Usage: zsh -f install.sh [--local | --upgrade-1.1.0]"
install_router "${0:A:h}" "${1-}"
