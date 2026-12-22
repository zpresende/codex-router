# Can Codex Router verify a setup automatically?

**Keep hook approval and the final worker check in Codex.** A client connected to the active Codex session can inspect hook state. A separate terminal running `codex-router verify` can confirm that it received a selection for the one-time prompt. Neither observation establishes which worker completed the task.

The [interactive guide](reference.md#visual-walkthrough) displays the selection automatically, even if Codex is still working. A blocked result stops the guide. A second matching result during worker review invalidates the selection. The user still reviews hook trust, submits the prompt and confirms the completed worker.

## What both engines reported

On 22 December 2026, we tested the 1.4.0 development checkout with Codex CLI `0.179.0` and the ChatGPT desktop app's bundled engine `0.179.0-alpha.5.1`. Both returned the same findings from [`hooks/list`](https://learn.chatgpt.com/docs/app-server) in disposable Git projects. We used fresh app servers with isolated homes and simulated trust settings. We did not open the desktop interface, read chats, run workers or send Decisions requests.

| Test                                                         | Result in both engines                                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Project trust absent, or hooks disabled globally             | No project hook listed. The empty result alone cannot distinguish the causes.                       |
| Project trusted, command awaiting approval                   | The command appeared as `untrusted`.                                                                |
| Current hook hash approved                                   | The submission hook appeared as `trusted`. The optional worker observer required separate approval. |
| Approved hook disabled individually                          | Still `trusted`, with `enabled: false`.                                                             |
| Hook status message changed after approval                   | `modified`, even though the command was unchanged.                                                  |
| Identical command in user and project hooks                  | Two entries with different sources and paths.                                                       |
| Personal routing installed in both main and linked checkouts | The linked checkout reported the **main checkout's** hook file.                                     |
| Personal routing left only in the linked checkout            | No submission hook appeared in the linked checkout.                                                 |

Team used `.codex/hooks.json` with and without pre-existing hooks. Personal used that file in a clean checkout and `.codex/config.toml` when JSON hooks already existed. The worktree cases used Personal with no pre-existing hooks. Check the source path in the active session before submitting a prompt, especially in a linked worktree.

### Why a fresh server is insufficient

The installed protocol supports querying a directory or a loaded thread. A directory query in a new process cannot establish what an already running chat loaded. Starting and querying a fresh server also created SQLite files in the temporary Codex home. Running this against a user's home would break the read-only expectations of `doctor` and `verify`.

A future integration inside the active client could query `hooks/list` with the loaded thread ID. Require exactly one matching synchronous `UserPromptSubmit` command, the expected project source and path, `enabled: true`, current trust and no discovery errors. Surface warnings and treat incomplete evidence as unchecked. Leave approval to the user.

## What would prove worker execution?

We inspected the generated app-server types for both builds and reviewed the [existing controlled benchmark](evaluation.md#verifying-worker-completion). These findings describe the evidence available to a client. This investigation included no new live worker trial.

| Evidence                                               | What it establishes                                                                      | What remains unknown                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [Guide's private socket](../src/probe.ts)              | A matching selection, block or duplicate signal for this check                           | Caller authenticity, hook approval and worker execution                                                |
| `hook/completed` or a delegation request               | Hook outcome or requested worker profile                                                 | Which worker ran and finished                                                                          |
| [Optional worker observer](../src/execution.ts)        | A successful child model request, role and model category                                | Parent submission, reasoning effort, completion and answer                                             |
| [Subagent hooks](https://learn.chatgpt.com/docs/hooks) | Child identity and role. A stop hook can receive the last message.                       | Resolved reasoning effort. Adding these hooks would require more approvals and expose message content. |
| Experimental thread metadata                           | Lifecycle, child identity and sometimes model                                            | Resolved effort and answer. Other metadata can include assignment previews.                            |
| Live `subAgentActivity` events                         | Child identity, model and effort when present at startup, and completion or interruption | Role and answer need separate evidence. Missing fields are inconclusive.                               |

An automatic pass would require linking the exact parent turn to the child, checking the role and resolved model and effort, and confirming that child finished and returned 42. A completed wait only counts when it explicitly reports that child as completed. Reusing a worker requires fresh evidence, and escalation requires checking both workers.

The benchmark controls its own session and can correlate live events. The guide receives only a digest and cannot make that link. Reading thread history can expose messages, and matching events by time can pick the wrong worker. Keep the [manual worker check](reference.md#verify-your-first-routed-prompt) and choose **Could not confirm** when details are missing.

## Repeat the offline checks

Run the [discovery test](../tests/desktop.ts) with the CLI on `PATH` or the engine bundled with ChatGPT on macOS, respectively.

```sh
bun --no-env-file tests/desktop.ts --offline --cli
bun --no-env-file tests/desktop.ts --offline
```

The test checks both installation modes, hook trust, disabled and modified hooks, duplicate commands and removal. It reports the observed worktree sources separately so future engine changes remain visible. It removes its temporary projects and homes. The JSON fields `desktopUI` and `workerExecution` stay `unchecked`.

To review the protocol on a different build, run that executable's `app-server generate-ts --experimental --out <temporary-directory>` with disposable `HOME` and `CODEX_HOME` directories. Compare `HooksListParams`, `HookMetadata`, `ThreadItem` and `ThreadTurnAgentActivity` with the same build's output without `--experimental`. Generated types describe possible fields. They cannot establish that a specific session supplied them.
