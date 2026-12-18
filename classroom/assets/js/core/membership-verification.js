const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

// Retry transient transport failures immediately, then with short backoff.
// A successful query returning null is a real "membership not found" result.
export async function readMembershipWithRetry(read, {
  delays = [0, 400, 1200],
  wait: waitFor = wait
} = {}) {
  if (typeof read !== "function") throw new TypeError("read must be a function");

  let lastError;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      const result = await read();
      if (result?.error) throw result.error;
      return result?.data ?? null;
    } catch (error) {
      lastError = error;
      if (attempt === delays.length) break;
      await waitFor(Math.max(0, Number(delays[attempt]) || 0));
    }
  }

  throw lastError || new Error("Membership verification failed.");
}
