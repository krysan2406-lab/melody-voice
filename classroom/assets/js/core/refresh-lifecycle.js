// Coalesce overlapping refresh requests, including one trailing refresh when an
// event arrives during an in-flight request. All callers await the same work.
export function createQueuedRefresh(task) {
  let running = null;
  let pending = false;
  return function refresh() {
    pending = true;
    if (!running) {
      running = Promise.resolve().then(async () => {
        do {
          pending = false;
          await task();
        } while (pending);
      }).finally(() => { running = null; });
    }
    return running;
  };
}

// Release page-owned channels on real navigation, but preserve them on BFCache.
export function bindRefreshLifecycle(client, channel, refresh) {
  const run = () => Promise.resolve().then(refresh).catch(error => {
    console.warn("Classroom refresh failed", { message: error?.message || "Unknown error" });
  });
  const visible = () => { if (document.visibilityState === "visible") run(); };
  const restored = event => { if (event.persisted) run(); };
  const cleanup = event => {
    if (event.persisted) return;
    window.removeEventListener("focus", run);
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("pageshow", restored);
    window.removeEventListener("pagehide", cleanup);
    if (channel) Promise.resolve(client.removeChannel(channel)).catch(() => {});
  };
  window.addEventListener("focus", run);
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("pageshow", restored);
  window.addEventListener("pagehide", cleanup);
  return run;
}
