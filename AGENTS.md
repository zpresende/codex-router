# Developing Codex Router

Work directly in this repository. Keep routing off here. The coordinator instructions in
`src/installation.ts` belong only in projects that explicitly opt in. See [README.md](README.md)
for setup, CLI usage and project settings.

## Design

Route each new text prompt to the least costly reliable worker, balancing quality, latency and
subscription usage.

- `src/cli.ts` handles commands and the Codex `UserPromptSubmit` hook. Return the
  selected profile as developer context or block with a safe, actionable reason on failure.
  Unless `showRoute` is false, ask the coordinator to surface the selection and
  credit the returning worker only when confirmed and the requested format allows. Reserve
  `systemMessage` for warnings. Use the per-turn handoff in `src/installation.ts` to
  delegate first, wait for the worker without polling and check returned evidence
  without repeating completed work. Preserve follow-up context, requested formats and
  the retry rules in both modes. Keep the installed Team block stable.
- Load `src/home.ts` only with no arguments in a fully interactive terminal. Preserve
  redirected help and process command help before any command side effects. Keep the
  dashboard read-only until a user chooses an action. Show hook and worktree notices
  on the dashboard and before resume. Share the private checkout, status and full
  settings revision with verification. Recheck after confirmation before changing
  tracking or pause state. Offer setup for a missing shortcut only after validating
  the active Homebrew formula and its destination without writing.
- `src/readiness.ts` shares Codex, checkout identity and storage checks with doctor.
  Keep `check` credential-free and read-only. Validate pause storage even when both
  databases are off. Offer key-only setup when Codex is missing. Launch verification
  from setup only by explicit choice for a non-paused installation.
- `src/doctor.ts` runs read-only local diagnostics. Reuse the installation checks and
  credential selection order. Skip credential lookup on local failures. Report only the
  key source. Never open databases, run workers or send requests during diagnosis.
- Load `src/update.ts` only for explicit updates. Pin the native archive and SHA256SUMS
  to the same stable GitHub tag. Verify the checksum and staged version before atomic
  replacement. Never downgrade or follow a source link for writing. Switching a link to
  a release requires `--use-binary`. Keep `--check` read-only and use mocked downloads
  and temporary homes in tests. The installer only upgrades known 1.1.0 binaries with
  the explicit `--upgrade-1.1.0` option.
- Load `src/cleanup.ts` only for `key remove` and `uninstall`. Keep plain `remove`
  scoped to project files. Preview uninstall without reading keys. Require interactive
  confirmation and keep all keys by default. Address selected Keychain items directly,
  rechecking the checkout and saved value before deletion. Reuse project removal checks,
  then forget approved keys and remove the verified installed executable or link last.
  Stop on Git discovery errors or orphaned router commands in JSON or inline hooks.
  Preserve source checkouts, other worktrees, local records, backups and shell settings.
  Test with injected stores and disposable homes only.
- Homebrew owns its formula and updates. Generate the tap formula alongside both macOS
  archives using the same version and digests. Test in a disposable Homebrew prefix.
  Project setup and init may link the user shortcut to the verified active formula's
  stable opt path. Require that same link during diagnostics and routing, even if a
  pinned keg resolves to the current executable. Never replace a conflict or create
  links during dry runs. Uninstall
  removes only the verified shortcut and directs users to Homebrew for package removal.
- `src/terminal.ts` formats interactive output. Respect `NO_COLOR`, keep hook responses and
  piped command results machine-readable, and mask API keys with at most eight dots. Show
  only recognized shortcut prefixes and fixed labels in menus. Support up and down arrows
  and require Return to confirm. Default to skipping verification and leaving routing off.
- Load `src/demo.ts` only for `demo`. Embed only paraphrased prompts and verified outcomes.
  Distinguish recorded sessions, controlled worker tests and simulated API responses.
  Check timings and estimated credits against the saved benchmark in tests. Keep the demo
  independent of Git, credentials, workers, network and local history.
- Load `src/playground.ts` only for the interactive `playground` command. Keep examples,
  visible draft editing and profile exploration offline. Reject multiline pastes before
  a partial draft can reach live review. Check fixed targets against
  independent evaluation cases. Never infer a live selection from an example or a pick.
  Require an enabled checkout and explicit credit confirmation for each live request.
  Recheck identity and effective settings before and after credential lookup. Send
  only the prompt and applicable notes, without picks or previous selections. Never
  start workers or access routing history or follow-up storage from the playground.
- Load `src/verify.ts` only for `verify`. Start with doctor and default to finishing
  offline. Separate local passes, warnings and blockers in the terminal and JSON.
  Warnings require review. Blockers stop the guide before it can offer a prompt.
  Keep the illustrated walkthrough in sync with the guide and use only an incomplete
  example check code. Never submit the test, start Codex or change settings from the guide.
  Only the user submits the synthetic prompt after reviewing trust and credits.
  `src/probe.ts` matches that exact one-time prompt in the same checkout through a
  private temporary Unix socket. Send only an outcome digest. Keep ordinary hooks
  free of socket I/O and preserve routing if reporting fails. Display matching results
  automatically and keep listening through manual worker confirmation in Codex.
  Match the untrimmed prompt exactly. Reject duplicates and recheck the checkout,
  installation and full validated settings before accepting confirmation. Keep notes
  and the settings digest out of reports.
  Keep results in memory and close the socket on completion or cancellation.
- `src/credentials.ts` handles interactive `setup` and credential selection. Use the environment
  override, then the checkout's Keychain item, then the shared item. Stop on invalid or
  inaccessible credentials. Explain API costs and data sharing before key selection.
  Keep key scope separate from routing mode and recommend only available modes.
  Show the two numbered steps only when setup can offer project activation.
  Lead project summaries with routing status. Offer only available init commands
  when routing is off and reserve verification guidance for installed projects.
  Verify before saving only when the user confirms credits and
  authorizes one synthetic check. Recheck the active account and checkout after verification,
  including when keeping a saved key. Ask separately before enabling project routing.
  Recheck after the final Keychain read before each setup mutation. Roll back a new
  default if the project key cannot be removed safely.
  Before credential access, validate existing installations or run both mode preflights.
  Share conflict checks with doctor. Offer only available modes and keep routing off by
  default. Recheck before testing and saving. Report retained keys on late installation
  failures. Use local status for the final setup summary. Distinguish key verification,
  installation and manual hook approval.
- `src/decision.ts` uses native fetch and GPT-6 Luna via Decisions. Validate named answers against
  the offered Sol/Astra and effort choices. Never silently substitute a profile.
- `src/installation.ts` defines the generated files and manifest schema. During development,
  update templates and tests together. Previous test installations need no migration support.
  Team mode (plain `init` or `--team`) puts coordinator instructions in `AGENTS.md`.
  Personal mode (`init --personal`) sends those instructions only through the submission
  hook. Keep its exact exclusions in a self-ignoring `.codex/.gitignore` per checkout.
  Verify Git visibility on install and status, keeping index checks off the submission path.
  Never stage files, hide unrelated changes or modify shared Git settings. Store Personal
  settings in `codex-router-settings.json` in the worktree-specific Git directory. Team
  settings use `.codex/router.json`. Stage temporary settings writes in Git metadata.
  If a separate Git directory is stageable, only Team history opt-out may use a private
  external temporary directory on the same filesystem. Preserve edited and reused settings
  on removal. Key scope and installation mode are independent.
- `src/hooks.ts` validates project hook groups and detects duplicate router commands.
  Match Codex hook discovery for JSON root fields, nullable options and MCP inputs.
  Leave existing TOML alone. In Team mode append separate groups to shared JSON and
  remove only the exact generated groups. Keep other commands, order and formatting
  intact. Pin the router template in the manifest without storing user hook contents.
  Personal mode must never edit or hide an existing hook file. Use a newly generated
  local config for inline hooks when JSON already exists. If both files exist, explain
  why Personal is unavailable. Warn that concurrent hooks cannot screen prompts before
  Decisions starts. Warn in linked worktrees that Codex can load hooks from the main
  checkout. Review hook discovery with offline `hooks/list` in disposable homes.
  On Macs with ChatGPT desktop installed, `bun --no-env-file tests/desktop.ts --offline`
  checks the bundled engine without starting a chat. Append `--cli` to test the Codex
  executable on PATH instead. Keep these checks in disposable homes and report
  [worktree discovery](docs/verification.md) separately from desktop UI verification
  and live Decisions testing.
  For [per-prompt override research](docs/overrides.md), run
  `bun --no-env-file tests/overrides.ts --offline` with the same optional `--cli` flag.
  Use isolated homes, an offline loopback provider and a trusted blocking hook.
  Require a matching blocked event for each synthetic turn. Keep worker labels in
  prompt text untrusted.
- `src/project.ts` manages preflight, installation, status and removal. Require an explicit
  choice before reusing or resetting valid settings for the selected mode. Recheck the
  filesystem identities of the checkout, .git entry and Git directory, plus the saved
  settings after prompting. Back up settings in worktree Git metadata before
  resetting them and roll back failed installs. Keep notes out of menus, results and manifests.
  The target coordinator (Sol Low by default) delegates the full task, passes context and
  checks evidence. Workers execute directly. Allow one stronger attempt for complexity only.
  Never retry a refusal or missing permission or information.
- Keep `pause` and `resume` local to the installed checkout. Use the private
  `codex-router-paused` marker in worktree Git metadata for both modes. Reject
  unsafe markers and clear the verified marker during project removal. Leave the
  Team block, hook files, settings and records unchanged. While paused, supply
  a direct-work instruction for this turn only, before credentials or follow-up
  storage. Skip worker observations, block live selection and verification, and
  keep previews and stored stats available. Recheck checkout identity and pause state
  after key lookup. Validate the target of a .git file even if its inode is unchanged.
- `src/history.ts` stores opt-in routing metrics in Bun SQLite under Git metadata. Reuse
  the checkout and metadata paths from one Git lookup per submission. Keep evaluation
  timings numeric and separate from normal hook output and stored history.
  Reject stageable Git metadata before opening either database, including for stats,
  follow-ups and worker observations. Keep stats read-only. Distinguish submissions,
  manual routes and retries. Estimate
  Decisions cost only for reported input tokens and show coverage. History toggles edit
  only the active history setting and preserve existing records. Recheck the preference
  after Decisions responds. Warn on history failures without discarding a validated route.
- Load `src/activity.ts` only for `activity`. Validate the local installation and read
  the three latest prompt selections and worker observations independently in one
  read-only snapshot. Filter manual, retry and unknown sources before limiting.
  Keep `--watch` bound to one checkout, close the database between refreshes and
  print only changed displays. Redirected output returns one JSON snapshot.
  Never infer hook approval, current execution, effort or success from local records.
- `src/stats.ts` formats terminal reports from the existing read-only snapshot. Keep
  plain `stats` noninteractive and piped output JSON. In `stats --interactive`, reuse the
  snapshot until refresh or a range change. Fit narrow terminals and distinguish
  missing token counts from zero. Keep worker observations separate from selections.
  For `stats --compare`, read two adjacent, equal UTC periods in one snapshot. Separate
  prompt selections from other sources and keep subscription savings unknown. Never infer
  personal savings from model choices, worker activity or differences between periods.
- `src/execution.ts` observes completed child sampling requests only when history and
  the optional asynchronous PostModelRequest hook are enabled. Keep the default hook
  unchanged. Toggle the hook and its manifest digest together. Store only a scoped
  turn hash, role, model category and timestamp. Never join child turns to selections
  by proximity or claim actual effort or task success from a model request.
- `src/followups.ts` keeps opt-in, short-lived profile hints separate from metrics. Match the
  same chat and effective project notes. Let Decisions judge continuity in the same request
  using only the previous model and effort as a hint. Avoid language-specific phrase lists.
  Never read transcripts or store raw identifiers. Only send the base note and the most
  specific configured directory note to Decisions.

Codex must trust the project and hook. Instructions tell the coordinator to delegate, limit
retries and prevent workers from delegating again. A route or history entry proves selection
only. Verify actual model, effort and execution separately when testing integration.

## Protect project data

- Preserve global preferences, existing project configuration and unrelated instructions.
  Keep installs reversible. Reject conflicts and symlinks, roll back failed edits and test
  removal against current manifests and generated instructions. Preserve permission bits on
  replacement and rollback. Validate the installation before credential lookup and before
  live routing, even if edited settings survived removal. Reject disabled hooks and multi-agent
  support. Use the quoted `$HOME/.local/bin/codex-router` shortcut in generated commands.
  Preserve hand edits, history and all Keychain items during removal.
- Keep Codex signed in with ChatGPT. Use macOS Keychain or `DECISIONS_API_KEY` for Decisions
  only. Keep keys out of files, logs and Git. Never log prompts, context or raw responses.
  Preview prints its input. Use synthetic text.
- Live classification sends submitted text and configured context and can spend API credits.
  Require explicit authorization, check credits and use an isolated project for live tests.

## Development and review

- Use Bun 1.4.3 and strict TypeScript 7. Use type-only imports, narrow unknown inputs, check
  indexed access and avoid explicit `any`. Validate external data with Zod 4, the sole direct
  runtime dependency. Explain additions against startup cost and maintenance burden.
- Cover behavior changes in `tests/router.test.ts` with Bun Test, injected responses and
  disposable Git repositories. Exercise failures and preservation as well as success.
- Keep synthetic targets in `tests/cases.ts` independent of classifier output. Check coverage
  with `bun --no-env-file tests/evaluate.ts --offline`. The pilot follows real recommendations.
  Use the separate continuity suite to vary the prior profile independently of earlier
  responses. See the [evaluation guide](docs/evaluation.md#live-run-sizes) for live run sizes.
- `tests/outcomes.ts` runs real subscription worker trials only on explicit request. Keep
  comparisons separate from Decisions classification. Use disposable read-only projects,
  ephemeral sessions, the generated worker instructions and answer keys fixed in advance.
  Cross-check calibration keys offline in `tests/outcome-keys.ts`. For diagnosis and schedules,
  run each profile twice, reversing the order on the second pass.
  Verify the active profile and turn evidence. Retain scores, timing and usage only.
- `tests/benchmark.ts --offline` replays the subscription pilot. Its `--workers` mode
  requires explicit authorization for four real ChatGPT turns. The separate
  `--workers coding` suite needs authorization for 12 turns. Check frozen cases
  with `--offline coding` first. Keep solutions and cases outside trial projects.
  Grade returned functions in the disposable JavaScriptCore helper only. Deep-freeze
  inputs and compare native values and own properties before any JSON conversion. Never
  evaluate them in Bun or retain source. Keep the route fixed,
  Decisions offline and diagnostic hooks in disposable homes. Include coordinator and
  retry usage, check the resolved profiles and suppress savings if any answer fails.
  Accept completion only for a verified child in the same coordinator turn, from
  its lifecycle event or an explicit completed child status in a coordinator wait.
  Freeze timing and results at coordinator completion. Measure first worker start, the
  worker window, final reporting and completed waits in the benchmark only. Leave the
  last two time intervals unknown if completion evidence arrives late. Bound any
  additional wait and reject missing evidence without starting another turn.
  Split dispatch at a single completed submission hook in the parent turn before
  the first verified child. Keep coordinator and startup time together. Never retain
  call IDs or messages. Report coverage separately for each split.
  Label Standard rate estimates separately from actual quota and billing.
- `tests/handoff.ts --offline` checks the pagination fixture and comparison schedule.
  Require explicit approval for `--workers` (eight ChatGPT turns). Compare current
  and compact handoffs in both modes, reversing order within each. Keep the candidate
  in the benchmark only. Use the fixed Sol Low coordinator, Sol Medium worker and
  at most one Astra High complexity retry. Require verified execution and strict
  grading. Judge full turns separately from dispatch. Never call Decisions.
- `tests/sessions.ts` separately compares matched three-turn chats with live first
  selections. Check `--offline` first. Require explicit permission for 12 subscription
  turns, up to one stronger worker per routed turn and six Decisions requests, plus
  confirmed credits before `--workers --credits-checked`. Keep the Decisions credential
  in the runner. Accept only the expected synthetic submission once per step through
  the private socket. Check hint continuity and fresh child evidence. Reconcile
  per-turn usage against cumulative totals and report Decisions estimates separately.
  Decisions latency must fit within the submission interval when measured, otherwise
  within dispatch time or, for older measurements, the full turn.
  The only retry is fixed Astra Max for complexity. Preserve the fixed-route benchmark.
- `tests/mixed.ts` compares direct Astra High, current routing and guidance to group
  independent worker checks. Run `--offline` first. Require separate approval for
  18 subscription turns and six Decisions calls plus confirmed credits before
  `--workers --credits-checked`. Reuse the exact live profile on the paired replay,
  including follow-up hints. Keep the guidance in disposable projects only. Count
  coordinator and worker requests separately, including any complexity retry. Treat
  missing child command events as unknown. Report observed time separately from
  estimates that add Decisions latency to replays. Never restart a partial run
  without a new budget.
- Keep `bun.lock` in sync with dependency changes. Clean installs use
  `bun install --frozen-lockfile --ignore-scripts`. Keep [CI](.github/workflows/ci.yml) read-only
  with actions pinned by commit. Run offline checks and native installer tests on both
  standard macOS architectures. Verify releases with `bun --no-env-file tests/release.ts`
  after packaging. The published check validates downloads without executing them.
- Run `bun run check` for type checking, Oxlint, Oxfmt check-only and offline tests. Verify
  packaging changes with `bun run build` for the standalone executable. Review changes to
  `scripts/` carefully. The source installer creates a checkout in `~/.local/share/codex-router`
  and links the binary in `~/.local/bin`. The precompiled installer writes a standalone file
  there. Run `bun run package:macos` to prepare both architectures, the versioned download
  URLs and checksums in `dist/macos/`. Reject linked directories and unsafe file destinations
  for all assets and the formula before building and again before replacing any files.
  Test the generated installer with `--local` and use
  mocked downloads in offline tests. See [release packaging](docs/reference.md#prepare-macos-release-assets).
  Test installation, linking and unlinking with a temporary home and isolated PATH. Both
  installers use `scripts/install-path.zsh`, embedded in the standalone release at packaging
  time. Keep download progress bars and test summaries interactive. Preserve failure
  details and full redirected logs. Offer the PATH edit only in an interactive zsh
  environment when needed. Require explicit consent, preserve command priority and
  existing startup file content, and skip unsafe files. Never source the user's startup
  files. The enable script only calls `init`.
  Test credential flows with injected stores and requests. The piped `key` command overwrites
  the shared key without confirmation.
- Before handoff, review the diff and untracked files, update affected docs and report checks,
  failures and unverified assumptions.
- Keep local Git changes focused. The CLI and worker trials read the version from
  `package.json`. Update `CHANGELOG.md` with each version bump and keep historical reports
  labeled with the version tested. Get explicit permission before publishing or pushing.

Update this guide when durable decisions, safeguards or workflows change. Keep session notes
in the handover or review.
