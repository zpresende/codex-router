# Changelog

## 1.2.0 — 2026-12-22

Codex Router can now update itself, reuse settings when you reinstall routing and show which worker models handled requests.

### Upgrading from 1.1.0

Keep your existing Personal and Team installations, saved keys and history. You don't need to remove routing or run setup again.

- **Standalone CLI** — Use the [one-time upgrade command](docs/reference.md#update-from-the-standalone-110-release). Version 1.1.0 predates `codex-router update`.
- **Source build** — [Rebuild the linked checkout](docs/reference.md#build-from-source) with the 1.2.0 source. To switch to a standalone release after rebuilding, run `codex-router update --use-binary`. This replaces only the shortcut.

Check `codex-router --version` and run `codex-router doctor` in an enabled project. In Team mode, make sure teammates have upgraded before committing a manifest that records reused settings or enables the worker activity hook.

### Updates and setup

- Run `codex-router update --check` to check GitHub for a newer stable macOS release. Run `codex-router update` to install it. The updater verifies the archive checksum and staged CLI version before replacing the executable. Both commands support `--json`.
- `codex-router setup` now summarizes the key source, verification result and routing status. It also walks you through hook approval and checking your first worker.
- When [reinstalling routing](docs/reference.md#reinstall-with-previous-settings), choose whether to reuse the selected mode's settings or back them up and start fresh. Scripts can use `init --reuse-settings` or `init --reset-settings`. Removal preserves reused settings. If the checkout or saved settings change during the prompt, installation stops.

### Optional worker activity

- With history enabled, run `codex-router execution on`, review the hooks in `/hooks` and start a fresh chat. Use `codex-router stats` to see [observed worker turns](docs/reference.md#worker-activity) separately from routing selections. A completed model request cannot confirm reasoning effort or task success.
- `codex-router history off` pauses both kinds of recording. `codex-router execution off` removes the extra hook. Both commands preserve existing records.
- The router refuses to open history or follow-up databases in a separate Git directory that could be staged inside the checkout. `doctor` flags the storage problem before checking credentials.

### Coding benchmark

In a [12-turn benchmark](docs/coding-benchmark-strict.md) on the 1.1.0 development checkout, we compared direct Astra High with a Sol Low coordinator and a Sol Medium worker on three JavaScript tasks. Each approach passed all 48 checks. Routing used 28.2% fewer estimated Standard credits and took 35.1 seconds longer per turn on average. The route was fixed, so the comparison excludes Decisions latency and API charges. Actual subscription quota and billing were not measured.

## 1.1.0 — 2026-12-20

You can now install Codex Router on macOS without Bun, use it privately in a shared repository and see which profiles Decisions selected.

### Installation and setup

- The [macOS installer](README.md#start) selects the Apple Silicon or Intel binary and verifies its checksum and version. Building from source remains available.
- `codex-router setup` links to API key creation, explains the restricted Decisions permission and gives guidance on spending limits. The optional key test estimates its cost when the API reports input tokens.
- `codex-router doctor` checks the CLI, Git, project settings, hooks, workers and active key source offline. Use `--json` for automation.

### Personal and Team modes

- `codex-router init --personal` leaves `AGENTS.md` untouched and excludes generated files from normal Git staging. Personal settings and temporary copies stay in the worktree's Git metadata, so switching branches preserves private notes.
- `codex-router init` and `codex-router init --team` keep the shared project workflow. Installation and `status` flag ignored Team files and exposed Personal files.
- Run `codex-router status` to find the active settings file. [Linked worktrees](docs/reference.md#worktrees-and-branch-switches) have independent Personal settings, history, follow-up hints and project key selection.

### Routing and usage

- The coordinator is asked to announce the selected model and reasoning effort in its first progress update and on retry. Set `"showRoute": false` to skip this. Check the Codex subagent panel to verify execution.
- History remains off by default. Use `codex-router history on` to start recording and `codex-router history off` to stop without deleting records. Turning it off while a request is pending skips that entry.
- `codex-router stats --days 7` shows profile counts, manual checks, retries, latency and estimated Decisions cost for reported input tokens. It flags partial coverage. Use `--json` for machine-readable output. The report does not measure ChatGPT subscription savings.
- A locked or damaged history database now produces a warning and preserves the selected worker.

### Upgrading from 1.0.0

Existing 1.0.0 projects continue in Team mode. Keep their project files, Keychain entries and history. Older records that cannot distinguish a submitted prompt from a manual check appear as **Unknown**.

To switch from the 1.0.0 source installation to the precompiled CLI, run `zsh scripts/setup.command --unlink` from the checkout that owns the shortcut, then run the [installer](README.md#start). If you prefer to build from source, [rebuild the linked checkout](docs/reference.md#build-from-source) using the 1.1.0 source. Confirm `codex-router --version` prints `1.1.0` and run `codex-router doctor` in each enabled project.

## 1.0.0 — 2026-12-19

First release of Codex Router for macOS. Routing stays off until you enable it in a Git project. Your global Codex settings stay unchanged.

### Routing

- GPT-6 Luna uses OpenAI Decisions to choose one of ten worker profiles for each text prompt. GPT-6.2 Sol and GPT-6.3 Astra each support five reasoning efforts from Low to Max.
- The coordinator delegates the task, checks the result and can request one stronger worker if the first attempt falls short because of complexity.
- Add project context and directory-specific notes. The router sends the project note and the most specific matching directory note with the submitted text. Decisions requests can consume API credits.
- Optionally reuse the last recommended model and effort as a follow-up hint for 30 minutes. Optional local history records routing metrics without saving prompts or answers.

### Setup and project management

- Run `codex-router setup` to save a default or project-specific API key in macOS Keychain. Key verification and project activation each require confirmation.
- Check for installation conflicts with `init --dry-run`, inspect a request offline with `preview --defaults` and check the installed version with `--version`.
- Use `status` to check managed files and worker profiles. Routing stops if the installation is inconsistent or the selected credential is unavailable. Removal preserves edited project settings, saved keys and history.

### Upgrading from a test build

Before replacing the old executable, use it to run `codex-router remove /path/to/project` for each enabled project. Move any retained `.codex/router.json` aside. After [installing 1.0.0](README.md#start), run `codex-router init /path/to/project`, reapply your settings and review the new hook in Codex.
