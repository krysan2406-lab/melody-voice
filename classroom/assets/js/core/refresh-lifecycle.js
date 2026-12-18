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
export function bindRefreshLifecycle(client, channel, refresh, {
  onOnline,
  onOffline
} = {}) {
  const notify = handler => {
    try { handler?.(); }
    catch (error) {
      console.warn("Classroom network state handler failed", { message: error?.message || "Unknown error" });
    }
  };
  const run = () => Promise.resolve().then(refresh).catch(error => {
    console.warn("Classroom refresh failed", { message: error?.message || "Unknown error" });
  });
  const visible = () => { if (document.visibilityState === "visible") run(); };
  const restored = event => { if (event.persisted) run(); };
  const online = () => {
    notify(onOnline);
    run();
  };
  const offline = () => notify(onOffline);
  const cleanup = event => {
    if (event.persisted) return;
    window.removeEventListener("focus", run);
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("pageshow", restored);
    window.removeEventListener("pagehide", cleanup);
    window.removeEventListener("online", online);
    window.removeEventListener("offline", offline);
    const channels = Array.isArray(channel) ? channel : [channel];
    channels.filter(Boolean).forEach(activeChannel => {
      Promise.resolve(client.removeChannel(activeChannel)).catch(() => {});
    });
  };
  window.addEventListener("focus", run);
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("pageshow", restored);
  window.addEventListener("pagehide", cleanup);
  window.addEventListener("online", online);
  window.addEventListener("offline", offline);
  if (typeof navigator !== "undefined" && navigator.onLine === false) offline();
  return run;
}
