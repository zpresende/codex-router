#!/bin/zsh -f
# Enable one project only. Run after building the CLI.
set -eu
router="${0:A:h:h}/dist/codex-router"
if [[ $# != 1 || ! -d "$1" || ! -x "$router" ]]; then
  echo 'Build the CLI first. Pass the path of a Git repository as the only argument.' >&2
  exit 1
fi
echo "After hook approval, submitted text and configured context go to OpenAI Decisions." >&2
exec "$router" init "$1"
