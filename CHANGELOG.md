# Changelog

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
