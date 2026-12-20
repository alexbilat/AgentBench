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
| `npm test`          | Run the core engine tests (Vitest)                          |
| `npm run format`    | Format with Prettier                                        |
| `npm run build:win` | Build a Windows installer (also `build:mac`, `build:linux`) |

## Project structure

```
src/
  core/       Benchmark engine (no Electron/React): config, adapters, mock agents, runner
  main/       Electron main process (windows, IPC handlers)
  preload/    Safe bridge exposing `window.api` to the UI
  renderer/   React UI
    src/components/   Reusable components
resources/    App icon
build/        Packaging assets for electron-builder
examples/     Sample benchmark config, fixture repo and the expected structured result
```

## Benchmark engine (Phase 1)

`src/core` loads a JSON benchmark config (`loadConfig`), validates it with Zod, and runs each
competitor through its `AgentAdapter` (`runBenchmark`). See `examples/basic/benchmark.json` for
the format and `examples/basic/expected-result.json` for the output.

Only two **mock** agents exist so far (`mock-fixer` succeeds, `mock-broken` fails). Every run is
labelled with `source: "mock" | "real"`, and results carry `containsMockResults`, so mock output
is never mistaken for real benchmark evidence. Docker isolation, real providers and test
evaluation of patches are not implemented yet.

## License

MIT
