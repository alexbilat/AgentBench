# How AgentBench works

AgentBench is meant to give several AI coding agents the same repository task and compare what they
do. This guide describes the code as it is on 2026-12-22, on the `demo/dashboard` branch.

## The most important thing to know

The repo contains two halves that **are not connected yet**:

1. **The engine** (`src/core`) loads a benchmark file, runs each agent and returns a structured
   result. It has two mock agents and a Docker command runner, and only the tests call it.
2. **The desktop app** (`src/main`, `src/preload`, `src/renderer`) is an Electron window with a React
   interface. It shows made-up benchmarks and replays one scripted run.

```mermaid
flowchart LR
  subgraph app[Desktop app]
    main[main<br/>opens the window] <-->|app version only| preload[preload<br/>window.api]
    preload <--> ui[renderer<br/>React UI]
    data[benchmarks.ts and simulation.ts<br/>made-up data] --> ui
  end
  subgraph engine[Engine]
    config[config.ts] --> runner[runner.ts] --> result[BenchmarkResult]
    agents[mock-agents.ts] --> runner
    docker[docker-agent.ts] --> runner
  end
  tests[Tests] --> engine
```

Pressing **Run simulation** in the app therefore never runs an agent.

## Where things are

| Path              | What it holds                                                       |
| ----------------- | ------------------------------------------------------------------- |
| `src/core/`       | The engine. Plain TypeScript, with no Electron or React             |
| `src/main/`       | Electron's main process: creates the window, answers UI requests    |
| `src/preload/`    | The bridge that gives the UI `window.api`                           |
| `src/renderer/`   | The React interface                                                 |
| `examples/basic/` | A sample benchmark, a tiny repo with a bug, and the engine's result |
| `out/`            | Build output (not committed)                                        |
| `build/`          | Icons and settings for the installers                               |

## The engine: `src/core`

A run goes through these steps:

1. `loadConfig(path)` in `config.ts` reads a JSON file such as `examples/basic/benchmark.json`. It
   checks the contents with Zod and throws a `ConfigError` listing every invalid field. There must be
   at least two competitors, with unique ids.
2. `runBenchmark(config, adapters)` in `runner.ts` copies the config, so later changes can't affect
   the run. It then finds the adapter each competitor names, and stops before running anything if one
   is missing.
3. It runs the competitors one at a time. If an adapter throws, that run is recorded as failed and
   the rest continue.
4. It returns a `BenchmarkResult` (`types.ts`): the config used, plus each run's status, patch, logs,
   error, metrics and timing. `examples/basic/expected-result.json` is a full example.

An **adapter** connects one kind of agent to the engine. It has an `id`, a `kind` (`mock` or `real`)
and a `run` function (`adapter.ts`). The two in `mock-agents.ts` return fixed answers:

- `mock-fixer` always succeeds with a correct patch.
- `mock-broken` always fails without a patch.

`docker`, in `docker-agent.ts`, runs the competitor's `options.command` in a new `options.image`
container, returns the output as logs and removes the container. It stops the command after
`timeoutSeconds`. It does not give the container the repository or produce a patch.

The runner does not yet check out the repository, apply patches, run tests or enforce
`timeoutSeconds` for other adapters. "Succeeded" is whatever the adapter reports.

## The desktop app

### Startup

1. `src/main/index.ts` waits for Electron, registers the `app:getVersion` handler and opens the
   window. It loads the UI from the dev server in development, or from a built file otherwise. It also
   opens external links in the normal browser.
2. `src/preload/index.ts` runs before the page and exposes `window.api.getVersion()`. This is the
   app's only custom call from the UI to the main process.
3. `src/renderer/src/main.tsx` renders `App.tsx`.

### Navigation

There is no router. `App.tsx` keeps the current screen in a `view` state value, whose possible shapes
are in `view.ts`. Changing it with `setView` swaps the screen.

- `components/pages.tsx` has Overview, Benchmarks, Agents, Repositories and Settings.
- `components/BenchmarkPage.tsx` shows one benchmark, with Setup, Run and Results tabs.

Nothing is saved. Edits in Setup survive switching tabs but are lost when you leave the benchmark.

### Data and the simulated run

- `benchmarks.ts` holds the sample benchmarks. Only the `sumTo` one (`SIMULATED_ID`) can be played;
  launching any other shows a message explaining why it can't.
- `simulation.ts` holds the script: timed events for agents A and B, their patches, check results,
  review findings and rubric verdicts. Timings, tokens and costs are invented.
- `useReplay.ts` is the clock. It handles play, pause, speed and seeking.

During a replay, the clock is the only thing that moves. `snapshotAt(run, time)` works out each
agent's status, tokens and checks for that moment, which is why seeking works in both directions:

```text
useReplay (time) -> BenchmarkPage -> Timeline                     both agents on one time axis
                                  -> RunPane A and B -> snapshotAt one agent's activity
```

`Results.tsx` uses the same script, read at its final moment.

### Other UI files

| File                                 | Job                                          |
| ------------------------------------ | -------------------------------------------- |
| `components/Setup.tsx`               | The benchmark form                           |
| `components/DiffView.tsx`            | Draws a patch, parsed by `parsePatch`        |
| `components/Split.tsx`               | Two panes with a draggable divider           |
| `components/ui.tsx`                  | Small shared pieces, such as status labels   |
| `components/ErrorBoundary.tsx`       | Keeps the sidebar usable if a screen crashes |
| `assets/base.css`, `assets/main.css` | Design tokens, then the styles that use them |

## Easy to mix up

- **The app and the engine define their data separately.** The UI's `BenchmarkDraft` is not the
  engine's `BenchmarkConfig`, and `SimulatedRun` is not `RunResult`.
- **`mock-broken` behaves differently in each half.** In the app's script it writes a wrong patch. In
  the engine it returns none.
- **Some Setup fields have no engine support:** container image, network, test command and rubric.

## Where to make a change

| To change...                 | Start in                                                               |
| ---------------------------- | ---------------------------------------------------------------------- |
| The benchmark file format    | `src/core/config.ts`                                                   |
| How agents are run           | `src/core/runner.ts`                                                   |
| Which agents the engine has  | A new adapter following `src/core/adapter.ts`                          |
| A page or its sidebar entry  | `components/pages.tsx`, `view.ts` and `App.tsx`                        |
| The simulated run            | `src/renderer/src/simulation.ts`                                       |
| What the UI can ask Electron | `src/main/index.ts`, then `index.ts` and `index.d.ts` in `src/preload` |

Connecting the halves would mean adding a main-process handler that calls the engine, exposing it
through preload, and having the UI show a `BenchmarkResult` in place of the script.

## Running it

Use the Node version in `.nvmrc`, then:

```bash
npm install
npm run dev    # open the app with hot reload
npm test       # run the engine and UI tests
```

To follow the code yourself, start with `src/core/example.test.ts`, which runs the whole engine in a
few lines, then `src/renderer/src/App.tsx`. See `README.md` for the other commands and `TESTING.md`
for tests, linting and builds.
