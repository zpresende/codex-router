# Codex Router reference

[Quick start](../README.md#start) · [Compatibility](#compatibility) · [Installation](#installation-options) · [Routing policy](#routing-policy) · [Troubleshooting](#troubleshooting) · [Benchmarks](evaluation.md) · [Release packaging](#prepare-macos-release-assets)

## Common commands

Run `codex-router` in a terminal to open the menu. Use ↑/↓ or a shortcut and press Return. With any stream redirected, the no-argument command prints help. Use `codex-router --help` for the full list and `codex-router setup --help` or `codex-router help setup` for a single command.

In an installed checkout the menu becomes a dashboard. **Project settings** shows local status. **Configure tracking** offers history first, then the optional worker hook. Each change requires confirmation and defaults to **Back**. Turning history off keeps existing records and leaves the worker hook installed. Remove the hook separately if desired. Review Team edits in Git and changed hooks in Codex. The profile count describes installed definitions. Check actual execution in `/subagents`.

The dashboard repeats hook warnings before you resume routing. In a linked worktree, check which checkout supplies the hooks in `/hooks`. Other prompt hooks run concurrently, so a blocking hook might not prevent a Decisions request. If the checkout or routing settings change while you confirm a tracking or pause change, reopen the menu to review them.

Project commands use the current Git checkout unless you supply a path. Run `init` and `remove` at the repository root or give the root path explicitly.

| I want to…                            | Command                                      | Guide                                                           |
| ------------------------------------- | -------------------------------------------- | --------------------------------------------------------------- |
| Check project readiness               | `codex-router check`                         | [Before setup](#before-setup)                                   |
| Explore offline scenarios             | `codex-router demo`                          | [Demo controls](#offline-demo)                                  |
| Try my own prompt without a worker    | `codex-router playground`                    | [Routing playground](#routing-playground)                       |
| Configure a key and choose a mode     | `codex-router setup`                         | [Key setup](#set-up-your-api-keys)                              |
| Preview local project changes         | `codex-router init --personal --dry-run`     | [Git and hooks](#git-and-installation-modes)                    |
| Enable routing with an existing key   | `codex-router init --personal`               | [Personal or Team](#enable-routing-separately)                  |
| Check my first prompt                 | `codex-router verify`                        | [Hook approval and execution](#verify-your-first-routed-prompt) |
| Temporarily stop routing              | `codex-router pause` / `codex-router resume` | [Checkout controls](#pause-and-resume-routing)                  |
| Find the active settings file         | `codex-router status`                        | [Context and follow-ups](#project-settings-and-monitoring)      |
| Inspect a request without sending it  | `codex-router preview` with piped input      | [Preview and live selection](#inspect-a-single-request)         |
| Start recording selections            | `codex-router history on`                    | [History and privacy](#monitoring)                              |
| Track worker requests with history on | `codex-router execution on`                  | [Worker activity](#worker-activity)                             |
| Watch new local records               | `codex-router activity --watch`              | [Routing activity](#watch-routing-activity)                     |
| Explore the last week                 | `codex-router stats --interactive --days 7`  | [Reports and filters](#monitoring)                              |
| Compare two weeks of routing activity | `codex-router stats --compare`               | [Usage comparison](#compare-recorded-usage)                     |
| Check the installation offline        | `codex-router doctor`                        | [Diagnostics](#diagnose-routing)                                |
| Update the Homebrew CLI               | `brew upgrade codex-router`                  | [Upgrades](#update-the-cli)                                     |
| Update the standalone CLI             | `codex-router update`                        | [Upgrades](#update-the-cli)                                     |
| Disable routing here                  | `codex-router remove`                        | [Removal](#installation-checks-and-removal)                     |
| Forget a Keychain entry               | `codex-router key remove`                    | [Key scope](#forget-a-saved-key)                                |
| Preview CLI removal                   | `codex-router uninstall --dry-run`           | [Uninstallation](#uninstall-the-cli)                            |

## Compatibility

| Environment                       | What we've verified                                                                                                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Codex CLI on macOS                | Tested through the local app server in CLI 0.179.0. [All ten profiles ran](delegation.md) and [five live prompts reached the selected workers](real-world-validation.md).                         |
| Apple Silicon                     | Tested 1.5.0 from the public Homebrew tap and the native installer on GitHub Actions.                                                                                                             |
| Intel Mac                         | The [1.5.0 Intel CI job](https://github.com/zpresende/codex-router/actions/runs/51191385740) ran the offline tests, installer, help and version checks. Live routing on Intel remains unverified. |
| Codex in ChatGPT desktop on macOS | [Bundled engine tested](desktop.md) with Team and Personal routing. The desktop interface and live Decisions flow remain unverified.                                                              |
| T3 Code                           | End-to-end routing is unverified.                                                                                                                                                                 |
| Linux and Windows                 | No precompiled releases or verified installation instructions.                                                                                                                                    |

### Before setup

Run `codex-router check` from the target checkout. The command checks for the Codex CLI, disabled user features, Git checkout identity and local routing files. For a fresh project it checks both installation modes. For an installed project it checks the private Git metadata path used by pause and the paths and permissions for any enabled history or follow-up storage. It never creates the Homebrew shortcut, reads a key, opens a database or starts Codex.

JSON output (`check --json [path]` or redirected stdout) includes the checks and remaining manual steps. Exit status 1 means something needs review, including a partial mode conflict or a paused checkout. You can still try the offline demo.

For a new project, setup also checks Codex before reading credentials. If the CLI is missing, choose **Installation guide**, **Check again**, **Set up the key only** or cancel. If you use Codex in a different environment, verify it there before choosing **I use Codex elsewhere**. Confirm sign-in, model access and trust directly in Codex.

## Installation options

### Homebrew

We recommend the [Codex Router tap](https://github.com/zpresende/homebrew-tap) for a fresh install on Apple Silicon or Intel. Its [formula](https://github.com/zpresende/homebrew-tap/blob/main/Formula/codex-router.rb) checks the archive's SHA-256 digest and verifies the CLI version.

**Already installed?** You can [update your current installation](#update-the-cli) without switching. To switch from a standalone binary or source link, check `command -v codex-router` and `ls -l ~/.local/bin/codex-router`, then [remove the old installation](#uninstall-the-cli) before installing with Homebrew. Keep your saved keys. Setup refuses to overwrite a different file or link.

```sh
brew install zpresende/tap/codex-router
codex-router --version
```

Try `codex-router demo` offline without a key or Git project. For live routing, run `codex-router setup` in your Git project, even if a teammate already enabled Team routing. Once routing is enabled, run [`codex-router verify`](#verify-your-first-routed-prompt). If you switched installation methods, repeat setup in each checkout where you removed routing.

If a teammate already installed routing and your Mac lacks the hook shortcut, choose **Set up Homebrew shortcut** in the menu. This starts setup and links `~/.local/bin/codex-router` to the active formula’s stable path. Existing conflicting files and links stay untouched.

Setup creates a per-user shortcut at `~/.local/bin/codex-router` before asking about credentials. This lets hooks find the CLI with a minimal PATH. The shortcut points to Homebrew's stable `opt` path and follows upgrades. It stays in place if you skip activation. Project `init` can also create the shortcut. The demo, `init --dry-run` and `setup --shared` leave it alone.

If the shortcut points directly into `Cellar/codex-router/<version>`, it can break on upgrade. Even when that version is current, `status`, `doctor` and `verify` reject the pinned link. After confirming the target, move only the shortcut aside. Run `codex-router setup` from Homebrew in the project to recreate the stable link, then run `codex-router verify`.

See [updates](#update-the-cli) and [uninstallation](#uninstall-the-cli) for the commands to use with Homebrew.

### Precompiled macOS installer

The **Install without Homebrew** command in the [quick start](../README.md#start) executes a shell script from the latest GitHub release. To inspect it first, download `install.sh` from the [release assets](https://github.com/zpresende/codex-router/releases/latest), read it and run `/bin/zsh -f install.sh`. The script downloads the binary from the exact version embedded in the installer.

The installer shows four steps as it downloads the archive, verifies its checksum, checks the unpacked CLI version and installs the executable. In an interactive terminal, curl shows download progress. Redirecting output or setting `TERM=dumb` keeps the steps in plain text without a progress bar. Set `NO_COLOR=1` to turn off colors while keeping the bar.

For offline installation, put the matching compressed file next to `install.sh` and run `/bin/zsh -f install.sh --local` from that folder. Keep the original filenames.

| Mac                                             | File                           |
| ----------------------------------------------- | ------------------------------ |
| Apple Silicon, including Terminal under Rosetta | `codex-router-darwin-arm64.gz` |
| Intel                                           | `codex-router-darwin-x64.gz`   |

Both paths verify the archive against the SHA-256 digest in the installer before unpacking it. The installer checks the CLI version before placing the executable in `~/.local/bin`. It uses no administrator privileges. The builds use ad hoc signatures and have no Apple Developer ID or notarization. The checksum checks integrity against the downloaded script. You still need to trust the release source.

If the installer finds an existing command, check `command -v codex-router` and `ls -l ~/.local/bin/codex-router`. It leaves existing files and links intact. When [upgrading from 1.0.0](../CHANGELOG.md#upgrading-from-100), unlink the old CLI and keep routing installed in your projects.

### Build from source

Use Bun 1.4.3, Git and a current Codex CLI signed in with ChatGPT. The source targets TypeScript 7.0.2. Zod 4 is the sole direct production dependency.

For a new installation, download **Source code (zip)** from the [release assets](https://github.com/zpresende/codex-router/releases/latest) and extract it. Run `zsh scripts/setup.command` from the extracted source directory. The installer prepares a checkout in `~/.local/share/codex-router`, runs the checks, builds the executable and creates a link at `~/.local/bin/codex-router`. You can then run `codex-router` from any directory under your user account. Credentials and project routing are separate.

The offline checks can take a few minutes. In an interactive terminal, the installer reports progress every 50 passing tests and shows failures and final totals. Redirect output to keep the full test log.

The installer refuses to overwrite an existing checkout, command or unrelated link. When you run it from a Git checkout, it clones the committed version. It copies a local dependency tree if available. Otherwise, Bun installs the exact dependencies in `bun.lock` with lifecycle scripts disabled.

**Already have a checkout?** If the executable is built, run `zsh scripts/setup.command --link` from that checkout. To build and link from scratch, run the following commands.

```sh
bun install --frozen-lockfile --ignore-scripts
bun run check
bun run build
zsh scripts/setup.command --link
codex-router --version
codex-router --help
```

Rebuilding the executable updates the command automatically. Hooks and retries use the quoted shortcut `"$HOME/.local/bin/codex-router"`. Codex expands the home directory at runtime, so the generated files contain no local username or checkout path. Each user needs a working shortcut, even if Codex starts with a minimal PATH.

Use [`codex-router uninstall`](#uninstall-the-cli) to remove a working installation. For a broken source link, run `zsh scripts/setup.command --unlink` from the checkout that created it. This only removes its own shortcut. Enabled hooks require the shortcut, so disable routing in each project first.

### Using codex-router in your terminal

For Homebrew, run `codex-router setup` in your Git project. If your shell cannot find the command, try `"$(brew --prefix codex-router)/bin/codex-router" --version` and check that Homebrew's `bin` directory is on PATH.

For a standalone or source installation, you can run `~/.local/bin/codex-router setup` directly. To use `codex-router` by name, your shell needs to find `~/.local/bin` on PATH.

When that directory is missing, the macOS and source installers can offer to append one line to `~/.zshrc`. Review the line and type `y` or `yes` to accept. Return skips the change. The line adds `~/.local/bin` at the end of PATH only when missing, so existing commands keep their priority.

The change takes effect in new zsh terminals. To use the command immediately in the current zsh or bash terminal, run the following if the directory is missing.

```sh
export PATH="$PATH:$HOME/.local/bin"
codex-router --version
```

Only interactive installs with zsh as the default shell and the standard configuration directory offer the edit. For another shell, a custom `ZDOTDIR`, or a linked or read-only startup file, manage PATH in your shell settings. The installer never loads your `.zshrc`. Removing the CLI leaves PATH alone because other tools may use the same directory.

### Update the CLI

For [Homebrew](#homebrew), use `brew outdated codex-router` to check for updates and `brew upgrade codex-router` to install them. The built-in updater leaves Homebrew installations alone, including with `--use-binary`.

For standalone versions 1.2.0 and later, run `codex-router update --check` to compare the installed version with the latest stable release on GitHub. Run `codex-router update` to install a newer version. Both commands work outside a Git project and accept `--json`. A successful check exits with zero whether or not an update is available. Read `updateAvailable` to decide whether to update.

For an older installation, follow the instructions for [standalone 1.1.0](#update-from-the-standalone-110-release), [source 1.0.0](../CHANGELOG.md#upgrading-from-100) or a [test build](../CHANGELOG.md#upgrading-from-a-test-build).

The updater uses the release tag for both the native macOS archive and `SHA256SUMS`. It verifies the archive digest before unpacking, runs the staged CLI with `--version` and replaces the installed file in one rename. An older release never replaces a newer version. You still need to trust the GitHub release publisher. The updater does not run a downloaded install script, contact Decisions or read Keychain.

For a **source link**, update the source yourself and [rebuild the checkout](#build-from-source) to keep using it. Starting with 1.2.0, you can switch to a standalone release with `codex-router update --use-binary`. This replaces only the shortcut, even when the version matches. The source checkout stays intact. A future rebuild there will no longer change the global command.

Check the [release notes](https://github.com/zpresende/codex-router/releases) for project changes and run `codex-router doctor` in an enabled project after updating. The updater keeps existing project installations, settings and local records in place.

### Update from the standalone 1.1.0 release

Version 1.1.0 has no update command. To upgrade the standalone CLI, check that the [latest release](https://github.com/zpresende/codex-router/releases/latest) is 1.2.0 or newer, then run this command once.

```sh
(installer=$(/usr/bin/curl -qfsSL --proto '=https' --proto-redir '=https' https://github.com/zpresende/codex-router/releases/latest/download/install.sh) && /bin/zsh -f -c "$installer" installer --upgrade-1.1.0)
```

The installer recognizes the two published 1.1.0 executables by SHA-256 and refuses unrelated files and links. Future updates use `codex-router update`. For the earlier source release, see [upgrading from 1.0.0](../CHANGELOG.md#upgrading-from-100).

## Offline demo

Run `codex-router demo` anywhere, including outside Git. Choose a scenario with ↑/↓ or a number and press Return. Press Return again to step through the highlighted item. Each step highlights the next one.

| Scenario                                                             | What to look for                                                                                                                                                                    |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Mixed tasks](real-world-validation.md)                              | See how model and effort changed across five turns in one chat. **Routing hook** measures the hook alone. **Full turn** includes routing, coordination, execution and verification. |
| [Activity feed](session-benchmark.md)                                | Compare direct Astra High with Sol Low coordinating Sol High. Both passed every check. Routing used fewer estimated credits overall and took longer.                                |
| [Rollout dashboard](session-benchmark.md)                            | On the final turn, adding a status filter took longer and used more estimated credits with routing.                                                                                 |
| [Worker escalation](delegation.md#ephemeral-sessions-and-escalation) | Six independent tests used real workers with injected blockers and fixed Decisions responses. See when a stronger worker helped and when the coordinator stopped.                   |
| [Routing recovery](../tests/router.test.ts)                          | A simulated HTTP 403 blocked the submission. A separate submission with a simulated success selected Sol Low. No worker ran in this test.                                           |
| [Upload labels](mixed-benchmark.md)                                  | Two live selections from the 1.4.0 development checkout. The follow-up raised effort from Medium to High.                                                                           |

The recorded chats use paraphrased prompts. Each benchmark chat ran once per approach. The times include the full turn, with Decisions API latency shown separately within routed time. Standard credits are estimates including coordination. API costs are separate. See the [benchmark report](session-benchmark.md) for the scope and limitations.

Type **a** and press Return to replay the whole scenario and return to the menu. Use **b** to go back or **q** to quit, then press Return. After a full replay, Return exits.

The demo reads no credentials, project settings or history. It makes no requests, starts no workers and writes no files. `codex-router demo --json` returns the original chat in `turns` and the other five scenarios in `additionalScenarios`, each with a source and either `turns`, `cases` or `steps`. Redirecting any stream selects JSON automatically. The demo ignores piped input.

## Routing playground

Run `codex-router playground` in a terminal. You can explore profiles and edit examples anywhere, without Git or a key. The playground starts offline and never launches Codex or a worker.

1. Choose **Add a CLI flag** with ↑/↓ and Return. The **Offline target** is Sol Medium because the task follows a known pattern and requires tests. All five targets come from the [evaluation cases](../tests/cases.ts). A live recommendation can differ.
2. Choose **Edit prompt** to change the task, or **Another prompt → Write a prompt** to start fresh. Use one line of synthetic text. A detected multiline paste closes the playground and discards the draft. The editor is visible in your terminal, so leave out secrets. Submit a blank line to go back.
3. Choose **Explore a profile**, then pick a model and effort. Read the [routing criteria](#routing-policy) for your pick. Custom prompts stay local and receive no automatic recommendation offline.
4. When live selection is unavailable, the menu explains why. In a checkout without routing, **Exit and start setup** discards your draft and opens setup. Nothing from the playground is submitted.
5. Optionally, in an [enabled checkout](#enable-routing-separately), choose **Review live request**. Review any [project notes](#project-settings-and-monitoring) and check [available credits](https://platform.openai.com/settings/organization/billing/credit-grants). Return defaults to **Back**. **Send one request** authorizes one potentially billable Decisions call with the prompt and applicable notes. It uses the [usual key selection order](#how-the-router-selects-a-key).

Compare **Live selection** with your pick and the previous live selection in this session. You'll see the worker profile, Decisions latency and, when reported, input tokens and estimated uncached cost. Edit the prompt to try a variation. Each request requires fresh approval. Your pick and previous selection stay local and never influence the request.

Use **Exit** or Ctrl+C to leave. The playground saves no drafts, history or follow-up hints. For scripts, use [`preview` or `route`](#inspect-a-single-request). For evidence that a worker ran, use [`verify`](#verify-your-first-routed-prompt).

## Set up your API keys

Run `codex-router setup` to get started. Codex Router uses an OpenAI API key to choose a model and reasoning effort for each task. Keep Codex itself signed in with ChatGPT.

After installation, choose **Start verification** to open the [verification guide](#verify-your-first-routed-prompt) in the same project. **Finish setup** is the default. No live prompt is submitted by either option. Paused checkouts stay paused.

Outside a Git project, setup lets you save a **default API key**. Each project uses that key unless you give it its own. If you want a key for just one project, run setup in that project's folder.

| Command                               | What it does                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------- |
| `codex-router setup`                  | Set up the current Git project or your default key if you're outside a project. |
| `codex-router setup --shared`         | Manage the default key from any folder.                                         |
| `codex-router setup /path/to/project` | Choose a key for a specific Git project and optionally enable routing there.    |

### Costs and spending limits

Your ChatGPT plan covers the coordinator and workers in Codex. [API billing is separate](https://help.openai.com/en/articles/8156019). One Decisions request chooses both model and effort. A complexity retry adds one request. Enabling follow-up hints adds a little input to the existing request.

At the [standard uncached input rate](https://developers.openai.com/api/docs/guides/decisions#pricing-and-availability) of $0.10 per million tokens, 1,000 requests averaging 1,000 input tokens would cost about $0.10. The count includes the router's instructions and questions, your prompt and any applicable notes. Caching, long inputs and regional rates can change the total.

- **Start small.** For a dedicated personal key, consider a $1 monthly hard limit if available. Choose an amount that fits your budget. A shared default key combines usage across projects. A replacement key needs its own limit.
- **Check before testing.** Review [available credits](https://platform.openai.com/settings/organization/billing/credit-grants) for the key's organization. Setup cannot check your balance. The optional test estimates its own cost only when the API reports input tokens. It uses a fixed sample and starts no workers. Skip it to make no request.
- **Review actual usage.** Check [API usage](https://platform.openai.com/usage) after a few sessions. Adjust the limit in [API keys](https://platform.openai.com/api-keys) as needed. [Hard limits](https://developers.openai.com/api/docs/guides/spend-limits) can take time to take effect, so spending can exceed the threshold. Spend alerts alone allow requests to continue.

If verification fails, saved keys stay unchanged. For HTTP 401, check the key and project. For 403, check the Decisions permission and your project role. For 429, review [credits and spending limits](https://help.openai.com/en/articles/6614457-troubleshooting-api-usage-and-spend-limits) and request rate limits before retrying.

### What Decisions receives

The router sends the text of the current prompt, including anything you paste, along with applicable [project notes](#project-settings-and-monitoring). With follow-up hints enabled, it can also send the previous model and effort. A retry includes the previous worker and the reason for retrying. The router omits chat transcripts, workspace files and native image attachments. Keep secrets out of prompts and notes.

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

### Choose and verify a key

**Trying routing in one checkout?** Choose **This project only** for a new key, **Skip test** to save it offline, then **Enable Personal mode** to install the local hook. If Personal is unavailable, you can leave routing off and [resolve the conflict](#resolve-setup-conflicts).

Key scope determines which checkouts on your Mac can use a saved key. Routing mode determines which files Git can share. Either key scope works with either mode. Team members supply their own keys.

In a Git checkout, setup first validates an existing installation or checks both Personal and Team modes without changing project files. If either mode is blocked, setup explains the conflict before key selection. [Review recovery options](#resolve-setup-conflicts) before changing any project files.

Use **↑** and **↓** to highlight an option, or type the shortcut in brackets. Press **Return** to confirm the highlighted choice. Valid shortcuts appear as you type. Use Backspace to edit or Ctrl+C to cancel the current prompt.

API keys stay masked with up to eight dots. If you accidentally paste a key into a menu, setup shows “Invalid choice” and keeps the key hidden.

#### 1 of 2 · Set up your API key

1. If setup finds a saved key, press Return to use it or type `n` to enter a different one. If you need a key, [create one in the OpenAI API project](https://platform.openai.com/api-keys) that owns your credits. The router only calls `POST /v1/decisions`.
2. If you enter a new key for a project, choose **This project only** (`1`, the default selection) or **Set as default** (`2`). Changing the default affects every project that uses it. Other projects keep their own keys.
3. Press Return on **Skip test** to save the key offline. To test it, check your [available credits](https://platform.openai.com/settings/organization/billing/credit-grants), select **Send test request** or type `verify`, then press Return to authorize one potentially billable request. The test uses a fixed synthetic task with no project notes and starts no workers. A failed test leaves saved keys unchanged. Setup rechecks the selected key and its scope after the test. If the checkout or active saved key changed during verification, run setup again.

#### 2 of 2 · Enable routing?

Setup offers this step only in an eligible checkout without an existing installation. Your key choice already applies, even if you cancel here. A successful key test leaves routing unchanged.

- **Leave routing off** (`n`, the default) finishes without installing a hook.
- **Enable Personal mode** (`p`) installs routing for this checkout and leaves `AGENTS.md` unchanged.
- **Enable Team mode** (`t`) edits `AGENTS.md` and creates files for review in Git.

The summary shows routing first, then the active key and test result. **Skipped** means setup made no API request. If routing is **Off**, choose one of the displayed `codex-router init` commands to enable it later. Outside Git or with `--shared`, setup leaves project installations alone.

For **Installed** and **Already installed**, setup checks local files and reports the mode, worker count and current settings. It leaves an existing installation in place. Run [`codex-router verify`](#verify-your-first-routed-prompt) to review the hook and try your first prompt. Only Codex can show whether a worker actually ran. If setup finds a broken installation, run `codex-router doctor` in that checkout before trying again.

To switch a project back to the default key, run setup for that project and choose **Use default key**. Setup checks that a default is saved. To forget a project key even without a replacement, use [`codex-router key remove --project`](#forget-a-saved-key).

### How the router selects a key

A nonempty `DECISIONS_API_KEY` takes priority over both saved keys. Setup uses it without accessing Keychain. Unset it to manage saved keys through setup. Explicit key removal can still access the selected Keychain entry. Outside macOS use the environment variable.

On macOS, keys stay in Keychain under **Codex Decisions**. The default account is `router`. Each project account uses a hash of the checkout's absolute path and local Git metadata identity. Subdirectories share a key with their Git root. Separate clones and worktrees have separate accounts. If you move or recreate a checkout, run setup again before routing. Without a matching project key, the router uses the default key. If a project key is invalid or inaccessible, routing stops.

For automation, `codex-router key` accepts piped input and replaces only the default key without prompting or verifying. Never put keys in command arguments, configuration files or chat.

## Enable routing separately

You can [preview a request offline](#inspect-a-single-request) before you have a key. If you already have one, you can enable routing without running setup again.

1. If you already enabled routing during setup, skip to step 3. Otherwise, choose a trusted Git repository and work from its root. Homebrew installations create the hook shortcut during `init` if needed. For standalone or source installations, check that `~/.local/bin/codex-router` points to the build you intend to use.
2. Run `codex-router init --personal /path/to/project` from any directory for a local installation. For Team mode use `codex-router init --team /path/to/project`. Plain `init` and `zsh scripts/enable.command /path/to/project` select Team. These commands leave credentials alone.
3. Edit the settings file shown by `codex-router status` if you want project-specific classification. Keep its context brief and free of private data.
4. Run [`codex-router verify`](#verify-your-first-routed-prompt) in the checkout. The default coordinator is Sol Low when no project configuration existed. Existing project settings and manual model choices take precedence.

## Verify your first routed prompt

```sh
codex-router verify
codex-router verify --json /path/to/project
```

The optional key test in `setup` sends a synthetic Decisions request without running Codex. The separate `verify` command starts with the [local doctor checks](#diagnose-routing). It never calls Decisions, starts Codex, approves hooks or changes your installation. Choose **Finish offline** to stop here.

| Local result             | What to do                                                                                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local checks passed**  | The router found a local key source and no issues. Codex trust, API access and execution still need verification.                                                                     |
| **Warnings**             | Review each warning before continuing. If Codex is missing from PATH, run `command -v codex` in the shell where you use Codex. If it prints nothing, install the CLI or correct PATH. |
| **Verification blocked** | Fix the errors first and rerun `codex-router verify`. A failed installation check skips credential lookup. The guide stops before offering a prompt.                                  |

### Visual walkthrough

Use two terminals on the same Mac, under the same user account, in the same checkout. This illustration uses an example hook path and worker. The check code is deliberately incomplete. Follow your terminal's values.

![Four steps for checking a Codex hook, submitting a one-time prompt and comparing the completed worker with the selected profile](verification.svg)

1. **Terminal 1 · Router.** Run `codex-router verify`. Review the local result. Leave the guide open if you plan to continue.
2. **Terminal 2 · Codex.** Run `codex` and sign in with ChatGPT. In [`/hooks`](https://learn.chatgpt.com/docs/hooks), find the `UserPromptSubmit` command `"$HOME/.local/bin/codex-router" hook` exactly once. Match the file shown in Terminal 1, either `.codex/hooks.json` or `.codex/config.toml`. Check [other prompt hooks](#existing-codex-hooks) and [linked worktree overrides](#worktrees-and-branch-switches). Approve only if you trust the checkout and command. Use [`/new` and `/model`](https://learn.chatgpt.com/docs/developer-commands?surface=cli) to start a fresh chat and choose Sol with Low reasoning effort.
3. **Router → Codex → Router.** Check [available credits](https://platform.openai.com/settings/organization/billing/credit-grants) and review any configured notes. In Terminal 1, choose **Show prompt**. Paste the line with its unique check code into Codex once, without extra spaces or line breaks. This uses ChatGPT and can spend API credits. Decisions receives the prompt and applicable notes. Terminal 1 automatically shows the matching selection or reports a blocked route. This works with route updates, history and worker tracking off.
4. **Codex → Router.** Wait for Codex to finish. Open [`/subagents`](https://learn.chatgpt.com/docs/agent-configuration/subagents) and inspect the child task for this turn. Compare its role, model and effort with Terminal 1. Select **Matched and returned 42** only if the worker finished, matched all three and returned 42. If any detail is hidden, choose **Could not confirm**. The guide never infers execution from the answer, a progress message or a nearby history entry.

### Checking Codex in the desktop app

The [desktop engine trials](desktop.md) used the bundled app server. To check the interface yourself, keep the guide in Terminal 1 and use the [Codex workspace in ChatGPT desktop](https://learn.chatgpt.com/docs/app) for the second half of the walkthrough.

1. Open the **same local checkout** on the same Mac. Avoid cloud tasks and linked worktrees for this check. A terminal-only `DECISIONS_API_KEY` might be missing from the desktop app’s environment. Check the key source with `codex-router doctor`.
2. Use **Review hooks** in the composer or **Settings → Hooks** per the [hook guide](https://learn.chatgpt.com/docs/hooks). Confirm the source and exact command shown in Terminal 1. Only approve trusted commands. If the hook is missing, stop before sharing the prompt.
3. Start a fresh Codex chat and select Sol Low if available. Follow step 3 above only after checking credits and project notes. Use the same one-time prompt once.
4. Inspect the [child thread](https://learn.chatgpt.com/docs/agent-configuration/subagents) for this submission. If the app does not expose the worker’s role, model, effort or completion, select **Could not confirm** in the guide. A reported selection or the answer 42 alone cannot verify execution.

### Verification problems

| What happened                  | What to check                                                                                                                                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hook missing or disabled       | Review project trust, the file path and hook approval in `/hooks`. Reopen the project in Codex.                                                                                                                  |
| No matching result             | Press Return for **Show help** while the guide keeps listening. Avoid resending the prompt. Confirm both processes use the same Mac, user, checkout and router build. A sandbox can prevent local communication. |
| Blocked or duplicate results   | Review the error in Codex, inspect `/hooks` for repeated commands and run `codex-router doctor`. Check API usage before trying again.                                                                            |
| No worker or unexpected result | Check subagent support, permissions, the coordinator's instructions and any escalation in the same turn.                                                                                                         |

If the checkout, installation or routing settings change during verification, restart the guide. This includes changes to project notes, directory notes and the request timeout.

Choose **Stop checking** while waiting or press Ctrl+C to exit the guide. A prompt already submitted to Codex may still run.

The guide listens on a temporary Unix socket in a private directory under `/tmp`. The hook sends a fixed-size digest derived from the check code and a known profile or blocked outcome. If another matching result arrives while you review the worker, the guide stops and reports a duplicate. It keeps results in memory and closes the socket on completion or cancellation. It reads no transcripts and needs no history database. This local signal helps diagnose routing. It cannot authenticate the client or establish hook approval.

See [what Codex Router can verify automatically](verification.md) for the CLI and desktop engine results, including disabled hooks and linked worktrees.

Using `--json` or redirecting any standard stream runs just the offline checks. The JSON report gives `summary.status` (`passed`, `warning` or `blocked`), counts in `summary.blockers` and `summary.warnings`, and details in `local.checks`. Warnings alone leave `local.ok` true. Both `hookApproval` and `workerExecution` remain `unchecked`, and `selection` stays null. A failed local check exits with 1. In the interactive guide, a missing hook, blocked or duplicate result, or unconfirmed worker also exits with 1. A successful local check followed by **Finish offline** exits with 0.

## Git and installation modes

Choose key scope and installation mode independently. A default key works with Personal routing, and a project key works with Team routing.

| Mode                  | Preview changes at the project root      | What Git sees                                                                                          |
| --------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [Personal](#personal) | `codex-router init --personal --dry-run` | Leaves `AGENTS.md` untouched. A local `.codex/.gitignore` keeps generated files out of normal staging. |
| [Team](#team)         | `codex-router init --team --dry-run`     | Adds a marked section to `AGENTS.md` and creates project files for review. Plain `init` selects Team.  |

Both modes add ten worker profiles, a submission hook and a manifest under `.codex/`. Neither stages nor commits files. Append a repository root path to preview another checkout. Installation repeats the checks, rejects conflicts and verifies the result.

### Existing Codex hooks

Existing inline hooks in `.codex/config.toml` stay in place.

| Existing project files   | Personal                                                        | Team                                      |
| ------------------------ | --------------------------------------------------------------- | ----------------------------------------- |
| No `.codex/hooks.json`   | Creates a local hook file                                       | Creates a hook file for review in Git     |
| Only `.codex/hooks.json` | Creates a local `.codex/config.toml` with the router commands   | Appends a group to the existing hook file |
| Both files               | Unavailable because either change would affect an existing file | Appends a group to `.codex/hooks.json`    |

**Check what other hooks do before approving routing.** [Codex runs matching command hooks concurrently](https://learn.chatgpt.com/docs/hooks). Even if a different `UserPromptSubmit` hook rejects a prompt, Decisions may already have received it and consumed credits. Leave routing off if a hook must screen prompts before transmission. Review user, system, plugin and nested project hooks separately in `/hooks`. Setup checks the project root only.

Codex may warn when it loads hooks from both project files. Review each command in `/hooks` and approve only those you trust. Copying a command into both files can run it twice.

In a shared JSON file the router adds its own unconditional group after any existing groups. It keeps existing commands, matchers and their order. The manifest identifies the router template without copying existing commands. You can edit other groups while routing is installed. Preserve the generated groups exactly, including their formatting. Removal strips only those groups and keeps the file. If you also use `execution on`, the same rules apply to the observer.

Codex CLI 0.179.0 skips the entire JSON file if it contains top-level fields other than `description` and `hooks`, including `$schema`. For `mcp_tool` handlers, omit `input` or supply a JSON object. A command's `async` must be a boolean when present. Optional fields such as `matcher`, `timeout` and `statusMessage` can be `null`. Check the commands in `/hooks` after correcting the file.

### Resolve setup conflicts

Run `codex-router doctor` in the checkout. When routing is absent, it checks both modes and skips credential lookup. Setup offers only available modes and always defaults to leaving routing off.

| What you see                  | How to proceed                                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invalid hook file             | Check the JSON or TOML, event arrays, groups and handlers. Resolve duplicate JSON keys before retrying.                                                                 |
| Existing Codex Router command | Review `/hooks` and the project files for a duplicate `codex-router hook` or `codex-router observe`. Restore an incomplete installation before trying to install again. |
| Personal unavailable          | Review tracked or staged files and existing `.codex/.gitignore` rules. Choose Team only if you intend to create changes for Git.                                        |
| Team unavailable              | Check the project instruction limit and `.codex/router.json`. Personal mode can leave those files untouched.                                                            |
| Neither mode available        | Resolve the reported issue or choose another project. To manage just the default key, run `codex-router setup --shared`.                                                |
| Incomplete installation       | Restore the original managed files and manifest from a trusted copy. Run `codex-router doctor` again before retrying setup.                                             |

Setup rechecks the project before an optional test request and after the last Keychain read before each key change. If a new conflict stops setup during verification, the test may already have used API credits. If you already saved a key and routing fails later, the key stays in Keychain. After resolving the issue, run `codex-router setup` again and keep that key. You can skip the test.

### Personal

Choose this mode when only you want routing. The submission hook supplies the coordinator instructions with the selected worker on each turn. The router leaves the team's `AGENTS.md`, the root `.gitignore`, Git configuration, index and shared worktree exclusions alone.

The installer creates a self-ignoring `.codex/.gitignore` with exact paths for the files it generates. Other Codex files remain subject to the project's own rules. A linked worktree has its own router files. [Check which hooks Codex loads](#worktrees-and-branch-switches). Installation stops if a managed path is tracked or staged, a conflicting ignore file exists, or Git cannot verify the exclusions. It never silently switches to Team mode.

Personal settings live in `codex-router-settings.json` under the checkout's Git directory. The CLI creates the file with owner-only permissions. Personal mode leaves a branch's `.codex/router.json` alone. History changes normally use a temporary file in Git metadata. If Git metadata and Team settings live on different filesystems, the atomic rename may fail. In that case edit the Team setting directly.

### Worktrees and branch switches

**Verify the source paths in `/hooks` before submitting a prompt.** [Codex can load hooks from the main checkout](https://learn.chatgpt.com/docs/hooks#where-codex-looks-for-hooks). In offline checks with Codex CLI 0.179.0, `hooks/list` skipped project hooks installed only in the linked worktree, including inline hooks. Setup, status and doctor warn about this. They inspect local project files and leave the main checkout untouched. If you need independent hooks, use a separate clone.

Use `codex-router status` inside each worktree to check its installation and settings path. Each linked worktree uses its own directory from `git rev-parse --absolute-git-dir` for personal settings, history and follow-up hints. Install Personal mode separately in each worktree that needs it. A committed Team installation follows the branch. Each checkout can have its own Keychain item or use the shared default.

Personal notes survive a branch switch, including a switch to a branch that tracks `.codex/router.json`. Git can still overwrite ignored hooks, worker files or the manifest if the destination branch tracks those paths. Use `git switch --no-overwrite-ignore <branch>` to stop on a collision. Check `codex-router status` after switching branches or changing ignore rules. Force-adding files can expose them, and cleaning ignored files can delete them. Inspect a rule with `git check-ignore -v .codex/hooks.json`.

Removing or pruning a worktree can delete its Git metadata. Back up personal settings and records you want to keep before removing the worktree. Git metadata stays local but is accessible to programs with filesystem permission.

If you put a separate Git directory inside the working tree, Git can stage its contents. The router refuses to open history and follow-up databases there. Check for existing files before staging, then move the Git directory outside the checkout. In Team mode, `history off` can still disable recording using a private temporary directory outside the checkout on the same filesystem. If no safe location is available, set `history` to `false` in `.codex/router.json`.

### Team

The coordinator instructions occupy a marked section of `AGENTS.md`. The updated file must fit within `project_doc_max_bytes` (32 KiB by default). Existing permissions are preserved. Review the hook, worker definitions and settings as a team. Never commit credentials or private notes.

Review `git status --short --untracked-files=all` and `git diff` before committing. The CLI reports the count of ignored installation files. Pipe `codex-router status` to a JSON reader for the exact `ignoredTeamFiles` paths. Check the rules with your team before sharing. A partial commit can leave a broken hook. Each teammate needs the CLI, their own API access and hook approval in Codex.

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

## Pause and resume routing

Run these commands from anywhere in an installed checkout. Each accepts an optional directory path.

| Command               | Effect                                                                               |
| --------------------- | ------------------------------------------------------------------------------------ |
| `codex-router pause`  | Ask the current main chat to handle new prompts directly, without calling Decisions. |
| `codex-router status` | Check whether routing is installed and paused.                                       |
| `codex-router resume` | Restore routing for subsequent prompts. Decisions can use API credits again.         |

Pause lasts until you resume or remove the installation. It covers all chats using this checkout, across terminal restarts and branch switches. Other worktrees and clones are independent, including in Team mode. Repeating a command is safe. Piped `pause` and `resume` results include `root`, `mode`, `paused` and `changed`.

**Keep the hook enabled and trusted.** It still runs and validates the installation. While paused, it supplies a turn-specific instruction to work directly, including in Team mode where the shared instructions normally require delegation. Codex may still display the hook's “Selecting Codex worker” label. The router skips key lookup, Decisions, follow-up hints and recording for paused submissions. It does not change the main model, cancel work already underway, disable other hooks or stop Codex from using your ChatGPT plan.

If you pause, replace the checkout or redirect its Git metadata while the router waits for Keychain, the router blocks that submission before contacting Decisions. A request already sent can still use credits. Check `codex-router status` before submitting again.

You can still use offline previews, browse the playground and read existing statistics. `route`, `retry` and live playground requests require resuming. `doctor` reports a warning and skips key lookup. `verify` stops before offering a prompt. Running `setup` keeps routing paused, but you can still authorize its separate API key test. Existing keys, settings and records stay intact. Unexpired follow-up hints can apply again after resuming.

The only change is a private `codex-router-paused` file in the worktree's Git directory. The router refuses to create it in stageable Git metadata. An edited, linked or unexpected marker blocks routing until you inspect it. Use [`remove`](#installation-checks-and-removal) to uninstall the hook before removing the CLI, even when paused.

## What happens on a turn

With routing active, each new text prompt follows these steps.

1. The UserPromptSubmit hook sends the submitted text, applicable project notes and an optional follow-up hint to GPT-6 Luna at the [Decisions endpoint](https://developers.openai.com/api/docs/guides/decisions). API usage can consume purchased credits after a grant runs out. The router excludes prior chat text, workspace files and native image attachments. Pasted content is included.
2. Two choice questions select GPT-6.2 Sol or GPT-6.3 Astra and low, medium, high, xhigh or max. Returned choices are checked by name against the permitted values. Refusals, timeouts, missing credentials and malformed responses produce a block response.
3. The hook asks the coordinator to delegate as its first tool call. It requests a fresh worker with `fork_turns: "none"` and passes the task, relevant history, constraints, required checks and output format in one message. The worker investigates, executes and verifies the task under the project’s permissions. Its instructions prohibit further delegation.
4. The coordinator asks for a long wait that returns when the worker finishes. It waits again only if work is still in progress. It checks the returned evidence against the request, asks the same worker for missing verification and reports the result without repeating completed work.
5. For unresolved task complexity the coordinator may request one escalation. The CLI accepts only `retry <worker> complexity`. Decisions sees the previous worker, reason and project context. It can choose a stronger eligible profile or stop. The coordinator must enforce the one-retry limit and avoid retrying refusals, missing permissions or missing information. A retry also needs API connectivity and access to the key in its environment.

The hook gives instructions to Codex. It cannot force worker execution, change the parent model or guarantee a particular wait duration. Untrusted hooks, interruptions and client restrictions can prevent routing. Steering an active turn may update the existing worker. The handoff changes take effect through the CLI without replacing existing project files.

**Can I choose a worker for one prompt?** Worker names in a prompt are treated as task text. The [playground](#routing-playground) lets you compare profiles, but the choice stays in the playground. See the [per-prompt override investigation](overrides.md) for what the hook can detect.

### Inspect a single request

Use synthetic text. Both previews print the request, including your input. They make no API call and return no recommendation.

```sh
# From any folder, without a project or a key
printf '%s' 'Fix the failing timezone test' | codex-router preview --defaults

# From an enabled checkout, with the notes for this directory
printf '%s' 'Fix the failing timezone test' | codex-router preview
```

**Live selection** sends the text and applicable notes to Decisions and can spend API credits. Check [your balance](https://platform.openai.com/settings/organization/billing/credit-grants) before running this in an enabled checkout.

```sh
printf '%s' 'Fix the failing timezone test' | codex-router route
```

This manual request starts no worker. It appears as a manual selection when history is on. Neither command uses chat follow-up hints. To check a submission hook and worker together, use [first-run verification](#verify-your-first-routed-prompt).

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

The hook asks the coordinator to name the selected model and effort in its first progress update and to mention a new selection on retry. When the requested format allows, the coordinator is also asked to name the worker that returned the result only if confirmed. The coordinator may skip updates, especially for exact-output requests. Set `"showRoute": false` to omit these instructions. This works independently of history. Check the subagent panel for evidence of worker execution.

History starts off. From anywhere in the checkout, use `codex-router history on` to start recording. Use `codex-router history off` to stop. Both commands accept a project directory and edit only the history setting in the active settings file. In Team mode, review the change before committing it. A shared setting enables or disables recording for everyone who picks it up.

The router rechecks recording after each Decisions response. Turning history off while a request is pending skips that entry. A locked, damaged or inaccessible history database produces a warning and leaves the validated selection available. The hook surfaces the warning in Codex. Piped `route` and `retry` results include `historyWarning` when recording fails.

| Command                                      | What it shows                                      |
| -------------------------------------------- | -------------------------------------------------- |
| `codex-router stats`                         | All recorded selections and the ten latest entries |
| `codex-router stats --days 7`                | Selections from the last seven 24-hour periods     |
| `codex-router stats --interactive`           | Browse the overview and details with arrow keys    |
| `codex-router stats --interactive --days 7`  | Open the interactive report on the last seven days |
| `codex-router stats --json /path/to/project` | A machine-readable snapshot for another checkout   |

Use `--days` with a whole number from 1 to 9,999. The time range applies to selections and worker observations. Times are UTC. The report is read-only and works with retained records even after routing is removed.

In the interactive report, use **↑/↓** or type a shortcut and press **Return**. Choose **Overview** (`o`), **Profiles** (`p`), **Recent selections** (`s`) or **Worker activity** (`w`). All four views use the same snapshot. **Time range** (`t`) loads the last 24 hours, 7 days, 30 days or all time. **Refresh** (`r`) reloads the current period. **Exit** (`q`) is the default.

The menu requires an interactive terminal. With redirected output, `stats` always returns a JSON snapshot, even with `--interactive`. Use `--json` on its own to force JSON in a terminal. The bars and percentages are calculated for display from the existing profile counts.

- **Selections** count successful recommendations while history was enabled. The report separates submitted prompts, manual `route` checks and complexity retries. Older entries without a known source appear as unknown. The model bars combine all effort levels. Both model and profile shares include all recorded sources in the period. Recent selections show up to ten entries, newest first. A dash in the token column means usage was unreported.
- **Mean latency** measures Decisions response time across the selected requests. Hook startup and worker execution are excluded. The configured request timeout ranges from 1,000 to 15,000 ms.
- **Estimated input cost** uses the [standard uncached rate](#costs-and-spending-limits) for reported tokens only. For example, **Token coverage** of 8 of 10 means the **Partial estimate** covers eight selections. A reported zero counts toward coverage. If no selection reported usage, the estimate is unavailable. Setup verification, failures and periods with recording off are excluded. Check [API usage](https://platform.openai.com/usage) for actual charges. The router cannot measure subscription usage or savings.

The local `codex-router.sqlite` database in the checkout's Git metadata stores timestamps, selected profiles, request sources, retry flags, latency and reported input token counts. It excludes prompts, notes, API keys, chat identifiers and raw answers. Turning off history or removing routing preserves the database. You can still read it with `stats`. Codex and OpenAI have their own data handling settings.

Run `codex-router --help` to see commands grouped by task. In a terminal, setup, help and project management use color and spacing to highlight choices and next steps. Set `NO_COLOR=1` to disable color. Piping `init`, `status` or `remove` to another program preserves JSON output. Setup requires an interactive terminal for input and prompts. Redirecting its standard output captures a JSON summary with `setup`, `routing` and, for installed projects, `project`. Hook responses always use JSON.

### Watch routing activity

Run `codex-router activity` in a checkout for a read-only snapshot. To follow changes, leave `codex-router activity --watch` open in a second terminal. It checks every two seconds and prints a new snapshot when the display changes. Press **Ctrl+C** to stop. Both commands accept a project path.

- **Routing** shows the local installation or pause state, history setting and worker hook configuration. Compare the expected hook file with the source in `/hooks`, especially in linked worktrees. Local files cannot confirm which hook an open Codex session approved or loaded.
- **Prompt selections** shows up to three recent recommendations from the submission hook across chats in this checkout, newest first in UTC. The time in milliseconds covers Decisions alone. Manual tests, retries and entries with an unknown source stay in [stats](#monitoring).
- **Worker observations** shows up to three independently observed child turns. Compare each role preset with the model that Codex reported for that child. A mismatch compares the observed model with its **own preset**. Even identical timestamps cannot establish which prompt a child handled.

For a specific task, open `/subagents` in Codex and inspect that turn's worker, model, effort and returned work. Empty sections mean there are no applicable records. Recording can be off, a hook can be unapproved, or an observation can arrive late. Use [verification](#verify-your-first-routed-prompt) to check a fresh submission.

Activity never enables recording, looks up keys, reads chats or sends requests. To start recording, enable [history](#monitoring) and optionally [worker activity](#worker-activity). Pausing or turning off recording keeps earlier entries visible. The watcher stops if the checkout identity changes or the installation or database fails validation.

Use `codex-router activity --json` for automation. Piping output also returns a single JSON snapshot, even with `--watch`. The `routing` field is `installed`, `paused` or `uninstalled`. The independent arrays `promptSelections` and `workerObservations` use UTC timestamps and omit prompts, notes, identifiers and turn hashes.

### Compare recorded usage

Run `codex-router stats --compare` to see the last seven days alongside the preceding seven in the same checkout. Set the length of **each** period with `--days`. For example, `codex-router stats --compare --days 1` compares the last 24 hours with the 24 hours before them. The command accepts a checkout path and `--json`. Use it separately from `--interactive`.

The comparison reads both periods from one local snapshot. It works after removal and does not enable recording. Sol and Astra counts cover prompt selections only. Manual checks, complexity retries and entries with an unknown source appear separately. Decisions latency and estimated input cost include all recorded sources. An asterisk marks partial token coverage. A dash means unavailable. Reported zero tokens count as known.

Optional worker observations count distinct observed child turns independently. A zero count means there are no records in that period. History or worker tracking may have been off. Differences between periods can reflect a change in workload or recording coverage.

JSON includes `current` and `previous` with inclusive `since_utc` and exclusive `until_utc` timestamps, `totals`, `promptSelections` and `workerTurns`. The current period includes the current second. `history` and `execution` reflect the current configuration only. `subscriptionSavings` is `null` because project history lacks participant token counts and matched direct runs. [See how omitting the coordinator affects estimates](usage-reporting.md).

### Worker activity

Run `codex-router history on` and then `codex-router execution on` in the checkout. The second command adds an asynchronous [PostModelRequest hook](https://learn.chatgpt.com/docs/hooks#premodelrequest-and-postmodelrequest) alongside the submission hook in `.codex/hooks.json` or the [generated Personal configuration](#existing-codex-hooks) and updates the router digest in `.codex/router-install.json`. Both files remain local in Personal mode. In Team mode, everyone sharing the change needs a CLI that supports the observer. Review the hooks in `/hooks` after changing them and start a fresh chat.

The observer runs locally after model request attempts, including coordinator attempts. It makes no API calls. Only completed sampling requests from recognized router workers count. The observer ignores coordinator events, failed or cancelled requests, compaction and events missing the required child identity. The [Codex CLI 0.179.0 event schema](https://github.com/openai/codex/blob/rust-v0.179.0/codex-rs/hooks/schema/generated/model-request.command.input.schema.json) supplies a model and child role but no reasoning effort. Other clients can omit these events. Background events can arrive late or be missed.

`codex-router stats --days 7` reports observed worker turns separately from selections. Multiple requests in the same child turn count once. The ten latest observations show the role preset and the model reported by Codex. The local history database stores the first observation time, role, model category and a hash of the checkout, session, child and turn for deduplication. No raw identifiers, transcripts, response text or request errors are retained.

In JSON, `execution` indicates whether the observer is configured. `workerTurns` counts observed child turns and `recentWorkerTurns` lists recent observations. A known model differing from the role's model produces `modelMatchesRole: false`. An unrecognized model appears as `other`, and distinct model categories in one turn appear as `mixed`. Both give a null comparison.

The child has its own turn ID. No selection is paired with an observation by timing or role. A completed request establishes model activity. Use the Codex subagent panel and the work itself to verify effort, completion and correctness. Missing evidence is inconclusive.

`codex-router history off` pauses both kinds of recording. `codex-router execution off` removes the extra hook while leaving selection history settings alone. Both commands keep previous records. Reinstalling routing starts with the execution hook off, even when reusing settings.

## Troubleshooting

See [Getting help](../SUPPORT.md) for a short diagnostic checklist and safe issue reporting.

| Symptom                                  | Next step                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command not found: codex-router`        | Check the [command and PATH for your installation method](#using-codex-router-in-your-terminal).                                                                              |
| Setup only offers a default key          | Run `codex-router setup /path/to/project` for a Git checkout.                                                                                                                 |
| Setup reports a conflict or omits a mode | Run `codex-router doctor` and [review the conflict](#resolve-setup-conflicts) before editing files.                                                                           |
| Setup saved a key but routing is off     | Run setup again, keep the key and choose an available mode, or [enable routing separately](#enable-routing-separately).                                                       |
| The wrong key is active                  | [Check key priority](#how-the-router-selects-a-key). An environment override takes precedence over both saved keys.                                                           |
| The key test returns 401, 403 or 429     | Check the [API project, permissions and spending limits](#costs-and-spending-limits).                                                                                         |
| Local checks pass but no worker runs     | Review any warnings, then [verify the hook and worker](#verify-your-first-routed-prompt). In a [linked worktree](#worktrees-and-branch-switches), check the hook source path. |
| Routing stops after a file edit          | Run `codex-router status` and check [managed files](#installation-checks-and-removal) before restoring anything.                                                              |

## Diagnose routing

Run `codex-router doctor` from anywhere in the checkout. You can also specify a directory.

```sh
codex-router doctor
codex-router doctor --json /path/to/project
```

Doctor checks the executable used by the hook, the command on your shell PATH, Codex CLI availability and the Git checkout. It checks the installation mode, router settings, project configuration, coordinator instructions, submission hook, worker profiles and Git visibility. If history or follow-ups are enabled, it checks storage paths and permissions without opening a database.

Doctor also looks for disabled hooks or subagents in your Codex user settings (`$CODEX_HOME/config.toml`, normally `~/.codex/config.toml`). These are warnings because project or session settings can override user defaults.

After local checks pass, doctor looks up the key in routing order and reports only its source. Possible sources are `DECISIONS_API_KEY`, the project's Keychain item and the default Keychain item. A failed check or a [routing pause](#pause-and-resume-routing) skips credential lookup. Other warnings, such as a custom coordinator, let the checks continue. To inspect just the installation without looking up a key, run `codex-router status`.

The report is read-only and offline. It cannot confirm API permissions, available credits, ChatGPT sign-in, project trust, hook approval or worker execution. Check `/hooks` in Codex. For a live key check, use the optional verification in `codex-router setup` after checking your balance.

The command exits with `1` for a failed check, including when routing is off, and `0` for a passing report with or without warnings. Piping output or passing `--json` returns the version, checkout root, mode, `ok`, `credentialSource`, individual `checks` and manual checks. Each check has an ID, a status (`pass`, `warn`, `fail` or `skip`), a message and an optional fix. Review the checkout path before sharing a report.

## Installation checks and removal

Run `codex-router status` to check the shortcut and project installation. It exits with an error for inconsistent installations, including a different hook command, incomplete manifest, disabled features, changed worker definitions, missing Team instructions or exposed Personal files. The hook, `route` and `retry` check the installation before reading credentials and again before contacting Decisions. A retained settings file alone cannot authorize routing. Generated files and router groups in shared JSON are checked byte for byte, including whitespace. Valid edits to the active settings file and instructions outside the marked section are supported.

Run `codex-router remove` at the project root to disable routing in this checkout. Local history and any edited or reused settings stay in place. Removal checks the manifest and protected files before making changes and verifies the result. If the manifest is damaged, restore the original from a trusted copy. Restore or move aside edited managed files before retrying removal. A moved executable can still remove an intact installation. [Reinstall with previous settings](#reinstall-with-previous-settings) to restore your preferences. Removal preserves both default and project keys. Reinstalling in the same checkout reuses the saved key. To forget either key separately, follow the steps below.

### Forget a saved key

Run `codex-router key remove` for an interactive choice, or select a specific entry up front.

| Command                                    | Keychain entry                                                      |
| ------------------------------------------ | ------------------------------------------------------------------- |
| `codex-router key remove --project [path]` | Only the Git checkout containing the directory, even after `remove` |
| `codex-router key remove --shared`         | Only the default key, from any directory                            |

Review the scope and press Return on **Cancel** to keep the key, or select **Remove saved key** and press Return. A missing entry leaves all other keys alone. After project key removal, routing uses the default if available. Projects relying on a removed default need a replacement. Run `codex-router doctor` in an enabled checkout to check the active source.

Removing a local copy leaves `DECISIONS_API_KEY` and the [key at OpenAI](https://platform.openai.com/api-keys) unchanged. Unset the variable and remove its assignment from your shell configuration if you no longer want it. Revoke the key at OpenAI if you want to invalidate it everywhere. Remove project keys **before moving or deleting a checkout**. For an old checkout you can no longer access, inspect **Codex Decisions** in Keychain Access. Only delete entries you can identify.

### Uninstall the CLI

If you only tried the demo with Homebrew and never created a hook shortcut, run `brew uninstall codex-router`. Otherwise, follow these steps.

1. Close active Codex sessions. In every other enabled checkout or worktree, run `codex-router remove` at its root. If you also want to forget its local key, run `codex-router key remove --project` there. The CLI has no project registry. Leaving a hook enabled after uninstall will break routing there.
2. Run `codex-router uninstall --dry-run` in the last checkout, or outside Git if all projects are disabled. The preview checks the installed command and any current project removal without reading keys, changing files or sending requests.
3. Run `codex-router uninstall`. Keep all keys by default or select this checkout's key, the default, or both. Only selected entries are read. Check the checkout path and installation type before choosing **Uninstall Codex Router** or **Remove hook shortcut** for Homebrew. In Team mode, coordinate with teammates and review the resulting Git changes. Return on **Cancel** leaves everything unchanged.
4. For Homebrew only, run `brew uninstall codex-router` to remove the package after removing the shortcut.

The command uses the same safeguards as `remove`, then forgets selected keys and finally removes the standalone binary, source link or Homebrew shortcut at `~/.local/bin/codex-router`. If a later step fails, earlier changes may already have taken effect. Review the reported steps before retrying. `key remove` and `uninstall` require an interactive terminal for confirmation. Redirecting stdout returns JSON. The uninstall preview also works without a terminal.

If Git cannot identify the checkout, run `git status` and repair the reported problem before retrying. If a router command remains in a shared hook file after a partial revert, restore the original manifest and matching managed files from a trusted copy. Run `codex-router doctor` and repeat the uninstall preview. Preserve the other hook groups.

**Optional cleanup**. Review these items before deleting anything you might want to keep.

- Edited or reused settings stay at the reported path. In each checkout, `git rev-parse --absolute-git-dir` locates its own Git metadata. With all hooks stopped, you can discard `codex-router.sqlite` (history), `codex-router-followups.sqlite` (hints), `codex-router-settings.json` (Personal settings) and individual `codex-router-settings-backup-…json` backups there. Team settings live in `.codex/router.json`. Check for shared or tracked changes first.
- Source installs leave the checkout and its build intact. Review your work before deleting a dedicated source checkout, normally `~/.local/share/codex-router`. A development link can point to a different directory.
- The PATH entry for `~/.local/bin` may serve other tools. Only remove the [installer's line](#using-codex-router-in-your-terminal) from `~/.zshrc` if you no longer need it. Keep the directory and other commands intact.

## Prepare macOS release assets

Run `bun run check` and `bun run package:macos` on macOS with the Bun version pinned in `package.json` and the Xcode command line tools. Bun may download the other architecture's runtime. The packaging script builds both targets in a temporary directory, verifies each architecture and signature, and checks the native CLI version. It writes the following four files to `dist/macos/` without publishing them.

- `install.sh` includes the release version and both compressed file digests.
- `codex-router-darwin-arm64.gz` and `codex-router-darwin-x64.gz` contain the standalone executables.
- `SHA256SUMS` covers the installer and both archives. Run `shasum -a 256 -c SHA256SUMS` from the output directory.

Packaging checks the four asset destinations and the Homebrew formula before building and again before replacing any files. Output directories must be real directories. Existing output files must be regular files. If a check fails, inspect the reported path and move the conflict aside before retrying.

Run `bun --no-env-file tests/release.ts` to check the changelog, checksums, generated installer and formula. Test `install.sh --local` with a disposable home and isolated PATH on each supported architecture. The source file `scripts/install-macos.sh` is a template and cannot install a release by itself.

For an authorized release, wait for the [tag checks](evaluation.md#github-actions) to pass. Attach all four files from the same build to the matching `v<version>` draft before publishing. Check the **Check published downloads** job afterward. If the downloads fail validation, correct the assets and rerun the failed job before updating the tap.

### Prepare the Homebrew tap

The same packaging run renders `scripts/codex-router.rb` into `dist/homebrew/Formula/codex-router.rb`. The formula pins both archive URLs to the release tag and uses their SHA-256 digests. Keep it separate from the four release assets. Test it in a disposable Homebrew prefix with a temporary home and a local tap. For an offline test, replace only the URL base in the test copy with a `file://` URL for the local assets. Run `brew install zpresende/tap/codex-router` and `brew test zpresende/tap/codex-router`. Check the shortcut across upgrades and removal.

After an authorized GitHub release, verify both published archive checksums against the generated formula. With separate publishing approval, copy the unmodified formula to `Formula/codex-router.rb` in [`zpresende/homebrew-tap`](https://github.com/zpresende/homebrew-tap). Test a fresh install from the public tap in a disposable prefix and confirm `codex-router --version` matches the release.

[Common commands](#common-commands) · [Back to the quick start](../README.md#start) · [Evaluation guide](evaluation.md)
