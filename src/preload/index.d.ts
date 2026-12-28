// Makes this file a module, which `declare global` needs.
export {}

declare global {
  interface Window {
    api: {
      getVersion: () => Promise<string>
    }
  }
}
