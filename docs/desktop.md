# Codex desktop compatibility

22 December 2026 · Codex Router 1.3.0 development checkout · Apple Silicon · ChatGPT desktop 26.1215.22330 (43690) · Bundled Codex 0.179.0-alpha.5.1

**The bundled engine ran both Team and Personal workers.** We exercised the app server inside the installed macOS app directly. The desktop window, hook approval controls, desktop model picker and live Decisions requests remain unverified. See the [manual desktop check](reference.md#checking-codex-in-the-desktop-app).

## Hook discovery

The app’s bundled engine differed from the standalone Codex CLI 0.179.0 on PATH. We launched the bundled engine with its default hook and subagent settings in fresh disposable homes. Each test created a Git checkout and queried `hooks/list` and `config/read`. No project hooks appeared before project trust. Once trusted, the project supplied Sol Low with agents enabled. The submission hook still required separate approval.

| Mode     | Existing project hooks            | Router hook source             | Result |
| -------- | --------------------------------- | ------------------------------ | ------ |
| Team     | None                              | `.codex/hooks.json`            | Pass   |
| Team     | JSON with a session-start command | Shared `.codex/hooks.json`     | Pass   |
| Personal | None                              | `.codex/hooks.json`            | Pass   |
| Personal | JSON with a session-start command | Inline in `.codex/config.toml` | Pass   |

Each case checked for one enabled submission command at the expected source, then trusted its exact hash in the temporary home. The engine reported that command as trusted. Enabling worker tracking added an asynchronous `PostModelRequest` command requiring its own approval. Removal cleared the router hooks. The existing session-start command remained unapproved and its file was restored byte for byte.

### Repeat the discovery check

On a Mac with ChatGPT installed in `/Applications`, run this from a [source checkout](reference.md#build-from-source).

```sh
bun --no-env-file tests/desktop.ts --offline
```

The [check](../tests/desktop.ts) needs no credentials. It starts no chat, invokes no workers and makes no Decisions requests. The temporary homes and projects are removed afterward. The JSON result labels worker execution and the desktop interface as unchecked.

## Controlled worker trials

We used two authorized ChatGPT subscription turns in separate read-only projects. Each used the generated JSON submission hook, a Sol Low coordinator and the same [synthetic tuning task](../tests/outcomes.ts) with five expected values. The test supplied a fixed Decisions response to the real routing handler through the [session test bridge](../tests/sessions.ts). The handler checked the submission and selected worker. Each turn allowed at most one stronger worker for unresolved complexity.

| Mode     | Verified child | Checks | Classification calls with fixed responses | Retries |
| -------- | -------------- | -----: | ----------------------------------------: | ------: |
| Team     | Sol Medium     |    5/5 |                                         1 |       0 |
| Personal | Astra High     |    5/5 |                                         1 |       0 |

The runner checked the selected role, child model and reasoning effort at startup, [completion in the same turn](evaluation.md#verifying-worker-completion) and model requests for both participants. The effort is the client setting. These trials exercised delegation through the bundled engine with an isolated hook bridge and a diagnostic observer. They did not exercise the installed shortcut, Keychain access from a desktop window, live classification, retries or worker execution with shared or inline hooks.
