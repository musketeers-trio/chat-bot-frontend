/**
 * Browser side of a run: follows `/api/chat/runs/:id/events`, decides approvals and cancels.
 *
 * Closing or losing the connection never cancels the run (backend rule): a dropped stream is
 * resumed with `Last-Event-ID`, and only `cancelRun` stops a run.
 * Relative imports only, so it runs under `node --test`.
 */
import { parseSse, type RunEvent } from "./run-events.ts";

export class RunApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type Failure = { error?: { code?: string; message?: string } };

async function failure(res: Response, fallback: string): Promise<RunApiError> {
  const body = (await res.json().catch(() => null)) as Failure | null;
  return new RunApiError(body?.error?.code ?? `http_${res.status}`, body?.error?.message ?? fallback, res.status);
}

export type StreamOptions = {
  signal?: AbortSignal;
  /** Resume after this event id. */
  lastEventId?: number;
  /** How many times a dropped connection is resumed before giving up. */
  maxReconnects?: number;
  retryDelayMs?: number;
  /** Events URL. Defaults to this app's BFF; the embedded chat points it at the backend. */
  url?: string;
  /** Extra request headers, read on every (re)connection so a refreshed token is picked up. */
  headers?: () => Record<string, string>;
  /** Defaults to the global `fetch`; injectable for tests. */
  fetch?: typeof fetch;
};

/**
 * Yields the run's events in order, once each, until `done`. A connection that ends before `done`
 * is reopened from the last event seen. Ends quietly on `204` (the run is over and its events are
 * gone) so the caller can read the history instead.
 */
export async function* streamRun(runId: string, opts: StreamOptions = {}): AsyncGenerator<RunEvent> {
  const { signal, maxReconnects = 5, retryDelayMs = 1000 } = opts;
  let last = opts.lastEventId ?? 0;
  let failures = 0;
  for (;;) {
    let res: Response;
    try {
      res = await (opts.fetch ?? fetch)(opts.url ?? `/api/chat/runs/${encodeURIComponent(runId)}/events`, {
        headers: { Accept: "text/event-stream", ...(opts.headers?.() ?? {}), ...(last ? { "Last-Event-ID": String(last) } : {}) },
        cache: "no-store",
        ...(signal ? { signal } : {}),
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      if (++failures > maxReconnects) throw new RunApiError("stream_lost", "Se perdió la conexión con el asistente.");
      await sleep(retryDelayMs * failures, signal);
      continue;
    }
    if (res.status === 204) return;
    if (!res.ok || !res.body) {
      // 4xx is final (not found, signed out); 5xx may pass.
      if (res.status < 500 || ++failures > maxReconnects) throw await failure(res, "No pude seguir la respuesta.");
      await sleep(retryDelayMs * failures, signal);
      continue;
    }

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const parsed = parseSse(buffer);
        buffer = parsed.rest;
        for (const ev of parsed.events) {
          if (Number.isFinite(ev.id)) {
            if (ev.id <= last) continue; // already delivered before a reconnect
            last = ev.id;
          }
          failures = 0;
          yield ev;
          if (ev.event === "done") return;
        }
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      // network error mid-stream: fall through and resume
    }
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (++failures > maxReconnects) throw new RunApiError("stream_lost", "Se perdió la conexión con el asistente.");
    await sleep(retryDelayMs * failures, signal);
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

async function post(path: string, body: unknown, fallback: string): Promise<void> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw await failure(res, fallback);
}

/** Sends the person's decision, echoing the `input_hash` that came with the request. */
export function decideApproval(runId: string, input: { callId: string; decision: "approve" | "reject"; inputHash: string }): Promise<void> {
  return post(
    `/api/chat/runs/${encodeURIComponent(runId)}/approvals`,
    { call_id: input.callId, decision: input.decision, input_hash: input.inputHash },
    "No pude enviar tu decisión.",
  );
}

/** The only way to stop a run. Safe to repeat. */
export function cancelRun(runId: string): Promise<void> {
  return post(`/api/chat/runs/${encodeURIComponent(runId)}/cancel`, {}, "No pude detener la respuesta.");
}
