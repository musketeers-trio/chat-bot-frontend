/**
 * What the panel shows while it waits for the host page's token. A loader that fails (`getToken`
 * rejects) or never answers (an old or blocked loader) must end in a visible error with a retry,
 * never in "Conectando…" forever. Pure, so it runs under `node --test`.
 */

export type Connection = "connecting" | "connected" | "error";
export type ConnectionEvent = "token" | "token-error" | "timeout" | "retry";

/** The panel waits about this long for a token before it shows the error. */
export const TOKEN_TIMEOUT_MS = 15_000;
/** `musk:ready` is repeated while no token has arrived (the loader may not have been listening yet). */
export const READY_RETRY_MS = [3_000, 7_000];

export function nextConnection(state: Connection, event: ConnectionEvent, hasToken: boolean): Connection {
  switch (event) {
    case "token":
      return "connected";
    case "retry":
      return "connecting";
    case "token-error":
    case "timeout":
      // With a token in hand a late failure is handled by the 401 flow, not by this screen.
      return hasToken ? state : "error";
  }
}
