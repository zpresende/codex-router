#!/bin/zsh -f
# Install the CLI for the current user. Credentials and project routing are separate.
set -eu
umask 077

source_dir="${0:A:h:h}"
source "$source_dir/scripts/install-path.zsh"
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
  router_feedback '✓' "Linked $shortcut to $router"
  router_next_steps "$on_path"
}

run_checks() {
  if ! router_terminal; then
    bun run check
    return
  fi
  # Summarize passing tests while keeping failures and the final totals visible.
  # A failing Bun process must still stop installation and trigger cleanup.
  setopt localoptions pipefail
  local line
  local -i passed=0
  bun run check 2>&1 | while IFS= read -r line || [[ -n "$line" ]]; do
    if [[ "$line" == '(pass) '* ]]; then
      (( ++passed ))
      if (( passed % 50 == 0 )); then print -r -- "       $passed tests passed"; fi
    else
      print -r -- "$line"
    fi
  done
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
    router_feedback '✓' "Removed $shortcut"
  fi
  exit 0
fi

# Check the user's actual PATH before adding installer-only tool locations.
on_path=${path[(Ie)$bin_dir]}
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
router_feedback '◆' 'Codex Router  ·  Build from source'
print
router_feedback '1/5' 'Preparing the source checkout'
if [[ -d "$source_dir/.git" ]]; then
  git clone -q --no-local "$source_dir" "$stage"
  git -C "$stage" remote remove origin
else
  cd "$source_dir"
  cp -R package.json bun.lock tsconfig.json README.md CHANGELOG.md LICENSE AGENTS.md .gitignore .oxlintrc.json .oxfmtrc.json src tests scripts docs "$stage/"
  git -C "$stage" init -q -b main
fi
cd "$stage"
if [[ -d "$source_dir/node_modules/zod" && -x "$source_dir/node_modules/.bin/tsc" ]]; then
  router_feedback '2/5' 'Copying local dependencies'
  cp -R "$source_dir/node_modules" .
else
  router_feedback '2/5' 'Installing dependencies with Bun'
  bun install --frozen-lockfile --ignore-scripts || stop_install "Could not install dependencies. Check the Bun output above."
fi
router_feedback '3/5' 'Running offline checks. This can take a few minutes.'
run_checks || stop_install "Offline checks failed. Review the output above before retrying."
router_feedback '4/5' 'Building and checking the CLI'
bun run build || stop_install "Build failed. Review the Bun output above before retrying."
./dist/codex-router --help | grep -q '^  setup ' ||
  stop_install "Built CLI lacks setup. Check the source checkout and its committed version."
cd "$parent"
router_feedback '5/5' 'Installing the checkout and linking the CLI'
check_target
create_shortcut "$stage/dist/codex-router"
mv "$stage" "$target"
trap - EXIT
print
router_feedback '✓' "Ready at $target"
report_shortcut
