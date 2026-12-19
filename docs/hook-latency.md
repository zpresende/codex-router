# Hook latency investigation, 19 December 2026

The [last live evaluation](live-evaluation-refined.md) measured 9,874 ms for the first pilot process and 645 ms inside the Decisions call. That leaves 9,229 ms outside the API. The old measurements cannot distinguish a credential prompt from process launch, Git, storage or other local delays.

## Repeated local launches

The hook previously asked Git for the checkout root and then asked separately for the metadata directory when opening each SQLite database. It now resolves both paths in one call per submission. This preserves Git's choice of metadata directory for linked worktrees and avoids caching paths across projects.

I compared compiled versions before and after the change on macOS arm64 with Bun 1.4.3. A temporary entry point called the actual hook with a synthetic environment credential and an in-memory fetch replacement that returned Sol Low. No network or Keychain lookup was involved. Each process submitted a synthetic turn in the same disposable Git project and checked the selected profile.

Each configuration used one warm-up per build and 20 measured process launches per build, alternating which build went first. The timer covered process creation through exit. These are nearest-rank percentiles from the final comparison in milliseconds.

| Enabled features       | Previous median | Revised median | Previous p95 | Revised p95 |
| ---------------------- | --------------: | -------------: | -----------: | ----------: |
| Neither                |            61.4 |           58.6 |         76.4 |        67.0 |
| History                |            96.0 |           64.9 |        107.8 |        79.9 |
| History and follow-ups |           137.7 |           79.5 |        151.9 |        87.8 |

With both databases active, median elapsed time fell by 58.2 ms (42%). An earlier paired comparison during development also showed a reduction, from 112.0 to 68.8 ms. The small difference with both features disabled is within the observed variation between runs.

## First launch

The first launch of the newly compiled fixture took 836 ms with both features off. The previously launched comparison binary took 164 ms on its first turn in that run. Their different launch histories make this an uncontrolled observation. The synthetic runs did not reproduce the multi-second delay.

During the next authorized live pilot, check the first row's `credentialMs` for time spent selecting and reading the key, `projectMs` for Git and settings, `hintReadMs` for opening and reading prior state, and `outsideBodyMs` for process and I/O overhead. The remaining time inside `bodyMs` after subtracting these internal stages and `apiMs` includes request construction, worker checks and SQLite writes. Compare the first row with later turns before attributing a delay to Keychain or the OS.
