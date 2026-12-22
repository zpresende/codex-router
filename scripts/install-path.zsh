# Shared by setup.command and the self-contained release installer.
# Keep redirected logs and basic terminals free of colors and progress redraws.
router_terminal() {
  [[ -t 0 && -t 1 && -t 2 && ${TERM-} != dumb ]]
}

router_feedback() {
  local label="$1" color=36
  if router_terminal && (( ! ${+NO_COLOR} )); then
    if [[ "$label" == '✓' ]]; then color=32; fi
    label=$'\e['"${color}m${label}"$'\e[0m'
  fi
  print -r -- "  $label  $2"
}

# Never source the user's shell configuration. Only offer the default zsh file.
configure_router_path() (
  local rc="$HOME/.zshrc" fd answer original current
  local entry='[[ ":$PATH:" == *":$HOME/.local/bin:"* ]] || export PATH="$PATH:$HOME/.local/bin"'
  local -A before after
  zmodload zsh/system && zmodload zsh/stat || return 1
  [[ ! -L "$rc" ]] || return 1
  if [[ -e "$rc" ]]; then
    [[ -f "$rc" && -O "$rc" && -r "$rc" && -w "$rc" ]] || return 1
    zstat -LH before -- "$rc" && (( before[nlink] == 1 )) || return 1
    original=$(/usr/bin/cksum < "$rc") || return 1
    # Recognize the guarded entry and earlier manual PATH instructions.
    if /usr/bin/grep -Eq '^[[:space:]]*(\[\[ .*\|\| |(export[[:space:]]+)?(PATH|path)=).*\.local/bin' "$rc"; then
      print -r -- '     ~/.zshrc already mentions ~/.local/bin in PATH. Check it if a new terminal cannot find codex-router.'
      return 0
    elif (( $? != 1 )); then
      return 1
    fi
  fi

  print -r -- '     Add it to the end of PATH for future zsh terminals with this line'
  print -r -- "     $entry"
  print -rn -- '     Append this line to ~/.zshrc? [y/N] '
  if ! IFS= read -r answer || [[ "${answer:l}" != y && "${answer:l}" != yes ]]; then
    print -r -- '     Shell settings unchanged.'
    return 0
  fi

  # Refuse a new link, replacement or concurrent edit while awaiting consent.
  # Recheck the opened file, including edits within one timestamp tick.
  # The subshell closes the descriptor on every return.
  if (( ${#before} )); then
    sysopen -ra -o nofollow,nonblock -u fd -- "$rc" || return 1
    zstat -H after -f "$fd" || return 1
    local field
    for field in device inode nlink uid mode size mtime ctime; do
      [[ "${before[$field]}" == "${after[$field]}" ]] || return 1
    done
    current=$(/usr/bin/cksum <&$fd) || return 1
    [[ "$current" == "$original" ]] || return 1
    if (( after[size] )); then
      entry=$'\n'"$entry"
    fi
  else
    sysopen -a -o creat,excl,nofollow -m 600 -u fd -- "$rc" || return 1
  fi
  print -r -u "$fd" -- "$entry" || return 1
  print -r -- '     Updated ~/.zshrc for future zsh terminals.'
)

router_next_steps() {
  local cli=codex-router
  print
  if (( ! $1 )); then
    cli='~/.local/bin/codex-router'
    router_feedback '!' '~/.local/bin is missing from PATH.'
    if [[ -t 0 && -t 1 && -t 2 && ${SHELL-} == */zsh && "${ZDOTDIR-$HOME}" == "$HOME" ]]; then
      configure_router_path || print -r -- '     Could not safely update ~/.zshrc. Check your shell settings manually.'
    else
      print -r -- '     For future terminals, add ~/.local/bin to PATH in your shell settings.'
    fi
    print
    router_feedback '→' 'To use codex-router now in zsh or bash, run'
    print -r -- '     export PATH="$PATH:$HOME/.local/bin"'
    print
  fi
  router_feedback '→' 'Try the offline demo without an API key'
  print -r -- "     $cli demo"
  router_feedback '→' 'Set up routing in your Git project'
  print -r -- "     $cli setup"
}
