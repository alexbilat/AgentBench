# AgentBench

A local-first desktop app for running several AI coding agents on the same repository task and comparing their results. Built with Electron, React and TypeScript.

## Getting started

```bash
npm install
npm run dev
```

## Scripts

| Command             | What it does                                                |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev`       | Start the app with hot reload                               |
| `npm run lint`      | Lint with ESLint                                            |
| `npm run typecheck` | Type-check main, preload, core engine and UI                |
| `npm test`          | Run the engine and UI tests (Vitest)                        |
| `npm run format`    | Format with Prettier                                        |
| `npm run build:win` | Build a Windows installer (also `build:mac`, `build:linux`) |

## Project structure

```
src/
  core/       Benchmark engine (no Electron/React): config, adapters, mock agents, runner
  main/       Electron main process (windows, IPC handlers)
  preload/    Safe bridge exposing `window.api` to the UI
  renderer/   React UI
    src/components/     Screens and shared UI components
    src/assets/base.css Design tokens
    src/benchmarks.ts   Sample benchmarks
    src/simulation.ts   Script behind the simulated run and results
resources/    App icon
build/        Packaging assets for electron-builder
examples/     Sample benchmark config, fixture repo and the expected structured result
```

## Benchmark engine (Phase 1)

`src/core` loads a JSON benchmark config (`loadConfig`), validates it with Zod, and runs each
competitor through its `AgentAdapter` (`runBenchmark`). See `examples/basic/benchmark.json` for
the format and `examples/basic/expected-result.json` for the output.

Two **mock** agents exist so far (`mock-fixer` succeeds, `mock-broken` fails). Every run is
labelled with `source: "mock" | "real"`, and results carry `containsMockResults`, so mock output
is never mistaken for real benchmark evidence. Real providers and test evaluation of patches are
not implemented yet.

`dockerAgent` runs a command in a new container per competitor, returns its output as `logs` and
removes the container. Docker must be running. Pass it to `runBenchmark` and configure it with:

```json
{
  "id": "a",
  "adapter": "docker",
  "model": "none",
  "options": { "image": "alpine", "command": ["echo", "hello"] }
}
```

## Desktop interface

The app has pages for benchmarks, agents, repositories and settings. Each benchmark has Setup, Run
and Results tabs. The interface is **not connected to the engine**: the benchmarks are made-up
samples and edits are not saved.

Only the `sumTo` sample can be run, as a scripted simulation that is labelled as one. Its timings,
tokens, cost and review findings are invented. Its patches and check results match what
`examples/basic/repo` produces with each change applied.

## License

MIT
