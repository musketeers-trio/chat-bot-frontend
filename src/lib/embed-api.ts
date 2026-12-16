/**
 * Browser client of the embedded chat: the person's routes of the backend API, called straight
 * from the iframe with `Authorization: Bearer <eu_ token>` (chat-bot ADR 0011). Relative imports
 * only, so it runs under `node --test`.
 *
 * - A 401 means the token is expired or revoked: the call drops it, asks the parent for a new one
 *   (`requestToken`) and retries once. If none arrives, `EmbedAuthError`.
 * - A 404 on a conversation is `EmbedNotFoundError` (calm "start a new chat" state).
 * - Error bodies and tokens are never put into messages shown to the person.
 */
import { toHistory, type HistoryMessage } from "./history.ts";
import type { RunEvent } from "./run-events.ts";
import { RunApiError, streamRun } from "./run-stream.ts";
import type { TokenHolder } from "./embed-token.ts";

export class EmbedAuthError extends Error {}
export class EmbedNotFoundError extends Error {}
export class EmbedRequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type EmbedConversation = { id: string; title: string | null; created_at: string; updated_at: string };
export type EmbedRun = { id: string; status: string; conversation_id: string };
export type EmbedApproval = { call_id: string; skill: string; status: string };
export type EmbedHistory = { messages: HistoryMessage[]; lastRunId: string | null };

export type EmbedApiConfig = {
  /** Includes `/api/v1`. */
  base: string;
  holder: TokenHolder;
  /** Tells the parent the token is expired (`musk:token-expired`). */
  requestToken: () => void;
  fetch?: typeof fetch;
  /** How long to wait for the parent's new token after a 401. */
  refreshTimeoutMs?: number;
};

const GENERIC = "No pude completar la solicitud. Inténtalo de nuevo.";
/** Backend codes for an approval that was already answered or whose run is no longer waiting. */
const ALREADY_SETTLED = new Set(["APPROVAL_ALREADY_DECIDED", "INVALID_STATE_TRANSITION"]);

export function createEmbedApi(cfg: EmbedApiConfig) {
  const doFetch = cfg.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const base = cfg.base.replace(/\/$/, "");
  const authHeaders = (): Record<string, string> => {
    const t = cfg.holder.current;
    return t ? { Authorization: `Bearer ${t.token}` } : {};
  };

  /** Waits for a usable token: the one we hold, or the next one the parent sends. */
  async function ensureToken(signal?: AbortSignal): Promise<void> {
    if (cfg.holder.current) return;
    cfg.requestToken();
    if (!(await cfg.holder.next(cfg.refreshTimeoutMs ?? 20_000, signal))) throw new EmbedAuthError("token_unavailable");
  }

  async function refresh(signal?: AbortSignal): Promise<void> {
    cfg.holder.drop();
    await ensureToken(signal);
  }

  async function request(path: string, init: RequestInit = {}, retried = false): Promise<Response> {
    await ensureToken(init.signal ?? undefined);
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        ...init,
        headers: {
          Accept: "application/json",
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...authHeaders(),
        },
        cache: "no-store",
      });
    } catch (err) {
      if (init.signal?.aborted) throw err;
      throw new EmbedRequestError("No pude conectar con el asistente.", 0);
    }
    if (res.status === 401) {
      if (retried) throw new EmbedAuthError("unauthorized");
      await refresh(init.signal ?? undefined);
      return request(path, init, true);
    }
    return res;
  }

  async function data<T>(res: Response, what: "conversation" | "other" = "other"): Promise<T> {
    if (res.status === 404 && what === "conversation") throw new EmbedNotFoundError("not_found");
    if (!res.ok) throw new EmbedRequestError(res.status >= 500 ? "El asistente no está disponible ahora mismo." : GENERIC, res.status);
    const body = (await res.json().catch(() => null)) as { data?: T } | null;
    if (!body || body.data === undefined) throw new EmbedRequestError(GENERIC, res.status);
    return body.data;
  }

  const enc = encodeURIComponent;

  return {
    async createConversation(signal?: AbortSignal): Promise<{ id: string }> {
      return data(await request("/conversations", { method: "POST", ...(signal ? { signal } : {}) }));
    },
    /** The person's own conversations, most recently active first. */
    async listConversations(signal?: AbortSignal): Promise<EmbedConversation[]> {
      return data(await request("/conversations", signal ? { signal } : {}));
    },
    async getHistory(conversationId: string, signal?: AbortSignal): Promise<EmbedHistory> {
      const rows = await data<unknown[]>(await request(`/conversations/${enc(conversationId)}/messages`, signal ? { signal } : {}), "conversation");
      const last = [...rows].reverse().find((r) => typeof (r as { run_id?: unknown })?.run_id === "string") as { run_id: string } | undefined;
      return { messages: toHistory(rows), lastRunId: last?.run_id ?? null };
    },
    async sendMessage(conversationId: string, text: string, signal?: AbortSignal): Promise<{ run: EmbedRun }> {
      return data(
        await request(`/conversations/${enc(conversationId)}/messages`, { method: "POST", body: JSON.stringify({ text }), ...(signal ? { signal } : {}) }),
        "conversation",
      );
    },
    async getRun(runId: string, signal?: AbortSignal): Promise<EmbedRun> {
      return data(await request(`/runs/${enc(runId)}`, signal ? { signal } : {}), "conversation");
    },
    async cancelRun(runId: string): Promise<void> {
      await data(await request(`/runs/${enc(runId)}/cancel`, { method: "POST", body: "{}" }));
    },
    /** The pending approvals of the person's own run. */
    async getApprovals(runId: string, signal?: AbortSignal): Promise<EmbedApproval[]> {
      return data(await request(`/runs/${enc(runId)}/approvals`, signal ? { signal } : {}), "conversation");
    },
    /**
     * The person answers what the chat asked: the same call and input they were shown (`inputHash`),
     * so a changed request can never be approved by accident. The server's own text is never shown.
     */
    async decideApproval(runId: string, d: { callId: string; decision: "approve" | "reject"; inputHash: string }): Promise<void> {
      const res = await request(`/runs/${enc(runId)}/approvals`, { method: "POST", body: JSON.stringify({ call_id: d.callId, decision: d.decision, input_hash: d.inputHash }) });
      if (res.ok) return;
      const code = ((await res.json().catch(() => null)) as { error?: { code?: unknown } } | null)?.error?.code;
      if (typeof code === "string" && ALREADY_SETTLED.has(code)) throw new EmbedRequestError("Esta solicitud ya no está pendiente.", res.status);
      throw new EmbedRequestError(res.status >= 500 ? "El asistente no está disponible ahora mismo." : "No pude enviar tu decisión. Inténtalo de nuevo.", res.status);
    },

    /**
     * Follows a run's events with `fetch` (EventSource cannot send `Authorization`). A dropped
     * connection resumes from the last event; an expired token is renewed through the parent and
     * the stream resumes too. Nothing here cancels the run.
     */
    async *followRun(runId: string, opts: { signal?: AbortSignal; lastEventId?: number; retryDelayMs?: number } = {}): AsyncGenerator<RunEvent> {
      let last = opts.lastEventId ?? 0;
      let renewed = 0;
      for (;;) {
        await ensureToken(opts.signal);
        try {
          for await (const ev of streamRun(runId, {
            url: `${base}/runs/${enc(runId)}/events`,
            headers: authHeaders,
            fetch: doFetch,
            lastEventId: last,
            ...(opts.signal ? { signal: opts.signal } : {}),
            ...(opts.retryDelayMs !== undefined ? { retryDelayMs: opts.retryDelayMs } : {}),
          })) {
            if (Number.isFinite(ev.id)) last = Math.max(last, ev.id);
            renewed = 0;
            yield ev;
          }
          return;
        } catch (err) {
          if (err instanceof RunApiError && err.status === 401) {
            if (++renewed > 2) throw new EmbedAuthError("unauthorized");
            await refresh(opts.signal);
            continue;
          }
          if (err instanceof RunApiError && err.status === 404) throw new EmbedNotFoundError("not_found");
          throw err;
        }
      }
    },
  };
}

export type EmbedApi = ReturnType<typeof createEmbedApi>;
