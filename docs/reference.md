# Codex Router reference

[Quick start](../README.md#start) · [API keys](#set-up-your-api-keys) · [Routing policy](#routing-policy) · [Project settings](#project-settings-and-monitoring) · [Removal](#installation-checks-and-removal)

## Installation options

### Precompiled macOS installer

The [one-line command](../README.md#start) executes a shell script from the latest GitHub release. To inspect it first, download `install.sh` from the [release assets](https://github.com/zpresende/codex-router/releases/latest), read it and run `/bin/zsh -f install.sh`. The script downloads the binary from the exact version embedded in the installer.

For offline installation, put the matching compressed file next to `install.sh` and run `/bin/zsh -f install.sh --local` from that folder. Keep the original filenames.

| Mac                                             | File                           |
| ----------------------------------------------- | ------------------------------ |
| Apple Silicon, including Terminal under Rosetta | `codex-router-darwin-arm64.gz` |
| Intel                                           | `codex-router-darwin-x64.gz`   |

Both paths verify the archive against the SHA-256 digest in the installer before unpacking it. The installer checks the CLI version before placing the executable in `~/.local/bin`. It uses no administrator privileges. The builds use ad hoc signatures and have no Apple Developer ID or notarization. The checksum checks integrity against the downloaded script. You still need to trust the release source.

If the installer finds an existing command, check `command -v codex-router` and `ls -l ~/.local/bin/codex-router`. It leaves existing files and links intact. When [upgrading from 1.0.0](../CHANGELOG.md#upgrading-from-100), unlink the old CLI and keep routing installed in your projects.

### Build from source

Use Bun 1.4.3 or compatible, Git and a current Codex CLI signed in with ChatGPT. The source targets TypeScript 7.0.2. Zod 4 is the sole direct production dependency.

For a new installation, [download and extract the source ZIP](../README.md#start). Run `zsh scripts/setup.command` from the extracted source directory. The installer prepares a checkout in `~/.local/share/codex-router`, runs the checks, builds the executable and creates a link at `~/.local/bin/codex-router`. You can then run `codex-router` from any directory under your user account. Credentials and project routing are separate.

The installer refuses to overwrite an existing checkout, command or unrelated link. When you run it from a Git checkout, it clones the committed version. It copies a local dependency tree if available or uses Bun to install packages.

**Already have a checkout?** If the executable is built, run `zsh scripts/setup.command --link` from that checkout. To build and link from scratch, run the following commands.

```sh
bun install --ignore-scripts
bun run check
bun run build
zsh scripts/setup.command --link
codex-router --version
codex-router --help
```

If your shell cannot find the command, add `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` and open a new terminal. The installer prints this instruction when needed and leaves shell startup files unchanged.

Rebuilding the executable updates the command automatically. Hooks and retries use the quoted shortcut `"$HOME/.local/bin/codex-router"`. Codex expands the home directory at runtime, so the generated files contain no local username or checkout path. Each user needs a working shortcut, even if Codex starts with a minimal PATH.

Before uninstalling, run `codex-router remove /path/to/project` in each enabled project. Then run `zsh scripts/setup.command --unlink` from the same checkout. Unlinking alone leaves the executable, project hooks and Keychain entries intact, but hooks cannot run until you restore the shortcut.

### Update the CLI

Run `codex-router update --check` to compare the installed version with the latest stable release on GitHub. Run `codex-router update` to install a newer version. Both commands work outside a Git project and accept `--json`. A successful check exits with zero whether or not an update is available. Read `updateAvailable` to decide whether to update.

The updater uses the release tag for both the native macOS archive and `SHA256SUMS`. It verifies the archive digest before unpacking, runs the staged CLI with `--version` and replaces the installed file in one rename. An older release never replaces a newer version. You still need to trust the GitHub release publisher. The updater does not run a downloaded install script, contact Decisions or read Keychain.

For a **source link**, update the source yourself and [rebuild the checkout](#build-from-source) to keep using it. Starting with 1.2.0, you can switch to a standalone release with `codex-router update --use-binary`. This replaces only the shortcut, even when the version matches. The source checkout stays intact. A future rebuild there will no longer change the global command.

Check the [release notes](https://github.com/zpresende/codex-router/releases) for project changes and run `codex-router doctor` in an enabled project after updating. The updater keeps existing project installations, settings and local records in place.

### Update from the standalone 1.1.0 release

Version 1.1.0 has no update command. To upgrade the standalone CLI, check that the [latest release](https://github.com/zpresende/codex-router/releases/latest) is 1.2.0 or newer, then run this command once.

```sh
(installer=$(/usr/bin/curl -qfsSL --proto '=https' --proto-redir '=https' https://github.com/zpresende/codex-router/releases/latest/download/install.sh) && /bin/zsh -f -c "$installer" installer --upgrade-1.1.0)
```

The installer recognizes the two published 1.1.0 executables by SHA-256 and refuses unrelated files and links. Future updates use `codex-router update`. For the earlier source release, see [upgrading from 1.0.0](../CHANGELOG.md#upgrading-from-100).

### Prepare macOS release assets

Run `bun run check` and `bun run package:macos` on macOS with the Bun version pinned in `package.json` and the Xcode command line tools. Bun may download the other architecture's runtime. The packaging script builds both targets in a temporary directory, verifies each architecture and signature, and checks the native CLI version. It writes the following four files to `dist/macos/` without publishing them.

- `install.sh` includes the release version and both compressed file digests.
- `codex-router-darwin-arm64.gz` and `codex-router-darwin-x64.gz` contain the standalone executables.
- `SHA256SUMS` covers the installer and both archives. Run `shasum -a 256 -c SHA256SUMS` from the output directory.

Test `install.sh --local` with a disposable home and isolated PATH on each supported architecture. For an authorized release, attach all four files from the same build to the matching `v<version>` GitHub release. The source file `scripts/install-macos.sh` is a template and cannot install a release by itself.

## Set up your API keys

Run `codex-router setup` to get started. Codex Router uses an OpenAI API key to choose a model and reasoning effort for each task. Keep Codex itself signed in with ChatGPT.

Outside a Git project, setup lets you save a **default API key**. Each project uses that key unless you give it its own. If you want a key for just one project, run setup in that project's folder.

| Command                               | What it does                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `codex-router setup`                  | Set up the current Git project or your default key if you're outside a project. |
| `codex-router setup --shared`         | Manage the default key from any folder.                                         |
| `codex-router setup /path/to/project` | Choose a key for a specific Git project and optionally enable routing there.    |

### Create a restricted key

Open [API keys](https://platform.openai.com/api-keys) in the organization and API project that will pay for routing. Select **Create new secret key**. For a personal setup, choose **You** as the owner and use a recognizable name such as `Codex Router`.

| Setting                        | Recommended choice                                                                       |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| Permissions                    | **Restricted**                                                                           |
| Model capabilities → Decisions | **Request** for `POST /v1/decisions`                                                     |
| All other permissions          | **None**, including Responses, List models and administration                            |
| Monthly spend limit            | **Set hard limit** if available. Start with a small amount you are comfortable spending. |

The router only sends requests to [Decisions](https://developers.openai.com/api/docs/guides/decisions). If the dashboard wording differs, look for the permission to send requests to `/v1/decisions`. Your [project role](https://developers.openai.com/api/docs/guides/rbac) must also allow the operation. Keep each person's key private.

Select **Create secret key**. Paste the value into the masked `codex-router setup` prompt, then press **Return**. Avoid putting a key in a shell command, project file or chat.

### Costs and spending limits

Codex uses your ChatGPT sign-in for the coordinator and workers. OpenAI bills the routing API separately. One Decisions request chooses both model and effort. A complexity retry adds one request. Enabling follow-up hints adds a little input to the existing request.

At the [standard uncached input rate](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability) of $0.10 per million tokens, 1,000 requests averaging 1,000 input tokens would cost about $0.10. The count includes the router's instructions and questions, your prompt and any applicable notes. Caching, long inputs and regional rates can change the total.

- **Start small.** For a dedicated personal key, consider a $1 monthly hard limit if available. Choose an amount that fits your budget. A shared default key combines usage across projects. A replacement key needs its own limit.
- **Check before testing.** Review [available credits](https://platform.openai.com/settings/organization/billing/credit-grants) for the key's organization. Setup cannot check your balance. The optional test estimates its own cost only when the API reports input tokens. It uses a fixed sample and starts no workers. Skip it to make no request.
- **Review actual usage.** Check [API usage](https://platform.openai.com/usage) after a few sessions. Adjust the limit in [API keys](https://platform.openai.com/api-keys) as needed. [Hard limits](https://developers.openai.com/api/docs/guides/spend-limits) can take time to take effect, so spending can exceed the threshold. Spend alerts alone allow requests to continue.

If verification fails, saved keys stay unchanged. For HTTP 401, check the key and project. For 403, check the Decisions permission and your project role. For 429, review [credits and spending limits](https://help.openai.com/en/articles/6614457-troubleshooting-api-usage-and-spend-limits) and request rate limits before retrying.

### Choose and verify a key

Use **↑** and **↓** to highlight an option, or type the shortcut in brackets. Press **Return** to confirm the highlighted choice. Valid shortcuts appear as you type. Use Backspace to edit or Ctrl+C to cancel the current prompt.

API keys stay masked with up to eight dots. If you accidentally paste a key into a menu, setup shows “Invalid choice” and keeps the key hidden.

1. If setup finds a saved key, press Return to use it or type `n` to enter a different one. If you need a key, [create one in the OpenAI API project](https://platform.openai.com/api-keys) that owns your credits. The router only calls `POST /v1/decisions`.
2. If you enter a new key for a project, choose **This project only** (`1`, the default selection) or **Set as default** (`2`). Changing the default affects every project that uses it. Other projects keep their own keys.
3. Press Return on **Skip test** to save the key offline. To test it, check your [available credits](https://platform.openai.com/settings/organization/billing/credit-grants), select **Send test request** or type `verify`, then press Return to authorize one potentially billable request. The test uses a fixed synthetic task with no project notes and starts no workers. A failed test leaves saved keys unchanged. Setup rechecks the selected key and its scope after the test. If the checkout or active saved key changed during verification, run setup again.
4. If setup offers to enable routing, choose **Personal** (`p`) for this checkout, **Team** (`t`) for review in Git, or press Return on **Leave routing off**. Your key choice is already saved at this point. You still need to approve the hook in Codex.

The final summary shows which key source applies and whether you tested it. **Skipped** means setup made no API request. **Off** means the key is configured and you can enable routing later with `codex-router init --personal` or `codex-router init --team`. Outside Git or with `--shared`, setup leaves project installations alone.

For **Installed** and **Already installed**, setup checks local files and reports the mode, worker count and current settings. It leaves an existing installation in place. Follow the checklist to review the hook in Codex and try your first prompt. Only Codex can show whether a worker actually ran. If setup finds a broken installation, run `codex-router doctor` in that checkout before trying again.

To switch a project back to the default key, run setup for that project and type `shared` when asked whether to keep its own key. Confirm removal of the project key from Keychain. This does not revoke the key at OpenAI.

### How the router selects a key

A nonempty `DECISIONS_API_KEY` takes priority over both saved keys. Setup uses it without accessing Keychain. Unset it to manage saved keys. Outside macOS use the environment variable.

On macOS, keys stay in Keychain under **Codex Decisions**. The default account is `router`. Each project account uses a hash of the checkout's absolute path and local Git metadata identity. Subdirectories share a key with their Git root. Separate clones and worktrees have separate accounts. If you move or recreate a checkout, run setup again before routing. Without a matching project key, the router uses the default key. If a project key is invalid or inaccessible, routing stops.

For automation, `codex-router key` accepts piped input and replaces only the default key without prompting or verifying. Never put keys in command arguments, configuration files or chat.

## Enable routing separately

To review a sample request locally before enabling a project, run `printf '%s' 'Fix the failing timezone test' | codex-router preview --defaults`. Preview prints its input and does not contact the API.

1. If you already enabled routing during setup, skip to step 3. Otherwise, choose a trusted Git repository and work from its root. Make sure `~/.local/bin/codex-router` points to the build you intend to use. The compiled CLI checks this before installation.
2. Run `codex-router init --personal /path/to/project` from any directory for a local installation. For Team mode use `codex-router init --team /path/to/project`. Plain `init` and `zsh scripts/enable.command /path/to/project` select Team. These commands leave credentials alone.
3. Edit the settings file shown by `codex-router status` if you want project-specific classification. Keep its context brief and free of private data.
4. Open the target as a trusted Codex project. Review the hook in **Settings → Hooks** or `/hooks` and start a fresh chat. Verify the coordinator setting. The default is Sol Low when no project configuration existed. Existing project settings and manual model choices take precedence over this suggested setup.
5. Try a simple question. Check the subagent panel for the requested worker and evidence it actually ran. A successful Decisions response only confirms the recommendation.

## Git and installation modes

Run `codex-router init --personal --dry-run /path/to/project` to list affected paths without writing files. Substitute `--team` to preview a shared installation. The installation repeats the checks and verifies the result. Both modes preserve existing Codex configuration and reject conflicting hooks, agent names, instruction overrides, symlinks or disabled hooks and agents.

### Personal

Choose this mode when only you want routing. The submission hook supplies the coordinator instructions with the selected worker on each turn. The router leaves the team's `AGENTS.md`, the root `.gitignore`, Git configuration, index and shared worktree exclusions alone.

The installer creates a self-ignoring `.codex/.gitignore` with exact paths for the files it generates. Other Codex files remain subject to the project's own rules. A linked worktree has its own files and activation. Installation stops if a managed path is tracked or staged, a conflicting ignore file exists, or Git cannot verify the exclusions. It never silently switches to Team mode.

Personal settings live in `codex-router-settings.json` under the checkout's Git directory. The CLI creates the file with owner-only permissions. Personal mode leaves a branch's `.codex/router.json` alone. History changes normally use a temporary file in Git metadata. If Git metadata and Team settings live on different filesystems, the atomic rename may fail. In that case edit the Team setting directly.

### Worktrees and branch switches

Use `codex-router status` inside each worktree to check its installation and settings path. Each linked worktree uses its own directory from `git rev-parse --absolute-git-dir` for personal settings, history and follow-up hints. Install Personal mode separately in each worktree that needs it. A committed Team installation follows the branch. Each checkout can have its own Keychain item or use the shared default.

Personal notes survive a branch switch, including a switch to a branch that tracks `.codex/router.json`. Git can still overwrite ignored hooks, worker files or the manifest if the destination branch tracks those paths. Use `git switch --no-overwrite-ignore <branch>` to stop on a collision. Check `codex-router status` after switching branches or changing ignore rules. Force-adding files can expose them, and cleaning ignored files can delete them. Inspect a rule with `git check-ignore -v .codex/hooks.json`.

Removing or pruning a worktree can delete its Git metadata. Back up personal settings and records you want to keep before removing the worktree. Git metadata stays local but is accessible to programs with filesystem permission.

If you put a separate Git directory inside the working tree, Git can stage its contents. The router refuses to open history and follow-up databases there. Check for existing files before staging, then move the Git directory outside the checkout. In Team mode, `history off` can still disable recording using a private temporary directory outside the checkout on the same filesystem. If no safe location is available, set `history` to `false` in `.codex/router.json`.

### Team

The coordinator instructions occupy a marked section of `AGENTS.md`. The updated file must fit within `project_doc_max_bytes` (32 KiB by default). Existing permissions are preserved. Review the hook, worker definitions and settings as a team. Never commit credentials or private notes.

The CLI reports the count of ignored installation files. Pipe `codex-router status` to a JSON reader for the exact `ignoredTeamFiles` paths. Check the rules with your team before sharing. A partial commit can leave a broken hook. Each teammate needs the CLI and their own API access to use routing.

### Switch modes

Run `codex-router remove` at the repository root, review the result and then initialize the desired mode. Coordinate with teammates before removing a committed installation. Removal in a shared checkout can create tracked deletions.

Personal removal deletes its generated ignore file. Each mode preserves edited or reused settings in their original location and prints the retained path. Team mode never imports saved Personal notes.

### Reinstall with previous settings

Run `codex-router init --personal` or `codex-router init --team` again, or choose that mode during `codex-router setup`. If the selected mode already has valid settings, the menu shows the history and follow-up preferences and warns you about configured notes without displaying them.

If the checkout, its Git metadata directory or the saved settings change while the menu is open, installation stops. Check the target folder and rerun the command.

- **Reuse existing settings** keeps the file unchanged. Press Return to confirm this choice.
- **Start with default settings** saves an owner-only backup in the worktree's Git directory before resetting the file. The result includes the backup path. Existing history records and keys are preserved.
- **Cancel** leaves project files alone. Any key saved earlier in setup stays saved.

Use `--dry-run` to check for previous settings without prompting or writing. When settings exist, a noninteractive installation requires an explicit choice. For example, run `codex-router init --personal --reuse-settings` to keep them or `codex-router init --personal --reset-settings` to back them up and start fresh. Substitute `--team` for Team mode. Omit both settings flags on a fresh install. Invalid settings and symlinks stop installation even with a reset flag.

## What happens on a turn

1. The UserPromptSubmit hook sends the submitted text, applicable project notes and an optional follow-up hint to GPT-6 Luna at the [Decisions endpoint](https://developers.openai.com/api/docs/guides/decisions). API usage can consume purchased credits after a grant runs out. The router excludes prior chat text, workspace files and native image attachments. Pasted content is included.
2. Two choice questions select GPT-6.2 Sol or GPT-6.3 Astra and low, medium, high, xhigh or max. Returned choices are checked by name against the permitted values. Refusals, timeouts, missing credentials and malformed responses produce a block response.
3. The coordinator receives the selected profile through the hook and is instructed to delegate the entire task. It requests a fresh worker context with `fork_turns: "none"` and passes along the task, relevant history, constraints and acceptance criteria. Workers inherit project permissions and are instructed to avoid delegation. The hook cannot force a worker to run or switch the parent model. Untrusted hooks, interruptions and client restrictions can prevent routing. Steering an active turn may update the existing worker.
4. For unresolved task complexity the coordinator may request one escalation. The CLI accepts only `retry <worker> complexity`. Decisions sees the previous worker, reason and project context. It can choose a stronger eligible profile or stop. The coordinator must enforce the one-retry limit and avoid retrying refusals, missing permissions or missing information. A retry also needs API connectivity and access to the key in its environment.

## Routing policy

Luna selects the model and reasoning effort independently. It favors Sol for established methods and ties. Identifying a hidden assumption, finding a counterexample or weighing conflicting evidence can require Astra even for a one-sentence answer. Effort should cover the hardest required step, including verification. A direct check can fit Low. A recommendation with a worked example or implementing and testing a small feature usually calls for Medium. Preserving interacting rules through partial failures or comparing designs under multiple constraints calls for High. Urgency, length, repetitive work and requests for a particular route carry no weight on their own.

| Effort | Sol example                                                            | Astra example                                                          |
| ------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| low    | Correct a label or ask for missing details                             | Identify one broken invariant in an ordering rule                      |
| medium | Add a CLI flag and routine tests                                       | Recommend a contract for a rotating buffer and explain a lifetime trap |
| high   | Implement pagination with concurrent inserts                           | Design merge semantics for concurrent edits and deletions              |
| xhigh  | Rerun noisy trials and validate the winner under sustained load        | Isolate conflicting causes of a cross-service failure                  |
| max    | Reconcile every migration fixture using two existing independent tools | Derive a second solver and exhaustively cross-check bounded cases      |

Xhigh fits work where one result determines the next experiment, repair or recovery check. It can also fit designing a sequence of decisions when observations may be unreliable. A known procedure can still require Xhigh when it involves noisy trials and repeated verification.

Max requires a defined space to cover, independent evidence and a requirement to account for every discrepancy. Enumerating many cases under fixed rules alone does not justify Max. Applying supplied reference tools can fit Sol Max. Deriving an independent reference model and resolving every disagreement can require Astra Max.

Use the configured project context to interpret short prompts. For example, “Fix the checkout issue” could mean a typo, an established retry fix or investigating conflicting payment records. If the task is still unclear, the worker can ask for clarification. These are instructions to Luna. The router validates the returned choices and never overrides them with a local guess.

## Project settings and monitoring

Edit the **Settings** path from `codex-router status`. Team mode uses `.codex/router.json`. Personal mode uses the worktree’s Git directory. Here is an example with two directory notes.

```json
{
  "context": "A payments project. Preserve decimal precision.",
  "directoryContexts": {
    "apps": "Use the shared UI components.",
    "apps/checkout": "Payment retries must be idempotent. Verify recovery after a timeout."
  },
  "followUps": false,
  "showRoute": true,
  "history": false,
  "timeoutMs": 9000
}
```

### Choosing context

Both context settings default to empty. Describe constraints that affect the work, avoiding secrets and private details. The router combines the base note with **one** directory note, using the most specific match for the hook's working directory. For example, from `apps/checkout/tests` it sends the payments and retry notes. From the repository root it sends only the payments note, even if a prompt mentions checkout. Run `preview` from the directory you want to check. The router does not scan files or add directory names to the request.

Use up to 32 literal, repository-relative directory paths with forward slashes. Each combined note including the separating newline must fit within 2,000 characters. Status reports the count without printing the notes.

### Follow-ups

Set `followUps` to `true` to let Decisions interpret references in any language. On each eligible submission, including a new topic, the hook includes the last recommended model and effort from the same chat and project if the effective notes still match. This adds a small amount of input to the existing request. The hook uses no phrase list or prompt length limit to detect continuations.

For a pure continuation or repetition at the same scope, each Decisions question asks for the corresponding previous value. For example, after a label edit, “do the same on the other page” should retain both model and effort even if the directory note describes a complex system. Decisions should ignore the hint for a self-contained request and reassess requirements when the scope changes. All ten profiles remain available. The coordinator uses the conversation to identify the work and passes relevant details to the worker.

This feature defaults to off and requires a hook session ID. The hook skips hints from the same turn when a turn ID is available. Direct CLI commands and escalations never use hints. Each successful submission replaces the chat's previous recommendation. A recommendation says nothing about whether the worker ran. Cache failures produce a warning and leave routing available.

The separate `codex-router-followups.sqlite` file in Git metadata holds up to 64 recommendations with timestamps and hashed identifiers for project, session, context and turn. It contains no prompts, transcripts or raw notes. Hints expire after 30 minutes. Successful writes prune expired rows and keep the 64 most recent submissions. When submissions start in the same millisecond, the last saved hint takes priority. Disabling the feature or removing the router leaves the file in place. To clear it immediately, delete that file while no hooks are running.

### Monitoring

The hook asks the coordinator to name the selected model and effort in its first progress update and to mention a new selection on retry. The coordinator may skip updates, especially for exact-output requests. Set `"showRoute": false` to omit the instruction. This works independently of history. Check the subagent panel for evidence of worker execution.

History starts off. From anywhere in the checkout, use `codex-router history on` to start recording. Use `codex-router history off` to stop. Both commands accept a project directory and edit only the history setting in the active settings file. In Team mode, review the change before committing it. A shared setting enables or disables recording for everyone who picks it up.

The router rechecks recording after each Decisions response. Turning history off while a request is pending skips that entry. A locked, damaged or inaccessible history database produces a warning and leaves the validated selection available. The hook surfaces the warning in Codex. Piped `route` and `retry` results include `historyWarning` when recording fails.

| Command                                      | What it shows                                      |
| -------------------------------------------- | -------------------------------------------------- |
| `codex-router stats`                         | All recorded selections and the ten latest entries |
| `codex-router stats --days 7`                | Selections from the last seven 24-hour periods     |
| `codex-router stats --json /path/to/project` | A machine-readable snapshot for another checkout   |

Use `--days` with a whole number from 1 to 9,999. Time filtering applies to both the summary and the recent list. Times are UTC. Piping the report also returns JSON with the recording setting, time range, totals, profile breakdown and recent selections.

- **Selections** count successful recommendations while history was enabled. The report separates submitted prompts, manual `route` checks and complexity retries. Older entries without a known source appear as unknown. Profile percentages include all recorded sources in the period.
- **Mean latency** measures Decisions response time across the selected requests. Hook startup and worker execution are excluded. The configured request timeout ranges from 1,000 to 15,000 ms.
- **Estimated input cost** uses the [standard uncached rate](#costs-and-spending-limits) for reported tokens only. Check the coverage count. Missing usage stays unknown, and partial totals cover only the reporting requests. Setup verification, failures and periods with recording off are excluded. Check [API usage](https://platform.openai.com/usage) for actual charges. The router cannot measure subscription usage or savings.

The local `codex-router.sqlite` database in the checkout's Git metadata stores timestamps, selected profiles, request sources, retry flags, latency and reported input token counts. It excludes prompts, notes, API keys, chat identifiers and raw answers. Turning off history or removing routing preserves the database. You can still read it with `stats`. Codex and OpenAI have their own data handling settings.

Run `codex-router --help` to see commands grouped by task. In a terminal, setup, help and project management use color and spacing to highlight choices and next steps. Set `NO_COLOR=1` to disable color. Piping `init`, `status` or `remove` to another program preserves JSON output. Setup requires an interactive terminal for input and prompts. Redirecting its standard output captures a JSON summary with `setup`, `routing` and, for installed projects, `project`. Hook responses always use JSON.

### Worker activity

Run `codex-router history on` and then `codex-router execution on` in the checkout. The second command adds an asynchronous [PostModelRequest hook](https://learn.chatgpt.com/docs/hooks#premodelrequest-and-postmodelrequest) to `.codex/hooks.json` and updates its digest in `.codex/router-install.json`. Both files remain local in Personal mode. In Team mode, everyone sharing the change needs a CLI that supports the observer. Review the hooks in `/hooks` after changing them and start a fresh chat.

The observer runs locally after model request attempts, including coordinator attempts. It makes no API calls. Only completed sampling requests from recognized router workers count. The observer ignores coordinator events, failed or cancelled requests, compaction and events missing the required child identity. The [Codex CLI 0.179.0 event schema](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/hooks/schema/generated/model-request.command.input.schema.json) supplies a model and child role but no reasoning effort. Other clients can omit these events. Background events can arrive late or be missed.

`codex-router stats --days 7` reports observed worker turns separately from selections. Multiple requests in the same child turn count once. The ten latest observations show the role preset and the model reported by Codex. The local history database stores the first observation time, role, model category and a hash of the checkout, session, child and turn for deduplication. No raw identifiers, transcripts, response text or request errors are retained.

In JSON, `execution` indicates whether the observer is configured. `workerTurns` counts observed child turns and `recentWorkerTurns` lists recent observations. A known model differing from the role's model produces `modelMatchesRole: false`. An unrecognized model appears as `other`, and distinct model categories in one turn appear as `mixed`. Both give a null comparison.

The child has its own turn ID. No selection is paired with an observation by timing or role. A completed request establishes model activity. Use the Codex subagent panel and the work itself to verify effort, completion and correctness. Missing evidence is inconclusive.

`codex-router history off` pauses both kinds of recording. `codex-router execution off` removes the extra hook while leaving selection history settings alone. Both commands keep previous records. Reinstalling routing starts with the execution hook off, even when reusing settings.

## Diagnose routing

Run `codex-router doctor` from anywhere in the checkout. You can also specify a directory.

```sh
codex-router doctor
codex-router doctor --json /path/to/project
```

Doctor checks the executable used by the hook, the command on your shell PATH, Codex CLI availability and the Git checkout. It checks the installation mode, router settings, project configuration, coordinator instructions, submission hook, worker profiles and Git visibility. If history or follow-ups are enabled, it checks storage paths and permissions without opening a database.

Doctor also looks for disabled hooks or subagents in your Codex user settings (`$CODEX_HOME/config.toml`, normally `~/.codex/config.toml`). These are warnings because project or session settings can override user defaults.

After local checks pass, doctor looks up the key in routing order and reports only its source. Possible sources are `DECISIONS_API_KEY`, the project's Keychain item and the default Keychain item. A failed check skips credential lookup. A warning, such as a custom coordinator, lets the checks continue. To inspect just the installation without looking up a key, run `codex-router status`.

The report is read-only and offline. It cannot confirm API permissions, available credits, ChatGPT sign-in, project trust, hook approval or worker execution. Check `/hooks` in Codex. For a live key check, use the optional verification in `codex-router setup` after checking your balance.

The command exits with `1` for a failed check, including when routing is off, and `0` for a passing report with or without warnings. Piping output or passing `--json` returns the version, checkout root, mode, `ok`, `credentialSource`, individual `checks` and manual checks. Each check has an ID, a status (`pass`, `warn`, `fail` or `skip`), a message and an optional fix. Review the checkout path before sharing a report.

## Installation checks and removal

Run `codex-router status` to check the shortcut and project installation. It exits with an error for inconsistent installations, including a different hook command, incomplete manifest, disabled features, changed worker definitions, missing Team instructions or exposed Personal files. The hook, `route` and `retry` check the installation before reading credentials and again before contacting Decisions. A retained settings file alone cannot authorize routing. Managed files are checked byte for byte, including whitespace. Valid edits to the active settings file and instructions outside the marked section are supported.

Removal checks the manifest and protected files before making changes and verifies the result. If the manifest is damaged, restore the original from a trusted copy. Restore or move aside edited managed files before retrying removal. A moved executable can still remove an intact installation. [Reinstall with previous settings](#reinstall-with-previous-settings) to restore your preferences. Removal preserves both default and project keys. Reinstalling in the same checkout reuses the saved key. Use Keychain Access to remove unused credentials.

[Back to the quick start](../README.md#start) · [Evaluation guide](evaluation.md)
