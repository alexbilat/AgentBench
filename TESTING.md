# Testing and checks

How AgentBench is tested, linted, formatted, type-checked and built, and what is missing. Written
2026-12-22 on the `demo/dashboard` branch, including its uncommitted changes. Line numbers and counts
are from that day.

All checks pass. The main gaps are that CI never builds the app, formatting problems can't fail a
check, and nothing automatically tests the Electron layer.

## Commands

Run these from the repo root, on Node 24 (`.nvmrc`), after `npm ci`.

| Check                               | Command                                  | In CI? |
| ----------------------------------- | ---------------------------------------- | ------ |
| All tests, once                     | `npm test`                               | Yes    |
| Tests, re-run on save               | `npx vitest`                             | No     |
| One file                            | `npx vitest run src/core/runner.test.ts` | No     |
| One test by name                    | `npx vitest run -t "unknown adapters"`   | No     |
| Lint                                | `npm run lint`                           | Yes    |
| Type-check everything               | `npm run typecheck`                      | Yes    |
| Type-check main, preload and engine | `npm run typecheck:node`                 | Yes    |
| Type-check the UI                   | `npm run typecheck:web`                  | Yes    |
| Check formatting (no npm script)    | `npx prettier --check .`                 | No     |
| Fix formatting (**rewrites files**) | `npm run format`                         | No     |
| Type-check and build into `out/`    | `npm run build`                          | No     |
| Windows installer                   | `npm run build:win`                      | No     |

## How each piece works

- **Tests:** Vitest 5 with no config file, so it uses its defaults and finds any `*.test.ts` or
  `*.test.tsx`. Tests run in Node unless a file asks for a simulated browser, as `App.test.tsx` does
  on line 1.
- **Lint:** ESLint 9 (`eslint.config.mjs`) with TypeScript, React and React Hooks rules. It also runs
  Prettier, but only as a warning.
- **Formatting:** Prettier with single quotes, no semicolons and 100 columns (`.prettierrc.yaml`).
- **Types:** there are two TypeScript projects because the code runs in two places.
  `tsconfig.node.json` covers the engine, main process and preload. `tsconfig.web.json` covers the UI
  and has browser types.
- **Build:** electron-vite bundles main, preload and the UI, then electron-builder makes installers.
- **CI:** `.github/workflows/ci.yml` runs lint, type-check and tests on Ubuntu, for pull requests and
  pushes to `main`.

## Where the tests live

Tests sit beside the code they cover: 36 tests in 6 files.

| File                                  | Tests | Covers                                         |
| ------------------------------------- | ----- | ---------------------------------------------- |
| `src/core/config.test.ts`             | 12    | Config validation and loading                  |
| `src/core/runner.test.ts`             | 7     | Running competitors, failures, isolation       |
| `src/core/mock-agents.test.ts`        | 4     | Mock agents, including applying the real patch |
| `src/core/example.test.ts`            | 1     | Whole engine against a saved result            |
| `src/renderer/src/App.test.tsx`       | 9     | Clicking through the UI                        |
| `src/renderer/src/simulation.test.ts` | 3     | Replay script and diff parser                  |

The two `src/renderer` files were uncommitted when this was written, so CI had never run them.

## Three tests, line by line

### 1. A plain unit test: `src/core/config.test.ts:39`

```ts
it('reports a missing field by path', () => {
  const c = validConfig()
  delete c.task.repository.commit
  expect(problemsOf(c)).toEqual([expect.stringMatching(/^task\.repository\.commit: /)])
})
```

- **Line 39** names the behaviour: errors should say _where_ the problem is.
- **Line 40** builds a fresh valid config (helper on line 10), so tests can't affect each other.
- **Line 41** breaks exactly one thing, so any error must come from that.
- **Line 42** calls `problemsOf` (line 24), which runs `parseConfig`, checks that it threw a
  `ConfigError`, and returns its list of problems. If nothing is thrown, the helper fails the test.
  `toEqual([...])` requires exactly one problem. The regex checks the path but not the wording, so
  rewording the message won't break the test.

### 2. A test with a fake agent: `src/core/runner.test.ts:63`

```ts
it('rejects unknown adapters before running anything', async () => {
  let calls = 0
  const counting: AgentAdapter = {
    ...mockAgents[0],
    run: async (i) => (calls++, mockAgents[0].run(i))
  }
  await expect(runBenchmark(config(['mock-fixer', 'nope']), [counting])).rejects.toThrow(
    'Unknown adapter "nope" (competitor "c1"). Registered adapters: mock-fixer'
  )
  expect(calls).toBe(0)
})
```

- **Line 63** is `async` because `runBenchmark` returns a promise. "Before" is the key word.
- **Line 64** counts how often the agent runs.
- **Lines 65–68** copy the real `mock-fixer` but replace `run` with a version that adds to the
  counter, then calls the original.
- **Line 69** sets up one valid competitor _followed by_ an unknown one. `.rejects` expects the
  promise to fail, and without `await` the test could finish before checking.
- **Line 70** checks that the message names the bad adapter, its competitor and the valid options.
- **Line 72** is the real point: the valid agent never ran. Without it, the test would still pass if
  the runner did half the work before failing.

### 3. A UI test: `src/renderer/src/App.test.tsx:101`

Before each test, `beforeEach` (lines 13–18) does the setup:

- **Line 14** tells React it's in a test.
- **Line 15** fakes `window.api`, which Electron's preload normally provides.
- **Lines 16–17** add an empty `div` and render the whole app into it. `act` waits for React to finish
  updating.

```tsx
test('refuses to launch a benchmark that has no simulation', () => {
  click(sample.name)
  submit()
  expect(document.querySelector('[role="alert"]')!.textContent).toContain('can’t launch yet')
  expect(document.querySelector('.run-pane')).toBeNull()
})
```

- **Line 102** finds a button by its visible text or label and clicks it (helper on line 36).
  `sample` is the three-competitor draft, which has no simulation.
- **Line 103** sends a submit event straight to the form. This **skips the browser's required-field
  checks**, so those are untested.
- **Line 104** checks for an explanation, using `role="alert"`, which screen readers also announce.
- **Line 105** checks that no run started.

Afterwards, `afterEach` (lines 20–24) removes the app and the fakes.

## What's missing

### Fix first

1. **CI doesn't build.** A broken bundle or Electron config can reach `main`. Adding `npm run build`
   would cover it.
2. **Formatting is never enforced.** Prettier problems are only warnings, so lint still passes.
3. **Line endings bury real warnings.** With `core.autocrlf` on, Git checks files out with Windows
   endings, but Prettier expects Unix ones. That caused all 754 lint warnings on the Windows checkout.
   Extending `.gitattributes` beyond `examples/` and refreshing the checkout would fix it.
4. **`main` isn't protected.** CI can fail and code can still be merged or pushed. This is a GitHub
   setting.

### Test gaps

5. **Nothing automated covers Electron:** the main process, preload and real window. Playwright is the
   usual tool.
6. **CI only runs on Linux**, though development is on Windows and there are build scripts for all
   three systems.
7. **One test promises more than it checks.** `src/core/config.test.ts:97` says it "names the file"
   when the JSON is invalid, but never checks for the filename.
8. **Time limits do nothing yet.** `timeoutSeconds` is validated, but the runner never enforces it, so
   there is nothing to test.
9. **There's no coverage report**, so untested code is hard to spot.

### Smaller items

10. **Looser type rules than you'd expect:** the shared base config turns off `noImplicitAny`, so
    untyped parameters are allowed. Lint also doesn't catch forgotten `await`s, which matters in an
    async engine.
11. **`build:mac` and `build:linux` skip type-checking**, unlike `build:win`.
12. **No pre-commit hook or automatic dependency updates.** `npm audit` reported 10 issues (5 high),
    all in development tools and none in runtime packages.
13. **Leftover temp folders:** three tests create them and never clean up.

Installers were not built or tested for this document.
