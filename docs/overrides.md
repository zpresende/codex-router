# Can I pick a worker for one prompt?

**There is no per-prompt worker override today.** Keep automatic routing as the default. If we add a manual choice, use a separate profile picker that can confirm which submission the user meant. A worker name at the start of a pasted bug report should never change who handles the task.

For now, the [playground](reference.md#routing-playground) lets you compare profiles without starting workers. [Pause](reference.md#pause-and-resume-routing) asks the main chat to work directly across the checkout until you resume. Neither sets the worker for your next prompt.

## What reached the hook

On 22 December 2026 we tested the 1.4.0 development checkout with Codex CLI `0.179.0` and the ChatGPT desktop app's bundled engine `0.179.0-alpha.5.1`. We submitted seven synthetic inputs to each engine through the [Codex app server](https://learn.chatgpt.com/docs/app-server). A disposable hook blocked all 14 submissions before model execution.

The test string was `[worker astra high] Fix the test.` The brackets are sample text only.

| App-server input                                 | What both hooks received                       |
| ------------------------------------------------ | ---------------------------------------------- |
| One text item                                    | The full string                                |
| Same item with a client message ID and trigger   | Identical text, neither metadata field exposed |
| Same item with a UI span over the label          | Identical text, no span                        |
| Two items split inside the label                 | Identical text, no item boundary               |
| Label and task as separate items without a space | The two strings joined without a separator     |
| Spaces around the string                         | Spaces preserved                               |
| Newlines around the string                       | Newlines preserved                             |

Both engines supplied `prompt`, `cwd`, `session_id`, `turn_id`, `hook_event_name`, `model`, `permission_mode` and `transcript_path`. We matched the hook's session and turn IDs to the app server's thread and turn IDs in all 14 cases using temporary digests. A client that owns the submission can therefore identify the corresponding event on these builds. Supplying `clientUserMessageId` and `turnTrigger` on `turn/start` added no fields to the hook. None of the fields distinguished an intentional selection from identical text included as an example. The [submission hook contract](https://learn.chatgpt.com/docs/hooks#userpromptsubmit) allows blocking or adding context. It provides no documented way to remove a directive from the original message before the coordinator sees it.

These are engine tests. We did not interact with either composer, simulate clipboard events, read transcripts, contact Decisions or run workers. A client could still implement its own control before submission.

## Why the obvious shortcuts fall short

- **Parse the first line.** An exact match, even on a line of its own, still accepts copied text. The current [routing policy](reference.md#routing-policy) treats worker labels as untrusted. The hook passes the whole task to Decisions, which is instructed to ignore routing directives. The classifier can still make mistakes.
- **Save a preference for the next prompt.** Two chats can share a checkout. Whichever submits first could consume the other chat's choice. A cancelled draft could leave the preference armed.
- **Change the model.** The CLI's [`/model` command](https://learn.chatgpt.com/docs/developer-commands?surface=cli) changes the main session. The CLI build's generated `TurnStartParams` also describes `model` and `effort` as applying to subsequent turns. Neither identifies a delegated worker for one task.

The Team and Personal regression tests inject a fixed Sol Low result alongside conflicting names in the prompt, event and project notes. They check that the handoff uses the returned profile, classification failure blocks, pause keeps work in the main chat and a later follow-up gets only the last successful profile as its hint. They exercise router behavior independently of Luna's accuracy.

## Recommended design if we pursue this

Prototype a picker in a client that controls submission. Show **Auto** by default. Let the user select an installed model and effort beside the draft, confirm the selection on send, then reset to **Auto**. Keep the choice out of task text and project settings.

1. Bind the confirmed profile to the checkout, chat, turn and exact task through a trusted channel. Require a short expiry and atomic single use. Keep the binding in memory and discard it on cancellation. The [session benchmark](session-benchmark.md) can correlate known tasks with a controlled chat. The [verification guide](verification.md) only receives a result and cannot authenticate a selection.
2. Keep the normal installation, trust, pause and child checks. Exclude verification prompts. Reject changed tasks, concurrent claims, replays, unavailable profiles and mismatches before dispatch. If the client cannot confirm the hook accepted the choice, stop and explain how to resubmit. Avoid silently spending credits on automatic routing.
3. Identify the selection as manual in the per-turn handoff. Keep the installed Team block stable. Skip Decisions, API key lookup and automatic escalation for a fixed choice. ChatGPT usage still applies. Report blockers and require a new choice to change the profile. Check worker execution separately.
4. Keep manual picks out of Decisions metrics and follow-up hints. On the next ordinary prompt, classify afresh without carrying the pick forward. Test simultaneous chats, linked worktrees and cancellation in both installation modes before live trials.

**Open question** — Can a client reliably bind a user's selection to the exact hook invocation and stop submission if the hook is missing or untrusted? The tested hook alone cannot establish that link. Defer a shipping override until that path is demonstrated.

## Reproduce offline

Run either command on macOS with the corresponding engine installed.

```sh
bun --no-env-file tests/overrides.ts --offline        # ChatGPT desktop's bundled engine
bun --no-env-file tests/overrides.ts --offline --cli  # Codex on PATH
```

The [probe](../tests/overrides.ts) uses disposable homes and Git projects, an ephemeral read-only thread for each case and a loopback-only provider with fallback disabled. It trusts only its synthetic blocking hook in the temporary home. It checks the field set, prompt shape, session and turn IDs, blocked event and matching turn completion. It prints the version and fixed result labels. Recheck the protocol if a newer build changes those fields.
