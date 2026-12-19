#!/bin/zsh -f
# Install the CLI for the current user. Credentials and project routing are separate.
set -eu
umask 077

source_dir="${0:A:h:h}"
parent="$HOME/.local/share"
target="$parent/codex-router"
bin_dir="$HOME/.local/bin"
shortcut="$bin_dir/codex-router"

stop_install() {
  print -ru2 -- "$1"
  exit 1
}

check_directories() {
  local dir
  for dir in "$HOME/.local" "$1"; do
    [[ ! -L "$dir" && ( ! -e "$dir" || -d "$dir" ) ]] ||
      stop_install "Expected a directory at $dir. Symbolic links are not supported here."
  done
}

check_target() {
  check_directories "$parent"
  [[ ! -e "$target" && ! -L "$target" ]] ||
    stop_install "Stopping. $target already exists. Run zsh scripts/setup.command --link from the existing checkout."
}

owns_shortcut() {
  [[ -L "$shortcut" && "$(readlink "$shortcut")" == "$router" ]]
}

check_shortcut() {
  check_directories "$bin_dir"
  if [[ -e "$shortcut" || -L "$shortcut" ]]; then
    owns_shortcut || stop_install "Refusing to overwrite $shortcut. Check the existing file or link."
  fi
}

create_shortcut() {
  local executable="$1"
  check_shortcut
  [[ -f "$executable" && -x "$executable" && ! -L "$executable" && ! -L "${executable:h}" ]] ||
    stop_install "Run bun run build in the checkout first. The executable and dist directory must not be symlinks."
  mkdir -p "$bin_dir"
  if ! owns_shortcut; then
    ln -s "$router" "$shortcut"
    created_shortcut=1
  fi
}

report_shortcut() {
  print -r -- "Linked $shortcut to $router"
  if (( ! ${path[(Ie)$bin_dir]} )); then
    print -r -- 'Add this line to ~/.zshrc and open a new terminal to use codex-router by name.'
    print -r -- 'export PATH="$HOME/.local/bin:$PATH"'
  fi
}

(( $# <= 1 )) || stop_install "Usage: zsh scripts/setup.command [--link | --unlink]"
case "${1-}" in
  --link|--unlink) router="$source_dir/dist/codex-router" ;;
  "") check_target; router="${parent:A}/codex-router/dist/codex-router" ;;
  *) stop_install "Usage: zsh scripts/setup.command [--link | --unlink]" ;;
esac
check_shortcut
if [[ "${1-}" == --unlink ]]; then
  if owns_shortcut; then
    unlink "$shortcut"
    print -r -- "Removed $shortcut"
  fi
  exit 0
fi

# Check the user's actual PATH before adding installer-only tool locations.
existing=$(whence -p codex-router || true)
if [[ -n "$existing" && "$existing" != "$shortcut" && ! "$existing" -ef "$router" ]]; then
  stop_install "Another codex-router is on PATH at $existing. Resolve the conflict before installing."
fi
if [[ "${1-}" == --link ]]; then
  create_shortcut "$router"
  report_shortcut
  exit 0
fi

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.bun/bin:$PATH"
for tool in git bun; do
  command -v "$tool" >/dev/null || stop_install "Missing $tool"
done
mkdir -p "$parent"
stage=$(mktemp -d "$parent/.codex-router-XXXXXXXX")
created_shortcut=0
clean_stage() {
  if (( created_shortcut )) && owns_shortcut && [[ ! -e "$router" ]]; then
    unlink "$shortcut"
  fi
  rm -rf -- "$stage"
}
trap clean_stage EXIT
echo "Preparing $stage"
if [[ -d "$source_dir/.git" ]]; then
  git clone -q --no-local "$source_dir" "$stage"
  git -C "$stage" remote remove origin
else
  cd "$source_dir"
  cp -R package.json tsconfig.json README.md CHANGELOG.md LICENSE AGENTS.md .gitignore .oxlintrc.json .oxfmtrc.json src tests scripts docs "$stage/"
  git -C "$stage" init -q -b main
fi
cd "$stage"
if [[ -d "$source_dir/node_modules/zod" && -x "$source_dir/node_modules/.bin/tsc" ]]; then
  cp -R "$source_dir/node_modules" .
else
  bun install --ignore-scripts
fi
bun run check
bun run build
./dist/codex-router --help | grep -q '^  setup ' ||
  stop_install "Built CLI lacks setup. Check the source checkout and its committed version."
cd "$parent"
check_target
create_shortcut "$stage/dist/codex-router"
mv "$stage" "$target"
trap - EXIT
report_shortcut
echo "Ready at $target"
echo "Run codex-router setup in your Git project to get started."
echo "To set a default API key from any folder, run codex-router setup --shared."
