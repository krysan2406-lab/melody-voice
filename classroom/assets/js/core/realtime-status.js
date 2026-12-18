const DISCONNECTED_STATUSES = new Set(["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]);

export function createRealtimeStatusHandler({ onConnected, onDisconnected, onOther } = {}) {
  return (status, error) => {
    const event = { status, error: error || null };

    if (status === "SUBSCRIBED") {
      onConnected?.(event);
      return "connected";
    }

    if (DISCONNECTED_STATUSES.has(status)) {
      onDisconnected?.(event);
      return "disconnected";
    }

    onOther?.(event);
    return "other";
  };
}
