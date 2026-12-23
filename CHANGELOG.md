# Changelog

## 1.6.0 — 2026-12-23

Run `codex-router` to open an interactive menu. In a project with routing installed, the menu becomes a dashboard where you can review activity, configure tracking and pause or resume routing.

### Upgrading from 1.5.0

- **Homebrew** — Run `brew upgrade codex-router`.
- **Standalone macOS CLI** — Run `codex-router update`.
- **Source build** — [Rebuild the linked checkout](docs/reference.md#build-from-source) with the 1.6.0 source.

Existing Personal and Team installations keep their settings, keys, history and pause state. You can skip setup. Check that `codex-router --version` prints `1.6.0`, then run `codex-router check` in your project.

### Dashboard and command help

- The [dashboard](docs/reference.md#common-commands) shows hook and worktree warnings and repeats them before you resume routing. If the checkout or routing settings change while you confirm a tracking, pause or resume action, the dashboard stops and asks you to review the project again.
- Use `codex-router setup --help` or `codex-router help setup` for help with a single command. Running `codex-router` without arguments still prints help when any stream is redirected.

### Compatibility and setup

- [`codex-router check`](docs/reference.md#before-setup) checks Codex availability, Git checkout identity, installation options and local storage paths without reading keys, opening databases or sending requests. Use `--json` for scripts. Exit status 1 means something needs review.
- In a new project, setup checks for Codex before reading credentials. If the CLI is missing, you can view installation instructions, check again or set up only the key. After setup, you can start [guided verification](docs/reference.md#verify-your-first-routed-prompt) in an enabled, unpaused project.
- Joining a Team project with [Homebrew](docs/reference.md#homebrew)? The menu offers to create the missing hook shortcut through setup and preserves conflicting files and links.

### Demo, playground and support

- The [offline demo](docs/reference.md#offline-demo) adds **Upload labels**, a two-turn recording from the 1.4.0 development benchmark showing how a follow-up moved Sol from Medium to High effort.
- The [playground](docs/reference.md#routing-playground) explains effort choices and why live selection may be unavailable. In a project without routing, you can discard the draft and go straight to setup.
- The [support guide](SUPPORT.md) and GitHub issue forms help you troubleshoot and report problems without sharing keys or private project data.

## 1.5.0 — 2026-12-22

Pause routing in one checkout, watch recent selections in your terminal and try your own prompts in the routing playground without starting a worker.

### Upgrading from 1.4.0

- **Homebrew** — Run `brew upgrade codex-router`.
- **Standalone macOS CLI** — Run `codex-router update`.
- **Source build** — [Rebuild the linked checkout](docs/reference.md#build-from-source) with the 1.5.0 source.

Existing Personal and Team installations keep their settings, keys and history. You can skip setup. Check that `codex-router --version` prints `1.5.0`, then run `codex-router doctor` in an enabled project.

### Routing controls and activity

- Use [`codex-router pause` and `codex-router resume`](docs/reference.md#pause-and-resume-routing) to switch routing off and back on for one checkout. Keep the hook enabled. While paused, it asks the main chat to handle new prompts directly and skips Decisions, follow-up hints and recording. Work already underway can finish.
- [`codex-router activity`](docs/reference.md#watch-routing-activity) shows the last three recorded prompt selections and the last three worker observations separately. Use `--watch` to follow changes or `--json` for one snapshot. History and worker tracking remain opt-in.
- With route updates enabled, the router now asks the coordinator to name the returning worker only when its identity is confirmed and the requested format allows it.

### Setup and verification

- `codex-router setup` now shows two numbered steps when project activation is available. Choose a key first, then select an available routing mode or leave routing off by default.
- [`codex-router playground`](docs/reference.md#routing-playground) lets you edit examples and explore profiles offline. Comparing a prompt with Decisions requires an enabled checkout and approval for each potentially billable request. Multiline pastes are rejected to prevent sending a partial draft.
- [`codex-router verify`](docs/reference.md#visual-walkthrough) automatically displays the result for the exact one-time prompt. You still approve the hook and confirm the worker in Codex. The guide rejects duplicate results and stops if the checkout, installation or routing settings change.
- A pause, checkout replacement or change to the Git metadata location during credential lookup blocks transmission to Decisions.

### Benchmarks and release checks

- In the [mixed workload benchmark](docs/mixed-benchmark.md) on the 1.4.0 development checkout, all three approaches passed 51/51 checks. Current routing used 30.0% fewer estimated Standard credits than direct Astra High and took 31.4 seconds longer per turn on average after adding matched Decisions latency to replays. Actual quota and billing were not measured.
- The [shorter handoff](docs/handoff-comparison.md) and grouped worker checks stayed experimental. Neither improved overall completion time in these trials.
- [GitHub Actions](docs/evaluation.md#github-actions) checks locked dependencies, offline tests, macOS packaging and native installation on Apple Silicon and Intel. A separate job validates published downloads without executing them.

## 1.4.0 — 2026-12-22

Compare routing activity across two periods, explore five offline scenarios and follow an illustrated guide to verify your first worker.

### Upgrading from 1.3.0

Run `codex-router update` for the standalone macOS CLI. For a source installation, [rebuild the linked checkout](docs/reference.md#build-from-source) with the 1.4.0 source. Existing Personal and Team installations pick up the revised coordinator instructions automatically. Your project files, keys and history stay in place. You can skip setup.

Check that `codex-router --version` prints `1.4.0`, then run `codex-router doctor` in an enabled project.

### Installation and first run

- The standalone and source installers show progress by stage. Interactive downloads show a progress bar, and source builds summarize passing tests while keeping failures visible. Redirected logs retain the full test output.
- `codex-router setup` explains [Decisions costs and data sharing](docs/reference.md#costs-and-spending-limits) before key selection and recommends Personal mode for a first try when available.
- `codex-router demo` adds [four scenarios](docs/reference.md#offline-demo) to the original five-turn chat. Compare direct and routed runs of two coding sessions, explore controlled retry cases or see how to recover from a simulated access error.
- `codex-router verify` separates blockers from warnings in the terminal and JSON. The [illustrated walkthrough](docs/reference.md#visual-walkthrough) shows how to check hook approval, worker selection and completion.

### Usage and worker handoff

- `codex-router stats --compare` compares the last seven days with the preceding seven. Use `--days N` to change both periods. The [report](docs/reference.md#compare-recorded-usage) separates prompt selections, manual checks, retries and observed worker activity. It shows estimated Decisions costs and token coverage. [Personal subscription savings remain unknown](docs/usage-reporting.md).
- The revised instructions ask the coordinator to delegate first and check the worker’s evidence without repeating completed work. In a [four-turn Team trial](docs/coordinator-latency.md) on the 1.3.0 development checkout, the worker started 1.32 seconds sooner on average. Total turn time improved in only one of the two pairs.
- Benchmarks now [measure dispatch, worker activity and final reporting](docs/evaluation.md#measuring-the-handoff). Automatic session replay rejects a Decisions request that took longer than the recorded dispatch interval.

### Compatibility and packaging

- The [Codex engine bundled with ChatGPT desktop](docs/desktop.md) ran Team and Personal workers in controlled tests with fixed Decisions responses. The desktop interface and live classification through the app remain unverified.
- Install from the [public Homebrew tap](https://github.com/zpresende/homebrew-tap) with `brew install zpresende/tap/codex-router`. The formula uses the same macOS archives as the standalone installer. Release packaging rejects unsafe output paths, and the CLI checks that the [hook shortcut](docs/reference.md#homebrew) follows Homebrew upgrades.

## 1.3.0 — 2026-12-22

You can now try routing offline, keep existing Codex hooks and verify your first routed prompt. New terminal commands help you explore routing history, forget saved keys and uninstall the CLI.

### Upgrading from 1.2.0

Run `codex-router update` for the standalone macOS CLI. If you use a source link, [rebuild the linked checkout](docs/reference.md#build-from-source) with the 1.3.0 source. Existing Personal and Team installations, keys and history stay in place. You can skip setup.

Check that `codex-router --version` prints `1.3.0`, then run `codex-router doctor` in an enabled project. Before committing a Team installation that shares an existing hook file, make sure your teammates have upgraded too.

### Installation and first run

- Both installers can [add `~/.local/bin` to PATH](docs/reference.md#using-codex-router-in-your-terminal) in interactive zsh terminals. The edit requires confirmation and keeps existing commands first.
- Run `codex-router demo` to step through a [recorded five-turn chat](docs/reference.md#offline-demo). It works outside Git without an API key, network access or subscription turns.
- `setup` checks for [project conflicts](docs/reference.md#resolve-setup-conflicts) before reading keys and offers only available installation modes. It rechecks the checkout after the final Keychain read and restores the previous default if switching away from a project key fails.
- `codex-router verify` starts with offline diagnostics and guides you through [hook approval, worker selection and execution checks](docs/reference.md#verify-your-first-routed-prompt). Only the prompt you choose to submit in Codex uses API credits and subscription capacity.

### Existing Codex hooks

- [Team mode](docs/reference.md#existing-codex-hooks) can append router groups to an existing `.codex/hooks.json`. Removal preserves other groups and their formatting. Personal mode leaves existing JSON untouched and uses a new local `.codex/config.toml` when that path is free.
- Setup and diagnostics flag duplicate router commands and incompatible hook files. Review `/hooks` before enabling routing. Matching hooks can run concurrently, so another hook cannot reliably screen a prompt before Decisions receives it. In linked worktrees, Codex may load hooks from the main checkout.

### Statistics and removal

- Use `codex-router stats --interactive` to [browse profiles, recent selections and observed worker activity](docs/reference.md#monitoring), change the time range or refresh. Plain `stats` stays noninteractive and piped output stays JSON.
- `codex-router key remove` [forgets a project or default key](docs/reference.md#forget-a-saved-key) in macOS Keychain. The key remains active at OpenAI. Plain `codex-router remove` still removes only project routing.
- Run `codex-router remove` in other enabled checkouts first. In the last checkout, [preview removal](docs/reference.md#uninstall-the-cli) with `codex-router uninstall --dry-run`, then run `codex-router uninstall` to review and confirm. Keys are kept by default. Broken Git metadata or leftover router commands without a manifest stop uninstallation.

### Automatic routing benchmark

In [two three-turn development sessions](docs/session-benchmark.md) on the 1.2.0 development checkout, direct Astra High and automatic routing each passed all 73 checks. Decisions selected Sol High every time. Including coordination, routing used 12.3% fewer estimated Standard credits and took 47.6 seconds longer per turn on average. The separate API cost estimate was $0.000473 for six Decisions requests. We didn't measure actual subscription quota or billing.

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
