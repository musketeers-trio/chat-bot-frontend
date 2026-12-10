"use client";

import { useEffect, useRef } from "react";
import type { Message } from "@/lib/conversations";
import { BotAvatar } from "../character/Character";
import { IconMic } from "../icons";

type Props = {
  messages: Message[];
  streaming: string | null;
  thinking: boolean;
  onSuggestion: (text: string) => void;
  busy: boolean;
};

const time = (t: number) => new Date(t).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

export function Messages({ messages, streaming, thinking, onSuggestion, busy }: Props) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, streaming, thinking]);

  const last = messages[messages.length - 1];
  const showFollowUps = !busy && last?.role === "assistant" && !!last.suggestions?.length;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 pt-4 pb-6 sm:px-6">
      {messages.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className="fade-up flex flex-col items-end gap-1">
            <div className="max-w-[85%] rounded-3xl rounded-br-lg px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-white shadow-[0_8px_24px_-10px_rgba(91,95,247,.7)] [background:var(--user-bubble)]">
              {m.content}
            </div>
            <Meta m={m} />
          </div>
        ) : (
          <div key={m.id} className="fade-up flex gap-3">
            <BotAvatar size={30} />
            <div className="flex min-w-0 flex-col gap-1">
              <div
                className={`glass max-w-full rounded-3xl rounded-tl-lg px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap ${
                  m.error ? "text-[var(--danger)]" : ""
                }`}
              >
                {m.content}
              </div>
              <Meta m={m} />
            </div>
          </div>
        ),
      )}

      {thinking && !streaming && (
        <div className="fade-up flex items-center gap-3" aria-live="polite">
          <BotAvatar size={30} />
          <div className="glass flex items-center gap-1.5 rounded-3xl rounded-tl-lg px-4 py-3.5 text-muted">
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="sr-only">Musk está pensando</span>
          </div>
        </div>
      )}

      {streaming && (
        <div className="flex gap-3" aria-live="polite">
          <BotAvatar size={30} />
          <div className="glass rounded-3xl rounded-tl-lg px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap">
            {streaming}
            <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-[var(--accent)]" />
          </div>
        </div>
      )}

      {showFollowUps && (
        <div className="fade-up flex flex-wrap gap-2 pl-[42px]" style={{ animationDelay: "120ms" }}>
          {last.suggestions!.map((s) => (
            <button
              key={s}
              onClick={() => onSuggestion(s)}
              className="glass glass-hover rounded-full px-3.5 py-1.5 text-sm text-muted hover:text-fg"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}

function Meta({ m }: { m: Message }) {
  return (
    <span className="flex items-center gap-1 px-2 text-[11px] text-subtle">
      {m.via === "voice" && <IconMic size={11} aria-label="por voz" />}
      {time(m.createdAt)}
    </span>
  );
}
