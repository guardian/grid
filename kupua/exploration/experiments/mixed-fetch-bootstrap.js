(() => {
  if (globalThis.__mixedFetchBridge) return;
  const bridge = { original: globalThis.fetch, dispatch: undefined };
  bridge.relay = function(...args) {
    return (bridge.dispatch ?? bridge.original).apply(this, args);
  };
  globalThis.__mixedFetchBridge = bridge;
  globalThis.fetch = bridge.relay;
})();