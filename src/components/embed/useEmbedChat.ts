"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EmbedAuthError, EmbedNotFoundError, type EmbedApi } from "@/lib/embed-api";
import type { Message } from "@/lib/conversations";
import type { LiveRun } from "@/lib/use-chat";
import { applyRunEvent, approvalDecided, humanError, initialRunView, runText, setDeciding, settleTool, type RunView } from "@/lib/run-events";
import { RunApiError } from "@/lib/run-stream";

export type EmbedStatus = "loading" | "ready" | "not-found" | "auth" | "error";

const ACTIVE_RUN = new Set(["queued", "in_progress", "requires_action", "running"]);
const uid = () => crypto.randomUUID();

/**
 * The embedded chat's state: resumes the person's most recent conversation, sends turns and follows
 * the run with `fetch` streaming. Closing the page or losing the connection only stops listening:
 * the run keeps going on the backend. Only `stop` cancels.
 */
export function useEmbedChat(api: EmbedApi, hasToken: boolean) {
  const [status, setStatus] = useState<EmbedStatus>("loading");
  const [messages, setMessages] = useState<Message[]>([]);
  const [live, setLive] = useState<LiveRun | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const convRef = useRef<string | null>(null);
  const runRef = useRef<{ runId: string | null; view: RunView; stopping: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const started = useRef(false);

  const publish = useCallback((approvalError: string | null = null) => {
    const r = runRef.current;
    if (!r) return;
    setLive({ convId: convRef.current ?? "", text: runText(r.view), tools: r.view.tools, approval: r.view.approval, approvalError: r.view.approval ? approvalError : null, stopping: r.stopping });
  }, []);

  const fail = useCallback((err: unknown) => {
    if ((err as Error)?.name === "AbortError") return;
    setStatus(err instanceof EmbedAuthError ? "auth" : err instanceof EmbedNotFoundError ? "not-found" : "error");
  }, []);

  const reload = useCallback(
    async (conversationId: string, signal: AbortSignal) => {
      const history = await api.getHistory(conversationId, signal);
      setMessages(history.messages.map((m) => ({ ...m, via: "text" as const })));
      return history;
    },
    [api],
  );

  /** Follows a run to its end and settles it into the message list. */
  const follow = useCallback(
    async (runId: string, signal: AbortSignal, lastEventId = 0) => {
      const run = { runId, view: initialRunView(), stopping: false };
      runRef.current = run;
      publish();
      try {
        for await (const ev of api.followRun(runId, { signal, lastEventId })) {
          run.view = applyRunEvent(run.view, ev);
          publish();
          if (run.view.done) break;
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        runRef.current = null;
        setLive(null);
        if (err instanceof EmbedAuthError || err instanceof EmbedNotFoundError) return fail(err);
        const lost = err instanceof RunApiError && err.code === "stream_lost";
        setMessages((m) => [
          ...m,
          {
            id: uid(),
            role: "assistant",
            createdAt: Date.now(),
            via: "text",
            error: true,
            content: lost ? "Se perdió la conexión. La respuesta puede seguir en curso: vuelve a abrir el chat en un momento." : "No pude seguir la respuesta. Inténtalo de nuevo.",
          },
        ]);
        return;
      }
      const { status: runStatus, error } = run.view;
      const answer = runText(run.view).trim();
      runRef.current = null;
      setLive(null);
      if (!run.view.done) {
        // The run ended a while ago and its events are gone: read the thread instead.
        if (convRef.current) await reload(convRef.current, signal).catch(fail);
        return;
      }
      const now = Date.now();
      const add: Message[] = run.view.tools.map((t) => ({
        id: uid(),
        role: "assistant" as const,
        content: "",
        createdAt: now,
        via: "text" as const,
        tool: { skill: t.skill, state: settleTool(t, runStatus), errorCode: t.errorCode },
      }));
      if (runStatus === "cancelled") add.push({ id: uid(), role: "assistant", content: answer, createdAt: now, via: "text", status: "cancelled" });
      else if (runStatus === "failed") {
        if (answer) add.push({ id: uid(), role: "assistant", content: answer, createdAt: now, via: "text" });
        add.push({ id: uid(), role: "assistant", content: humanError(error).text, createdAt: now, via: "text", error: true });
      } else if (answer) add.push({ id: uid(), role: "assistant", content: answer, createdAt: now, via: "text" });
      else if (run.view.tools.length === 0) add.push({ id: uid(), role: "assistant", content: "El asistente no envió respuesta.", createdAt: now, via: "text", error: true });
      setMessages((m) => [...m, ...add]);
      if (answer) setAnnouncement(`Respuesta del asistente: ${answer}`);
    },
    [api, fail, publish, reload],
  );

  /** Opens the most recent conversation (resuming a run still in flight) or starts empty. */
  const start = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStatus("loading");
    try {
      const list = await api.listConversations(ctrl.signal);
      const latest = [...list].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0];
      if (!latest) {
        convRef.current = null;
        setMessages([]);
        setStatus("ready");
        return;
      }
      convRef.current = latest.id;
      const history = await reload(latest.id, ctrl.signal);
      setStatus("ready");
      if (history.lastRunId) {
        const run = await api.getRun(history.lastRunId, ctrl.signal);
        if (ACTIVE_RUN.has(run.status)) {
          void follow(run.id, ctrl.signal);
        }
      }
    } catch (err) {
      fail(err);
    }
  }, [api, fail, follow, reload]);

  useEffect(() => {
    if (!hasToken || started.current) return;
    started.current = true;
    void start();
  }, [hasToken, start]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || runRef.current) return;
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setMessages((m) => [...m, { id: uid(), role: "user", content, createdAt: Date.now(), via: "text" }]);
      runRef.current = { runId: null, view: initialRunView(), stopping: false };
      publish();
      try {
        if (!convRef.current) convRef.current = (await api.createConversation(ctrl.signal)).id;
        const { run } = await api.sendMessage(convRef.current, content, ctrl.signal);
        await follow(run.id, ctrl.signal);
      } catch (err) {
        runRef.current = null;
        setLive(null);
        fail(err);
        if (err instanceof Error && err.name !== "AbortError" && !(err instanceof EmbedAuthError) && !(err instanceof EmbedNotFoundError)) {
          setMessages((m) => [...m, { id: uid(), role: "assistant", content: err.message, createdAt: Date.now(), via: "text", error: true }]);
          setStatus("ready");
        }
      }
    },
    [api, fail, follow, publish],
  );

  /**
   * The person answers what the chat asked: approve or reject the call the run is waiting on. The
   * same event stream goes on after the answer. A request that is no longer pending says so.
   */
  const decide = useCallback(
    async (decision: "approve" | "reject") => {
      const r = runRef.current;
      const card = r?.view.approval;
      if (!r || !r.runId || !card || card.deciding) return;
      r.view = setDeciding(r.view, true);
      publish();
      try {
        await api.decideApproval(r.runId, { callId: card.callId, decision, inputHash: card.inputHash });
        r.view = approvalDecided(r.view, card.callId);
        publish();
      } catch (err) {
        if (err instanceof EmbedAuthError || err instanceof EmbedNotFoundError) return fail(err);
        r.view = setDeciding(r.view, false);
        publish(err instanceof Error && err.message ? err.message : "No pude enviar tu decisión.");
      }
    },
    [api, fail, publish],
  );

  /** The only way to stop a run. */
  const stop = useCallback(() => {
    const r = runRef.current;
    if (!r?.runId) return;
    r.stopping = true;
    publish();
    api.cancelRun(r.runId).catch(() => {
      r.stopping = false;
      publish();
    });
  }, [api, publish]);

  /** "Start a new chat": a fresh conversation, used after the old one is gone. */
  const startNew = useCallback(() => {
    abortRef.current?.abort();
    runRef.current = null;
    convRef.current = null;
    setLive(null);
    setMessages([]);
    setStatus("ready");
  }, []);

  /** Tries again after an auth or network failure. */
  const retry = useCallback(() => {
    started.current = true;
    void start();
  }, [start]);

  return { status, messages, live, announcement, busy: live !== null, send, decide, stop, startNew, retry };
}
