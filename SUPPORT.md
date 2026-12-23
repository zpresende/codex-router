# Getting help with Codex Router

Start in the checkout where you saw the problem. Use the same terminal you use for Codex. You can do all the checks below without sending a prompt or spending API credits.

| Symptom                                          | First check                                                | What to do next                                                                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| The shell cannot find the command                | `command -v codex-router`                                  | [Check PATH](docs/reference.md#using-codex-router-in-your-terminal). For Homebrew, check `brew list --versions codex-router`.                 |
| The menu or a command is missing                 | `codex-router --version` and `codex-router --help`         | [Check for updates](docs/reference.md#update-the-cli). The menu requires an interactive terminal on all three streams.                        |
| Setup cannot offer Personal mode                 | `codex-router check`                                       | [Review conflicts](docs/reference.md#resolve-setup-conflicts). Keep existing hooks and settings. Team mode creates changes for Git.           |
| Setup completed but nothing routes               | `codex-router status`                                      | If routing is off, run setup again and explicitly enable a mode. If paused, review costs and use `codex-router resume`.                       |
| The hook is missing or listed twice              | Open `/hooks` in Codex                                     | Check trust and [worktree discovery](docs/reference.md#worktrees-and-branch-switches). Approve only the intended command and checkout.        |
| A prompt was blocked                             | `codex-router doctor`                                      | Check the reported key source and [HTTP error guidance](docs/reference.md#costs-and-spending-limits). Doctor can request Keychain access.     |
| The selection appeared but the worker is unclear | Inspect `/subagents` for that turn                         | Check the completed worker, model, effort and result. [Verification help](docs/reference.md#verification-problems) explains missing evidence. |
| Activity looks empty                             | Check history and worker tracking in `codex-router status` | Both start off. [Enable recording](docs/reference.md#monitoring) only if you want to collect future activity.                                 |

On older releases without `check`, use `codex-router init --personal --dry-run` before setup. See the [full troubleshooting guide](docs/reference.md#troubleshooting) for more cases.

## Report a problem safely

[Search existing issues](https://github.com/zpresende/codex-router/issues) or [open an issue](https://github.com/zpresende/codex-router/issues/new/choose). Include version numbers, installation method, macOS version and architecture, routing mode and whether you use a linked worktree. Give short reproduction steps using a disposable project and synthetic examples. Summarize the expected result and the first unexpected message.

Issues are public. Remove usernames, paths, prompts, project notes, configuration contents and identifiers. Never attach credentials, raw diagnostic output, terminal recordings or databases. If you exposed a key, revoke it with the provider. For a suspected security vulnerability, use private vulnerability reporting on GitHub if available. Avoid publishing sensitive details in an issue.
