"use client";

import { useEffect, useRef } from "react";
import type { Message } from "@/lib/conversations";
import { BotAvatar } from "../character/Character";
import { IconFile, IconMic } from "../icons";
import type { Attachment } from "@/lib/conversations";
import { fileExt, fileSize } from "@/lib/attachments";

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
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 pt-4 pb-6 sm:px-6">
      {messages.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className="fade-up flex flex-col items-end gap-1">
            {m.attachments?.length ? <Files list={m.attachments} /> : null}
            <div className={`${m.content ? "" : "hidden "}max-w-[85%] rounded-[22px] rounded-br-md bg-[var(--fg)] px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-[var(--bg)] shadow-[0_10px_24px_-14px_rgba(10,20,48,.6)]`}>
              {m.content}
            </div>
            <Meta m={m} />
          </div>
        ) : (
          <div key={m.id} className="fade-up flex gap-3">
            <BotAvatar size={30} />
            <div className="flex min-w-0 flex-col gap-1 pt-[3px]">
              <div
                className={`max-w-full text-[15.5px] leading-[1.65] whitespace-pre-wrap ${
                  m.error ? "rounded-2xl bg-[color-mix(in_oklab,var(--danger)_8%,transparent)] px-3.5 py-2 text-[var(--danger)]" : "text-fg"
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
          <div className="flex items-center gap-1.5 pt-1.5 text-muted">
            <span className="goo-dots" aria-hidden>
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </span>
            <span className="sr-only">Musk está pensando</span>
          </div>
        </div>
      )}

      {streaming && (
        <div className="flex gap-3" aria-live="polite">
          <BotAvatar size={30} />
          <div className="min-w-0 pt-[3px] text-[15.5px] leading-[1.65] whitespace-pre-wrap text-fg">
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
              className="glass glass-hover rounded-full px-3.5 py-1.5 text-sm text-fg"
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

/** Files you sent: images as thumbnails, documents as cards. */
function Files({ list }: { list: Attachment[] }) {
  const imgs = list.filter((a) => a.kind === "image" && a.preview);
  const docs = list.filter((a) => !(a.kind === "image" && a.preview));
  return (
    <div className="sent-files">
      {imgs.length > 0 && (
        <div className="sent-files__imgs" data-count={Math.min(imgs.length, 3)}>
          {imgs.map((a) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={a.id} src={a.preview} alt={a.name} />
          ))}
        </div>
      )}
      {docs.map((a) => (
        <div key={a.id} className="sent-files__doc">
          <span className="attach__icon" aria-hidden>
            <IconFile size={18} />
          </span>
          <span className="attach__meta">
            <b title={a.name}>{a.name}</b>
            <small>
              {fileExt(a.name)} · {fileSize(a.size)}
            </small>
          </span>
        </div>
      ))}
    </div>
  );
}
