import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { applyRunEvent, approvalDecided, humanError, initialRunView, parseSse, runText, toolLineText, type RunEvent, type RunView } from "../run-events.ts";
import { cancelRun, decideApproval, streamRun } from "../run-stream.ts";
import { toHistory } from "../history.ts";

let n = 0;
const ev = (event: string, data: Record<string, unknown> = {}, id = ++n): RunEvent => ({ id, event, data: { type: event, ...data } });
const play = (events: RunEvent[], from: RunView = initialRunView()) => events.reduce(applyRunEvent, from);
const wire = (e: RunEvent) => `id: ${e.id}\nevent: ${e.event}\ndata: ${JSON.stringify(e.data)}\n\n`;

const ASK = { step_index: 0, call_id: "c1", skill: "crm__create_service", arguments: { property_id: "p-7", title: "Roof leak?" }, input_hash: "h-123" };

describe("SSE parsing", () => {
  it("handles split chunks, CRLF, pings and unknown blocks", () => {
    const a = wire(ev("message.delta", { text: "Hel" }, 1));
    const buf = `retry: 3000\n\n: ping\n\n${a.slice(0, 20)}`;
    const first = parseSse(buf);
    assert.equal(first.events.length, 0);
    const second = parseSse(first.rest + a.slice(20).replace(/\n/g, "\r\n"));
    assert.equal(second.events.length, 1);
    assert.deepEqual([second.events[0].id, second.events[0].event, second.events[0].data.text], [1, "message.delta", "Hel"]);
  });
  it("skips malformed data instead of throwing", () => {
    assert.equal(parseSse("id: 1\nevent: x\ndata: {nope\n\n").events.length, 0);
  });
});

describe("ask → approve → answer", () => {
  it("shows exactly what is asked and runs nothing before the answer", () => {
    n = 0;
    const waiting = play([ev("run.created"), ev("run.step.started", { step_index: 0 }), ev("tool_call.ready", { step_index: 0, call_id: "c1", skill: "crm__create_service", arguments: ASK.arguments }), ev("run.requires_action", ASK)]);
    assert.equal(waiting.status, "requires_action");
    assert.deepEqual(waiting.approval, { callId: "c1", skill: "crm__create_service", arguments: ASK.arguments, inputHash: "h-123", deciding: false });
    assert.equal(waiting.tools[0].state, "waiting"); // not "done": the call has not run
    assert.equal(runText(waiting), "");
  });

  it("keeps the same run going after the decision and ends once", () => {
    n = 0;
    let v = play([ev("run.step.started", { step_index: 0 }), ev("run.requires_action", ASK)]);
    v = approvalDecided(v, "c1"); // the decision was accepted
    assert.equal(v.approval, null);
    assert.equal(v.status, "running");
    v = play([ev("tool.result", { call_id: "c1", summary: "ok" }), ev("message.delta", { step_index: 1, text: "Listo, " }), ev("message.delta", { step_index: 1, text: "creado." }), ev("run.completed", { status: "completed" }), ev("done", { status: "completed" })], v);
    assert.equal(v.status, "completed");
    assert.equal(v.done, true);
    assert.equal(runText(v), "Listo, creado.");
    assert.equal(v.tools[0].state, "done");
    // nothing after `done` is applied
    assert.equal(runText(applyRunEvent(v, ev("message.delta", { step_index: 1, text: "extra" }))), "Listo, creado.");
  });
});

describe("ask → reject", () => {
  it("shows the rejected call as an error line and the run continues to a normal end", () => {
    n = 0;
    let v = play([ev("run.requires_action", ASK)]);
    v = approvalDecided(v, "c1");
    v = play([ev("tool.error", { call_id: "c1", error: { code: "skill.error.rejected", message: "no" } }), ev("message.delta", { step_index: 1, text: "Entendido, no lo hice." }), ev("run.completed", { status: "completed" }), ev("done", { status: "completed" })], v);
    assert.equal(v.tools[0].state, "error");
    assert.equal(v.tools[0].errorCode, "skill.error.rejected");
    assert.equal(v.status, "completed");
    assert.equal(runText(v), "Entendido, no lo hice.");
  });
});

describe("cancel", () => {
  it("ends cancelled, keeps the partial answer and drops a pending card", () => {
    n = 0;
    const v = play([ev("message.delta", { step_index: 0, text: "Parcial" }), ev("run.requires_action", ASK), ev("run.cancelled", { status: "cancelled" }), ev("done", { status: "cancelled" })]);
    assert.equal(v.status, "cancelled");
    assert.equal(v.approval, null);
    assert.equal(runText(v), "Parcial");
    assert.equal(v.error, null);
  });
});

describe("failures", () => {
  const failed = (error: Record<string, unknown>) => play([ev("error", { error }), ev("run.failed", { status: "failed" }), ev("done", { status: "failed" })], initialRunView());
  it("LLM_KEY_INVALID is a company-side problem", () => {
    const v = failed({ code: "LLM_KEY_INVALID", message: "x", fault: "tenant" });
    assert.equal(v.status, "failed");
    const h = humanError(v.error);
    assert.equal(h.companySide, true);
    assert.match(h.text, /clave/);
  });
  it("RUN_LIMIT_EXCEEDED names its limit", () => {
    const h = humanError(failed({ code: "RUN_LIMIT_EXCEEDED", message: "x", details: { limit: "timeout" } }).error);
    assert.equal(h.companySide, true);
    assert.match(h.text, /tardó demasiado/);
    assert.match(humanError({ code: "RUN_LIMIT_EXCEEDED", message: "", details: { limit: "max_steps" } }).text, /pasos/);
    assert.match(humanError({ code: "RUN_LIMIT_EXCEEDED", message: "", details: { limit: "token_budget" } }).text, /límite de uso/);
  });
  it("run.failed without an error event still shows something", () => {
    const v = play([ev("run.failed", { status: "failed" }), ev("done", { status: "failed" })], initialRunView());
    assert.equal(humanError(v.error).retryable, true);
  });
  it("unknown codes and unknown events are safe", () => {
    assert.match(humanError({ code: "WHATEVER", message: "internal detail" }).text, /Algo salió mal/);
    assert.doesNotThrow(() => applyRunEvent(initialRunView(), ev("something.new")));
  });
});

describe("no duplicated text", () => {
  it("ignores events replayed with an id already applied", () => {
    n = 0;
    const d1 = ev("message.delta", { step_index: 0, text: "Hola " });
    const d2 = ev("message.delta", { step_index: 0, text: "mundo" });
    assert.equal(runText(play([d1, d2, d1, d2])), "Hola mundo");
  });
  it("absorbs a retried step that re-sends its text under new ids", () => {
    n = 0;
    const v = play([
      ev("run.step.started", { step_index: 0 }),
      ev("message.delta", { step_index: 0, text: "Hola " }),
      ev("message.delta", { step_index: 0, text: "mundo" }),
      ev("run.step.started", { step_index: 0 }), // retry
      ev("message.delta", { step_index: 0, text: "Hola " }),
      ev("message.delta", { step_index: 0, text: "mundo" }),
      ev("message.delta", { step_index: 0, text: "!" }),
    ]);
    assert.equal(runText(v), "Hola mundo!");
  });
  it("a step that starts again with new text continues instead of replacing", () => {
    n = 0;
    const v = play([ev("message.delta", { step_index: 0, text: "Voy a crear " }), ev("run.step.started", { step_index: 0 }), ev("message.delta", { step_index: 0, text: "el servicio." })]);
    assert.equal(runText(v), "Voy a crear el servicio.");
  });
});

describe("tool status lines", () => {
  it("say what happened without the arguments", () => {
    for (const state of ["running", "waiting", "done", "error", "skipped"] as const) {
      const text = toolLineText({ skill: "crm__create_service", state });
      assert.match(text, /Create service/);
      assert.doesNotMatch(text, /p-7|property_id/);
    }
  });
});

/* ---------- transport ---------- */

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function sseResponse(chunks: string[], { failAfter = false } = {}): Response {
  const enc = new TextEncoder();
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < chunks.length) c.enqueue(enc.encode(chunks[i++]));
      else if (failAfter) c.error(new Error("network"));
      else c.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

async function collect(gen: AsyncGenerator<RunEvent>): Promise<RunEvent[]> {
  const out: RunEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

describe("streamRun", () => {
  it("resumes a dropped connection with Last-Event-ID, without repeats, and stops at done", async () => {
    n = 0;
    const e = [ev("message.delta", { step_index: 0, text: "a" }), ev("message.delta", { step_index: 0, text: "b" }), ev("run.completed", { status: "completed" }), ev("done", { status: "completed" })];
    const calls: { url: string; lastId: string | null }[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, lastId: new Headers(init?.headers).get("Last-Event-ID") });
      // first connection drops after event 2; the second re-sends event 2 too (overlap)
      return calls.length === 1 ? sseResponse([wire(e[0]), wire(e[1])], { failAfter: true }) : sseResponse([wire(e[1]), wire(e[2]), wire(e[3])]);
    }) as typeof fetch;
    const got = await collect(streamRun("run-1", { retryDelayMs: 1 }));
    assert.deepEqual(got.map((x) => x.id), [1, 2, 3, 4]);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].lastId, null);
    assert.equal(calls[1].lastId, "2");
    assert.ok(calls.every((c) => !c.url.endsWith("/cancel")));
    assert.equal(runText(got.reduce(applyRunEvent, initialRunView())), "ab");
  });

  it("closing the listener never calls cancel", async () => {
    const urls: string[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      urls.push(url);
      return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
    }) as typeof fetch;
    const ctrl = new AbortController();
    const pending = streamRun("run-2", { signal: ctrl.signal }).next();
    ctrl.abort();
    await assert.rejects(pending, { name: "AbortError" });
    assert.deepEqual(urls, ["/api/chat/runs/run-2/events"]);
  });

  it("204 ends quietly (events are gone)", async () => {
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;
    assert.deepEqual(await collect(streamRun("run-3")), []);
  });

  it("gives up with stream_lost after repeated drops", async () => {
    globalThis.fetch = (async () => sseResponse([], { failAfter: true })) as typeof fetch;
    await assert.rejects(collect(streamRun("run-4", { retryDelayMs: 1, maxReconnects: 2 })), { code: "stream_lost" });
  });
});

describe("decisions and cancel", () => {
  it("sends the decision echoing input_hash to the approvals route", async () => {
    let seen: { url: string; body: unknown; method?: string } | null = null;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      seen = { url, body: JSON.parse(String(init?.body)), method: init?.method };
      return Response.json({ data: {} });
    }) as typeof fetch;
    await decideApproval("run-9", { callId: "c1", decision: "approve", inputHash: "h-123" });
    assert.deepEqual(seen, { url: "/api/chat/runs/run-9/approvals", method: "POST", body: { call_id: "c1", decision: "approve", input_hash: "h-123" } });
  });

  it("surfaces the backend's error code (already decided)", async () => {
    globalThis.fetch = (async () => Response.json({ error: { code: "APPROVAL_ALREADY_DECIDED", message: "x" } }, { status: 409 })) as typeof fetch;
    await assert.rejects(decideApproval("run-9", { callId: "c1", decision: "reject", inputHash: "h" }), { code: "APPROVAL_ALREADY_DECIDED", status: 409 });
  });

  it("cancel calls the cancel route", async () => {
    let url = "";
    globalThis.fetch = (async (u: string) => {
      url = u;
      return Response.json({ data: {} });
    }) as typeof fetch;
    await cancelRun("run-9");
    assert.equal(url, "/api/chat/runs/run-9/cancel");
  });
});

describe("history", () => {
  it("joins text, skips unknown parts and drops empty messages", () => {
    const out = toHistory([
      { id: "1", role: "user", parts: [{ type: "text", text: "Hola" }], created_at: "2026-12-10T10:00:00.000Z" },
      { id: "2", role: "assistant", parts: [{ type: "text", text: "A" }, { type: "card", title: "x" }, { type: "text", text: "B" }], created_at: "2026-12-10T10:00:01.000Z" },
      { id: "3", role: "assistant", parts: [{ type: "card" }], created_at: "2026-12-10T10:00:02.000Z" },
    ]);
    assert.deepEqual(out.map((m) => [m.id, m.content]), [["1", "Hola"], ["2", "AB"]]);
  });
  it("tags assistant messages written by a person", () => {
    const [m] = toHistory([{ id: "1", role: "assistant", author: { type: "human" }, parts: [{ type: "text", text: "Soy Ana, del equipo." }], created_at: "2026-12-10T10:00:00.000Z" }]);
    assert.equal(m.author, "human");
    const [bot] = toHistory([{ id: "2", role: "assistant", parts: [{ type: "text", text: "Hola" }], created_at: "2026-12-10T10:00:00.000Z" }]);
    assert.equal(bot.author, undefined);
  });
  it("turns tool call items into a status line without arguments", () => {
    const out = toHistory([
      { id: "t1", type: "tool_call", skill: "crm__create_service", arguments: { property_id: "p-7" }, created_at: "2026-12-10T10:00:00.000Z" },
      { id: "a", role: "assistant", parts: [{ type: "tool_call", name: "lookup", arguments: { q: "secret" } }, { type: "tool_result", name: "lookup", error: { code: "x" } }, { type: "text", text: "Hecho" }], created_at: "2026-12-10T10:00:01.000Z" },
    ]);
    assert.equal(out[0].tool?.skill, "crm__create_service");
    assert.equal(out[1].tool?.state, "error"); // the result completes its call
    assert.equal(out.filter((m) => m.tool && m.tool.skill === "lookup").length, 1);
    assert.equal(out.at(-1)?.content, "Hecho");
    assert.ok(out.every((m) => !JSON.stringify(m).includes("secret") && !JSON.stringify(m).includes("p-7")));
  });
});
