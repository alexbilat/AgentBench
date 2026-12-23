# Dashboard review

Reviewed 2026-12-22 against HEAD `fe386e8`, including staged and unstaged changes and all
untracked renderer components, simulation data, and tests. This replaces the review of the
earlier yellow design. Implementation files were not modified.

Read `HANDOFF.md`, `README.md`, the dashboard specification in `../AgentBench/AGENTS.md`
(especially "Current step - Static dashboard outline"), and `../AgentBench/GLOSSARY.md`.
The handoff supersedes the old appearance, terminology, and prohibition on Run and Results
views. Those differences are not findings. The redesign brief referenced by the handoff was
not found in the checkout or supplied during this review; full compliance with that brief
could not be established. The current design was assessed against the handoff's stated scope.

## Standards and correctness

### S1. [P2] Preserve replay controls when paused at the beginning

**Location:** `src/renderer/src/components/BenchmarkPage.tsx:35`, and the conditional workspace
rendering in the same component.

**Reproduction, confirmed in the rebuilt Electron app:**

1. From Overview, select **Watch run**.
2. Pause after the clock advances.
3. Set **Replay position** to `0`.

**Actual:** The timeline, transport, and both activity panes disappear. The page displays
"Ready to run" and a Run simulation button. The Space playback handler is also removed.
The user cannot continue scrubbing forward from the beginning without restarting playback.

**Cause:** `started` is inferred from `time > 0 || playing`. A launched replay paused at zero
therefore becomes indistinguishable from a replay that has never started.

**Required change:** Track whether the replay has been opened/launched independently of its
clock and playing state, or otherwise retain its workspace at paused zero. Preserve the initial
ready state when appropriate. Add an interaction regression for launch -> pause -> seek zero ->
seek forward -> play, asserting that the timeline and both panes remain available and both runs
stay synchronized. Cover the same boundary after opening the run directly from Overview.

No other material documented-standard violations or architecture smells found. The engine
remains independent of Electron and React; there are no new engine calls or IPC methods.
Renderer-local simulation data, replay snapshots, screen components, shared controls, and CSS
tokens provide understandable boundaries for this demo. The new packages are development
dependencies, and the production renderer builds with its fonts as separate assets.

## Specification and functionality

### P1. [P2] Paused seeking to zero breaks the promised seekable timeline

**Location:** `src/renderer/src/components/BenchmarkPage.tsx:35`.

`HANDOFF.md` requires "both agents on one shared, seekable timeline above two resizable activity
panes." Seeking to zero while paused removes all three instead of displaying the initial
snapshot. Reproduction and required correction are described in S1. This is the same defect,
identified independently on both review axes.

No other material discrepancies found within the documented simulation scope. Unsupported
benchmarks explain why they cannot launch; the sumTo setup explains that edits do not affect
the fixed script. Results label invented metrics and scripted judgments, keep judgments apart
from check outcomes, and link findings to the correct patched lines. Missing engine integration
and persistence are disclosed limitations rather than requested changes.

## Visual quality

Inspected the rebuilt Windows app at its default 1280 x 820 window size: Overview, Setup, Run,
Results, comparison tables, patches, and a finding's highlighted evidence. Typography, spacing,
dark surfaces, borders, status colors, and action hierarchy are consistent. The shared timeline
and matching A/B labels connect the activity and results clearly. No additional visual finding
was confirmed at this size.

Minimum-size layout was not verified: attempted native window resizing through the desktop
tool did not change the window dimensions. This review does not establish smaller-window,
screen-reader, full keyboard-only, macOS/Linux, or packaged-installer quality.

## Verification

Windows, Node `v24.21.0`:

| Check | Result |
| --- | --- |
| `npm run build` | Passed both TypeScript checks and all Electron/Vite production bundles. |
| `npm test` | Passed: 34 tests in 6 files. Existing interaction tests do not cover paused seeking to zero. |
| `npm run lint` | Exit 0; 0 errors and 754 Prettier line-ending warnings. |
| `npx eslint . --no-cache --rule 'prettier/prettier: [warn, {endOfLine: auto}]' --max-warnings 0` | Passed without warnings. |
| `npx prettier --check src README.md HANDOFF.md package.json package-lock.json electron.vite.config.ts --end-of-line auto` | Passed. |
| `git diff --check HEAD` | Passed; Git separately emitted LF/CRLF checkout notices. |
| Simulation evidence | Applied both patches to the fixture source entirely in memory and executed the resulting functions. Before-lines match `examples/basic/repo/sum.js`; outputs for inputs 0, 1, 4 are A: 0, 1, 10 and B: 0, 1, 6, agreeing with Results. |
| Live Electron interactions | Opened and paused the replay, sought to zero and reproduced S1; opened Results, skipped to completion, followed a finding and confirmed its diff line highlights; opened Setup. |

The preview process logged Chromium cache access-denied warnings while another app instance
was already running; the reviewed window rendered and remained interactive. Renderer console
errors were not separately monitored. Build output and tool caches may have been refreshed;
the only authored file change from this review is `REVIEW.md`.

Standards/correctness: 1 finding, S1. Spec: 1 finding, P1. Both identify the same replay defect;
there is one unique required implementation change.

CHANGES_REQUIRED
