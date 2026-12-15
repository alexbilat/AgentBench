# AgentBench

A desktop dashboard built with Electron, React and TypeScript.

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
| `npm run typecheck` | Type-check main, preload and UI                             |
| `npm run format`    | Format with Prettier                                        |
| `npm run build:win` | Build a Windows installer (also `build:mac`, `build:linux`) |

## Project structure

```
src/
  main/       Electron main process (windows, IPC handlers)
  preload/    Safe bridge exposing `window.api` to the UI
  renderer/   React UI
    src/components/   Reusable components
resources/    App icon
build/        Packaging assets for electron-builder
```

## License

MIT
