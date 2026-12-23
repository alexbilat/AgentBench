# Handoff: AgentBench interface redesign

Status: this replaces an earlier yellow start-line design. `REVIEW.md` reviews this design and
requested one change: keep the replay open when it is paused at zero. That is fixed, with regression
tests in `App.test.tsx`, but has not been re-reviewed.

## What it is

- **Shell**: collapsible sidebar (Overview, Benchmarks, Agents, Repositories, Settings), and a top
  bar that moves the window.
- **Benchmark**: Setup, Run and Results tabs (`BenchmarkPage.tsx`).
- **Run**: both agents on one shared, seekable timeline above two resizable activity panes. Everything
  shown is derived from the clock (`simulation.ts`, `useReplay.ts`).
- **Results**: comparison, checks, diffs, findings that mark their line in the diff, and a rubric.
- **Tokens**: `assets/base.css`. Geist, JetBrains Mono and Lucide are new dev dependencies.

## Limits

- The interface is not connected to the engine. Only the `sumTo` sample runs, as a labelled scripted
  simulation. Launching anything else explains why it can't.
- Container image, network, test command and rubric fields have no engine support yet.
- Settings and edits are not saved.
- The simulated mock-broken agent writes a wrong patch; the engine's mock-broken returns none.
- `../AgentBench/AGENTS.md` and `GLOSSARY.md` still specify the old look, forbid run and results
  views for now, and prefer "evaluation" to "benchmark". The redesign brief overrides them.
- Not tested: macOS, Linux, a screen reader, or packaged installers.
