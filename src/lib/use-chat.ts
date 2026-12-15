"use client";

import { useCallback, useRef, useState } from "react";
import { sendMessage, type ChatTurn } from "./api";
import { toStored, type OutgoingFile } from "./attachments";
import { titleFrom, uid, useConversations, type Conversation, type Message } from "./conversations";
import type { BotState } from "@/components/character/Character";
import { startTalkingEnvelope } from "./voice-level";
import { sayFiller, speak, speechSupport } from "./speech";
import { getSettings } from "./settings";

type SendOptions = {
  via: "text" | "voice";
  /** Text mode only: hum while thinking and read the reply aloud. Voice mode manages its own audio. */
  speakAloud: boolean;
};

/**
 * Owns one conversation's flow: persist the user turn, ask the API, reveal the
 * reply progressively, persist it. Returns the reply so voice mode can speak it.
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
  const [streaming, setStreaming] = useState<{ convId: string; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<() => void>(() => {});

  const active = store.list.find((c) => c.id === activeId) ?? null;

  const send = useCallback(
    async (text: string, opts: SendOptions, files: OutgoingFile[] = []): Promise<string | null> => {
      const content = text.trim();
      if (!content && !files.length) return null;

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      const now = Date.now();
      const existing = store.get(activeRef.current);
      const userMsg: Message = { id: uid(), role: "user", content, createdAt: now, via: opts.via, ...(files.length ? { attachments: files.map(toStored) } : {}) };
      let conv: Conversation = existing
        ? { ...existing, updatedAt: now, messages: [...existing.messages, userMsg] }
        : { id: uid(), title: titleFrom(content || files[0]?.name || ""), createdAt: now, updatedAt: now, messages: [userMsg] };
      store.upsert(conv);
      setActiveId(conv.id);
      setBotState("thinking");

      const history: ChatTurn[] = conv.messages.slice(-12).map((m) => ({ role: m.role, content: m.content }));

      const textMode = opts.via === "text";
      const aloud = textMode && opts.speakAloud && speechSupport().speak;
      // "Mmm… a ver…" while the answer is on its way
      const filler = aloud && Math.random() < 0.85 ? sayFiller() : null;
      if (filler) audioRef.current = filler.cancel;

      try {
        const res = await sendMessage(
          {
            conversationId: conv.id,
            message: content,
            history,
            tone: getSettings().tone,
            userName: getSettings().userName,
            files: files.map(({ name, type, size, kind, data, text }) => ({ name, type, size, kind, data, text })),
          },
          ctrl.signal,
        );
        if (filler) await filler.promise;
        if (ctrl.signal.aborted) throw new DOMException("Aborted", "AbortError");

        setBotState("speaking");
        const words = res.reply.split(/(\s+)/);
        const total = words.filter((w) => w.trim()).length;
        let shownCount = 0;
        let shown = "";
        const showUpTo = (n: number) => {
          if (n <= shownCount) return;
          shownCount = n;
          let seen = 0;
          shown = "";
          for (const w of words) {
            if (w.trim() && ++seen > n) break;
            shown += w;
          }
          setStreaming({ convId: conv.id, text: shown });
        };

        if (aloud) {
          // Text follows the voice: each word appears as it is spoken
          const voice = speak(res.reply, { onProgress: (f) => showUpTo(Math.ceil(f * total)) });
          audioRef.current = voice.cancel;
          await voice.promise;
          showUpTo(total);
        } else if (!textMode) {
          showUpTo(total); // voice mode speaks it itself, right away
        } else {
          // Silent: typewriter, with a fake talking mouth
          const env = startTalkingEnvelope();
          for (let i = 1; i <= total && !ctrl.signal.aborted; i++) {
            env.pulse();
            showUpTo(i);
            await new Promise((r) => setTimeout(r, 38));
          }
          env.stop();
        }

        const reply: Message = {
          id: uid(),
          role: "assistant",
          content: ctrl.signal.aborted ? shown.trim() || "…" : res.reply,
          createdAt: Date.now(),
          via: opts.via,
          suggestions: ctrl.signal.aborted ? undefined : res.suggestions,
        };
        conv = { ...conv, updatedAt: reply.createdAt, messages: [...conv.messages, reply] };
        store.upsert(conv);
        setStreaming(null);
        if (!textMode) return res.reply; // voice mode keeps control of state
        if (!ctrl.signal.aborted) setBotState("idle");
        return res.reply;
      } catch (err) {
        filler?.cancel();
        setStreaming(null);
        if ((err as Error).name === "AbortError") {
          setBotState("idle");
          return null;
        }
        const reply: Message = {
          id: uid(),
          role: "assistant",
          content: (err as Error).message || "Algo salió mal. Inténtalo de nuevo.",
          createdAt: Date.now(),
          via: opts.via,
          error: true,
        };
        store.upsert({ ...conv, updatedAt: reply.createdAt, messages: [...conv.messages, reply] });
        setBotState("idle");
        return null;
      }
    },
    [store, setActiveId],
  );

  const stop = useCallback(() => {
    abortRef.current?.abort();
    audioRef.current();
    setStreaming(null);
    setBotState("idle");
  }, []);

  const startNew = useCallback(() => {
    stop();
    setActiveId(null);
  }, [stop, setActiveId]);

  return {
    conversations: store.list,
    removeConversation: store.remove,
    active,
    activeId,
    setActiveId,
    botState,
    setBotState,
    streaming: streaming && streaming.convId === activeId ? streaming.text : null,
    busy: botState !== "idle" || !!streaming,
    send,
    stop,
    startNew,
  };
}
