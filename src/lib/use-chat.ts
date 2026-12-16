"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isMockRun, mockStream, startRun, takeMockSuggestions, type ChatTurn } from "./api";
import { toStored, type OutgoingFile } from "./attachments";
import { startTalkingEnvelope } from "./voice-level";
import { getSettings } from "./settings";
import { createRemoteConversation, loadMessages, titleFrom, uid, useConversations, type Conversation, type Message } from "./conversations";
import type { BotState } from "@/components/character/Character";
import { sayFiller, speak, speechSupport } from "./speech";
import { applyRunEvent, approvalDecided, humanError, initialRunView, runText, setDeciding, settleTool, type PendingApproval, type RunView, type ToolLine } from "./run-events.ts";
import { cancelRun, decideApproval, RunApiError, streamRun } from "./run-stream.ts";

type SendOptions = {
  via: "text" | "voice";
  /** Text mode only: hum while thinking and read the reply aloud. Voice mode manages its own audio. */
  speakAloud: boolean;
};

/** What the person sees while a run is going: its text so far, tool status lines and any approval. */
export type LiveRun = {
  convId: string;
  text: string;
  tools: ToolLine[];
  approval: PendingApproval | null;
  approvalError: string | null;
  /** Stop was pressed and the backend is stopping the run. */
  stopping: boolean;
};

const ALREADY_SETTLED = new Set(["APPROVAL_ALREADY_DECIDED", "INVALID_STATE_TRANSITION"]);

/**
 * Owns one conversation's flow: persist the user turn, start a run, follow its events live
 * (text, tool status, approvals), and settle it as completed, failed or cancelled.
 * Returns the reply so voice mode can speak it.
 *
 * Leaving a conversation (or closing the page) only stops listening: it never cancels the run.
 * Only `stop` cancels, through the backend's cancel endpoint.
 */
export function useChat() {
  const store = useConversations();
  const [activeId, setActiveIdState] = useState<string | null>(null);
  // ref mirror so async flows (voice loop) always append to the current thread
  const activeRef = useRef<string | null>(null);
  const setActiveId = useCallback((id: string | null) => {
    activeRef.current = id;
    setActiveIdState(id);
  }, []);
  const [botState, setBotState] = useState<BotState>("idle");
  const [live, setLive] = useState<LiveRun | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<() => void>(() => {});
  const runRef = useRef<{ runId: string | null; convId: string; view: RunView; stopRequested: boolean } | null>(null);

  const active = store.list.find((c) => c.id === activeId) ?? null;

  // Backend accounts: a thread opened from the list brings its messages the first time.
  useEffect(() => {
    if (activeId) void loadMessages(activeId);
  }, [activeId, store.list.length]);

  const publish = useCallback((extra?: Partial<Pick<LiveRun, "approvalError" | "stopping">>) => {
    const r = runRef.current;
    if (!r) return;
    setLive((prev) => ({
      convId: r.convId,
      text: runText(r.view),
      tools: r.view.tools,
      approval: r.view.approval,
      approvalError: extra?.approvalError !== undefined ? extra.approvalError : r.view.approval ? (prev?.approvalError ?? null) : null,
      stopping: extra?.stopping ?? prev?.stopping ?? false,
    }));
  }, []);

  const send = useCallback(
    async (text: string, opts: SendOptions, files: OutgoingFile[] = []): Promise<string | null> => {
      const content = text.trim();
      if (!content && !files.length) return null;

      abortRef.current?.abort(); // stops listening to a previous run; it does not cancel it
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      const now = Date.now();
      const existing = store.get(activeRef.current);
      const userMsg: Message = { id: uid(), role: "user", content, createdAt: now, via: opts.via, ...(files.length ? { attachments: files.map(toStored) } : {}) };
      let newId = uid();
      let createError: Error | null = null;
      if (!existing) {
        // The thread is created in the database first: its id is the one used from now on.
        setBotState("thinking");
        try {
          newId = await createRemoteConversation(titleFrom(content || files[0]?.name || ""));
        } catch (err) {
          createError = err as Error; // shown below like any other failed turn
        }
        if (ctrl.signal.aborted) return null;
      }
      let conv: Conversation = existing
        ? { ...existing, updatedAt: now, messages: [...existing.messages, userMsg] }
        : { id: newId, title: titleFrom(content || files[0]?.name || ""), createdAt: now, updatedAt: now, messages: [userMsg], messagesLoaded: true };
      store.upsert(conv);
      setActiveId(conv.id);
      setBotState("thinking");

      const textMode = opts.via === "text";
      const aloud = textMode && opts.speakAloud && speechSupport().speak;
      // "Mmm… a ver…" while the answer is on its way
      const filler = aloud && Math.random() < 0.85 ? sayFiller() : null;
      if (filler) audioRef.current = filler.cancel;

      const run = { runId: null as string | null, convId: conv.id, view: initialRunView(), stopRequested: false };
      runRef.current = run;
      const push = (m: Omit<Message, "id" | "createdAt" | "via">) => {
        const msg: Message = { id: uid(), createdAt: Date.now(), via: opts.via, ...m };
        conv = { ...conv, updatedAt: msg.createdAt, messages: [...conv.messages, msg] };
      };

      let started = false;
      try {
        if (createError) throw createError;
        const settings = getSettings();
        const begun = await startRun(
          {
            conversationId: conv.id,
            message: content,
            // Used only by the demo reply (no backend): the backend keeps its own history.
            history: conv.messages.slice(-12).filter((m) => m.content).map((m): ChatTurn => ({ role: m.role, content: m.content })),
            tone: settings.tone,
            userName: settings.userName,
            files: files.map(({ name, type, size, kind, data, text }) => ({ name, type, size, kind, data, text })),
          },
          ctrl.signal,
        );
        const demo = isMockRun(begun.runId);
        // Silent demo reply: a fake talking mouth while the words appear
        const envelope = demo && textMode && !aloud ? startTalkingEnvelope() : null;
        run.runId = begun.runId;
        started = true;
        publish();
        // Stop was pressed while the run was still being created: now there is something to cancel.
        if (run.stopRequested) void cancelRun(begun.runId).catch(() => undefined);

        let spoke = false;
        for await (const ev of demo ? mockStream(begun.runId, ctrl.signal) : streamRun(begun.runId, { signal: ctrl.signal })) {
          run.view = applyRunEvent(run.view, ev);
          if (ev.event === "message.delta") envelope?.pulse();
          if (!spoke && (run.view.approval || runText(run.view))) {
            spoke = true;
            filler?.cancel(); // the real answer (or a question for the person) has begun
            if (!run.view.approval) setBotState("speaking");
          }
          publish();
          if (run.view.done) break; // `done` is the last event: settle exactly once, below
        }
        filler?.cancel();
        envelope?.stop();

        const { status, error } = run.view;
        const answer = runText(run.view).trim();
        if (!run.view.done) {
          // The events are gone (the run ended a while ago): read the thread from the backend instead.
          store.upsert({ ...conv, messagesLoaded: false });
          runRef.current = null;
          setLive(null);
          setBotState("idle");
          return null;
        }
        for (const t of run.view.tools) push({ role: "assistant", content: "", tool: { skill: t.skill, state: settleTool(t, status), errorCode: t.errorCode } });
        if (status === "cancelled") {
          push({ role: "assistant", content: answer, status: "cancelled" });
        } else if (status === "failed") {
          if (answer) push({ role: "assistant", content: answer });
          push({ role: "assistant", content: humanError(error).text, error: true });
        } else if (answer) {
          push({ role: "assistant", content: answer, suggestions: demo ? takeMockSuggestions(begun.runId) : [] });
        } else if (run.view.tools.length === 0) {
          push({ role: "assistant", content: "El asistente no envió respuesta.", error: true });
        }
        store.upsert(conv);
        runRef.current = null;
        setLive(null);

        if (status === "completed" && answer && aloud && !ctrl.signal.aborted) {
          setBotState("speaking");
          const voice = speak(answer, {});
          audioRef.current = voice.cancel;
          await voice.promise;
        }
        if (!textMode) return status === "completed" ? answer : null; // voice mode keeps control of state
        setBotState("idle");
        return status === "completed" ? answer : null;
      } catch (err) {
        filler?.cancel();
        setLive(null);
        const detached = (err as Error).name === "AbortError";
        const partial = runText(run.view).trim();
        runRef.current = null;
        if (detached) {
          if (run.runId && isMockRun(run.runId)) {
            // A demo run has no server behind it: keep what was shown so far.
            if (run.stopRequested) push({ role: "assistant", content: partial || "…", status: "cancelled" });
            store.upsert(conv);
          } else if (started) {
            // Left the thread or started another turn: the run keeps going on the backend. Re-read
            // the thread when it is opened again so the answer is there.
            store.upsert({ ...conv, messagesLoaded: false });
          }
          setBotState("idle");
          return null;
        }
        if (partial) push({ role: "assistant", content: partial });
        push({
          role: "assistant",
          content:
            err instanceof RunApiError && err.code === "stream_lost"
              ? "Se perdió la conexión. La respuesta puede seguir en curso: abre la conversación de nuevo en un momento."
              : (err as Error).message || "Algo salió mal. Inténtalo de nuevo.",
          error: true,
        });
        store.upsert(conv);
        setBotState("idle");
        return null;
      }
    },
    [store, setActiveId, publish],
  );

  /** Stop button: asks the backend to cancel the run. The stream then reports `run.cancelled`. */
  const stop = useCallback(() => {
    audioRef.current();
    const r = runRef.current;
    if (!r) {
      abortRef.current?.abort();
      setBotState("idle");
      return;
    }
    r.stopRequested = true;
    if (r.runId && isMockRun(r.runId)) {
      abortRef.current?.abort(); // nothing to cancel on a server: stop listening
      return;
    }
    publish({ stopping: true });
    if (r.runId) {
      const id = r.runId;
      cancelRun(id).catch(() => {
        // The backend could not be asked: say so and let the person try again.
        r.stopRequested = false;
        publish({ stopping: false });
      });
    }
  }, [publish]);

  /** Stops listening without touching the run (switching threads, closing voice mode). */
  const detach = useCallback(() => {
    abortRef.current?.abort();
    audioRef.current();
    setLive(null);
    setBotState("idle");
  }, []);

  /** Approve or reject the call the run is waiting on. The same stream goes on after the answer. */
  const decide = useCallback(
    async (decision: "approve" | "reject") => {
      const r = runRef.current;
      const card = r?.view.approval;
      if (!r || !r.runId || !card || card.deciding) return;
      r.view = setDeciding(r.view, true);
      publish({ approvalError: null });
      try {
        await decideApproval(r.runId, { callId: card.callId, decision, inputHash: card.inputHash });
        r.view = approvalDecided(r.view, card.callId);
        publish();
      } catch (err) {
        r.view = setDeciding(r.view, false);
        // Already decided or the run is no longer waiting: the stream will say how it ended.
        const settled = err instanceof RunApiError && ALREADY_SETTLED.has(err.code);
        publish({ approvalError: settled ? "Esta solicitud ya no está pendiente." : (err as Error).message || "No pude enviar tu decisión." });
      }
    },
    [publish],
  );

  const startNew = useCallback(() => {
    detach();
    setActiveId(null);
  }, [detach, setActiveId]);

  return {
    conversations: store.list,
    removeConversation: store.remove,
    active,
    activeId,
    setActiveId,
    botState,
    setBotState,
    live: live && live.convId === activeId ? live : null,
    busy: botState !== "idle" || !!live,
    send,
    stop,
    detach,
    decide,
    startNew,
  };
}
