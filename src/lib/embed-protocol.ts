/**
 * postMessage protocol between the host page (public/embed.js) and the /embed iframe.
 *
 * Pure module (no React, no `window`, relative imports only) so it runs under `node --test`.
 * public/embed.js is plain JavaScript and cannot import this file: it repeats the message type
 * strings, and a test (embed-protocol.test.ts) fails if the two ever drift apart.
 *
 *   chat iframe -> parent: musk:ready | musk:token-expired | musk:resize {height} | musk:close
 *   parent -> chat iframe:  musk:token {token, expires_at} | musk:token-error (getToken failed)
 *   launcher iframe -> parent: musk:launcher-ready | musk:toggle | musk:close
 *   parent -> launcher iframe: musk:state {open} | musk:pointer {x, y}   (x, y in -1..1, where the pointer is)
 */

/**
 * Protocol version, sent as `v` in `musk:ready` and in every loader message. A message WITHOUT `v` is
 * an older loader and is still understood; unknown fields and unknown message types are ignored, so
 * the iframe and a host's cached embed.js can be different versions.
 */
export const PROTOCOL_VERSION = 1;

export const MSG = {
  ready: "musk:ready",
  tokenExpired: "musk:token-expired",
  resize: "musk:resize",
  close: "musk:close",
  token: "musk:token",
  tokenError: "musk:token-error",
  launcherReady: "musk:launcher-ready",
  toggle: "musk:toggle",
  state: "musk:state",
  pointer: "musk:pointer",
} as const;

export type IframeMessage =
  | { type: typeof MSG.ready; v: number }
  | { type: typeof MSG.tokenExpired }
  | { type: typeof MSG.resize; height: number }
  | { type: typeof MSG.close }
  | { type: typeof MSG.launcherReady }
  | { type: typeof MSG.toggle };

export type LauncherMessage = { type: typeof MSG.state; open: boolean } | { type: typeof MSG.pointer; x: number; y: number };

export type TokenMessage = { type: typeof MSG.token; token: string; expires_at: string };
export type TokenErrorMessage = { type: typeof MSG.tokenError };

/** Opaque person tokens are `eu_` plus random characters (chat-bot ADR 0011). */
const TOKEN_SHAPE = /^eu_[A-Za-z0-9_-]{8,512}$/;

/** How long before `expires_at` the iframe asks for a new token. */
export const REFRESH_AHEAD_MS = 60_000;
export const MIN_HEIGHT = 120;
export const MAX_HEIGHT = 4000;

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Parses what the parent sent. Anything that is not a well-formed `musk:token` is `null`. */
export function parseTokenMessage(data: unknown): TokenMessage | null {
  if (!isRecord(data) || data.type !== MSG.token) return null;
  const { token, expires_at } = data;
  if (typeof token !== "string" || !TOKEN_SHAPE.test(token)) return null;
  if (typeof expires_at !== "string" || !Number.isFinite(Date.parse(expires_at))) return null;
  return { type: MSG.token, token, expires_at };
}

/** Parses what the iframe sent (used by tests and by anything that listens to the iframe). */
export function parseIframeMessage(data: unknown): IframeMessage | null {
  if (!isRecord(data)) return null;
  switch (data.type) {
    case MSG.ready:
      return { type: MSG.ready, v: typeof data.v === "number" ? data.v : 0 };
    case MSG.tokenExpired:
    case MSG.close:
    case MSG.launcherReady:
    case MSG.toggle:
      return { type: data.type };
    case MSG.resize: {
      const h = data.height;
      if (typeof h !== "number" || !Number.isFinite(h)) return null;
      return { type: MSG.resize, height: Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(h))) };
    }
    default:
      return null;
  }
}

/** Parses what the parent tells the launcher iframe. Pointer coordinates are clamped to -1..1. */
export function parseLauncherMessage(data: unknown): LauncherMessage | null {
  if (!isRecord(data)) return null;
  if (data.type === MSG.state) return typeof data.open === "boolean" ? { type: MSG.state, open: data.open } : null;
  if (data.type === MSG.pointer) {
    const { x, y } = data;
    if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const c = (n: number) => Math.min(1, Math.max(-1, n));
    return { type: MSG.pointer, x: c(x), y: c(y) };
  }
  return null;
}

/** Same gate as `acceptParentMessage` (allowed origin AND the framing window), for the launcher. */
export function acceptLauncherMessage(
  event: { origin: string; source: unknown; data: unknown },
  parent: unknown,
  allowedOrigins: readonly string[],
): LauncherMessage | null {
  if (parent === null || parent === undefined || event.source !== parent) return null;
  if (!allowedOrigins.includes(event.origin)) return null;
  return parseLauncherMessage(event.data);
}

/**
 * The only gate for a token message: it must come from one of the company's allowed origins AND
 * from the window that frames us. `origin` of a window that is not the parent never passes, even
 * if its origin is on the list (a sibling frame or a popup).
 */
export function acceptParentMessage(
  event: { origin: string; source: unknown; data: unknown },
  parent: unknown,
  allowedOrigins: readonly string[],
): TokenMessage | TokenErrorMessage | null {
  if (parent === null || parent === undefined || event.source !== parent) return null;
  if (!allowedOrigins.includes(event.origin)) return null;
  if (isRecord(event.data) && event.data.type === MSG.tokenError) return { type: MSG.tokenError };
  return parseTokenMessage(event.data);
}

/** Milliseconds until the iframe should ask for a new token. Never negative. */
export function refreshDelayMs(expiresAt: string, now: number, ahead = REFRESH_AHEAD_MS): number {
  const at = Date.parse(expiresAt);
  if (!Number.isFinite(at)) return 0;
  return Math.max(0, at - ahead - now);
}

export const isExpired = (expiresAt: string, now: number): boolean => !(Date.parse(expiresAt) > now);
