import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createEmbedApi, EmbedAuthError, EmbedNotFoundError, EmbedRequestError } from "../embed-api.ts";
import { TokenHolder } from "../embed-token.ts";

const T1 = "eu_token1token1token1token1";
const T2 = "eu_token2token2token2token2";
const EXP = "2026-01-01T12:15:00Z";

const json = (data: unknown, status = 200) => Response.json(status < 300 ? { data, meta: {} } : { error: { code: "X", message: "secret body" }, meta: {} }, { status });
const sse = (...parts: string[]) =>
  new Response(new ReadableStream({ start: (c) => (parts.forEach((p) => c.enqueue(new TextEncoder().encode(p))), c.close()) }), { status: 200, headers: { "Content-Type": "text/event-stream" } });
const ev = (id: number, event: string, data: object = {}) => `id: ${id}\nevent: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`;

function setup(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const holder = new TokenHolder();
  holder.set(T1, EXP);
  const calls: { url: string; auth: string | undefined; lastEventId: string | undefined }[] = [];
  let asked = 0;
  const api = createEmbedApi({
    base: "http://api.test/api/v1/",
    holder,
    refreshTimeoutMs: 200,
    requestToken: () => {
      asked++;
      queueMicrotask(() => holder.set(T2, EXP)); // the host answers with a new token
    },
    fetch: (async (url: string, init: RequestInit) => {
      const h = init.headers as Record<string, string>;
      calls.push({ url, auth: h.Authorization, lastEventId: h["Last-Event-ID"] });
      return handler(url, init);
    }) as unknown as typeof fetch,
  });
  return { api, holder, calls, asked: () => asked };
}

describe("embed api", () => {
  it("sends the person's token as a Bearer header, never in the URL", async () => {
    const { api, calls } = setup(() => json([]));
    await api.listConversations();
    assert.equal(calls[0].url, "http://api.test/api/v1/conversations");
    assert.equal(calls[0].auth, `Bearer ${T1}`);
    assert.doesNotMatch(calls[0].url, /eu_/);
  });

  it("on a 401 asks the parent for a new token and retries once with it", async () => {
    let n = 0;
    const { api, calls, asked } = setup(() => (n++ === 0 ? json(null, 401) : json([{ id: "c1" }])));
    assert.deepEqual(await api.listConversations(), [{ id: "c1" }]);
    assert.equal(asked(), 1);
    assert.deepEqual(calls.map((c) => c.auth), [`Bearer ${T1}`, `Bearer ${T2}`]);
  });

  it("gives up with EmbedAuthError when the new token is refused too", async () => {
    const { api } = setup(() => json(null, 401));
    await assert.rejects(api.listConversations(), EmbedAuthError);
  });

  it("gives up with EmbedAuthError when the parent never answers", async () => {
    const holder = new TokenHolder();
    const api = createEmbedApi({ base: "http://api.test/api/v1", holder, refreshTimeoutMs: 20, requestToken: () => undefined, fetch: (async () => json([])) as unknown as typeof fetch });
    await assert.rejects(api.listConversations(), EmbedAuthError);
  });

  it("maps a 404 conversation to EmbedNotFoundError and never leaks the error body", async () => {
    const { api } = setup(() => json(null, 404));
    await assert.rejects(api.getHistory("c1"), EmbedNotFoundError);
    const failing = setup(() => json(null, 500));
    await assert.rejects(failing.api.createConversation(), (e: Error) => !/secret body/.test(e.message) && !e.message.includes(T1));
  });

  it("reads history through toHistory and reports the last run id", async () => {
    const { api } = setup(() =>
      json([
        { id: "m1", role: "user", parts: [{ type: "text", text: "Hola" }], run_id: "r1", created_at: "2026-01-01T00:00:00Z" },
        { id: "m2", role: "assistant", parts: [{ type: "text", text: "¿Qué tal?" }], run_id: "r1", created_at: "2026-01-01T00:00:01Z" },
      ]),
    );
    const h = await api.getHistory("c1");
    assert.deepEqual(h.messages.map((m) => [m.role, m.content]), [["user", "Hola"], ["assistant", "¿Qué tal?"]]);
    assert.equal(h.lastRunId, "r1");
  });

  it("follows a run, resumes with Last-Event-ID after a drop, and ends on done", async () => {
    let n = 0;
    const { api, calls } = setup(() => (n++ === 0 ? sse(ev(1, "message.delta", { step_index: 0, text: "Ho" })) : sse(ev(1, "message.delta", { step_index: 0, text: "Ho" }), ev(2, "message.delta", { step_index: 0, text: "la" }), ev(3, "done", { status: "completed" }))));
    const seen: number[] = [];
    for await (const e of api.followRun("r1", { retryDelayMs: 1 })) seen.push(e.id);
    assert.deepEqual(seen, [1, 2, 3]);
    assert.equal(calls[0].url, "http://api.test/api/v1/runs/r1/events");
    assert.equal(calls[1].lastEventId, "1");
  });

  it("renews an expired token mid-stream and resumes where it stopped", async () => {
    let n = 0;
    const { api, calls, asked } = setup(() => {
      n++;
      if (n === 1) return sse(ev(1, "message.delta", { step_index: 0, text: "Ho" }));
      if (n === 2) return json(null, 401);
      return sse(ev(2, "message.delta", { step_index: 0, text: "la" }), ev(3, "done", { status: "completed" }));
    });
    const seen: number[] = [];
    for await (const e of api.followRun("r1", { retryDelayMs: 1 })) seen.push(e.id);
    assert.deepEqual(seen, [1, 2, 3]);
    assert.equal(asked(), 1);
    assert.equal(calls[2].auth, `Bearer ${T2}`);
    assert.equal(calls[2].lastEventId, "1");
  });

  it("never calls cancel when a stream is abandoned", async () => {
    const { api, calls } = setup(() => sse(ev(1, "message.delta", { step_index: 0, text: "x" })));
    const ctrl = new AbortController();
    const it = api.followRun("r1", { signal: ctrl.signal, retryDelayMs: 1 });
    await it.next();
    ctrl.abort();
    await it.next().catch(() => undefined);
    assert.ok(calls.every((c) => !c.url.endsWith("/cancel")));
  });
});

describe("TokenHolder", () => {
  it("keeps the token in memory and wakes waiters with the next one", async () => {
    const h = new TokenHolder();
    const waiting = h.next(1000);
    h.set(T1, EXP);
    assert.equal((await waiting)?.token, T1);
    assert.equal(await new TokenHolder().next(10), null);
  });
});

describe("deciding an approval (the person answers in the chat)", () => {
  const decision = { callId: "c1", decision: "approve" as const, inputHash: "h-123" };

  it("posts the decision echoing what was shown, with the person's token", async () => {
    let seen: { url: string; method?: string; body?: unknown } | undefined;
    const { api, calls } = setup((url, init) => {
      seen = { url, method: init.method, body: JSON.parse(String(init.body)) };
      return json({ approval: { status: "approved" } });
    });
    await api.decideApproval("run 9", decision);
    assert.equal(seen?.url, "http://api.test/api/v1/runs/run%209/approvals");
    assert.equal(seen?.method, "POST");
    assert.deepEqual(seen?.body, { call_id: "c1", decision: "approve", input_hash: "h-123" });
    assert.equal(calls[0].auth, `Bearer ${T1}`);
  });

  it("can reject, and renews an expired token once like every other call", async () => {
    let n = 0;
    const { api, calls } = setup(() => (n++ === 0 ? json(null, 401) : json({ approval: { status: "rejected" } })));
    await api.decideApproval("r1", { ...decision, decision: "reject" });
    assert.deepEqual(calls.map((c) => c.auth), [`Bearer ${T1}`, `Bearer ${T2}`]);
  });

  it("says calmly when the request is no longer pending, and never shows the server's text", async () => {
    for (const code of ["APPROVAL_ALREADY_DECIDED", "INVALID_STATE_TRANSITION"]) {
      const { api } = setup(() => Response.json({ error: { code, message: "secret body" } }, { status: 409 }));
      await assert.rejects(api.decideApproval("r1", decision), (e: Error) => e instanceof EmbedRequestError && /ya no está pendiente/.test(e.message) && !/secret/.test(e.message));
    }
  });

  it("turns any other failure into a generic message with the status", async () => {
    const { api } = setup(() => json(null, 500));
    await assert.rejects(api.decideApproval("r1", decision), (e: Error) => e instanceof EmbedRequestError && e.status === 500 && !/secret/.test(e.message));
  });
});
