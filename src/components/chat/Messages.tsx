"use client";

import { useEffect, useRef } from "react";
import type { Message } from "@/lib/conversations";
import type { LiveRun } from "@/lib/use-chat";
import { skillLabel, toolLineText } from "@/lib/run-events.ts";
import { BotAvatar } from "../character/Character";
import { IconFile, IconMic } from "../icons";
import type { Attachment } from "@/lib/conversations";
import { fileExt, fileSize } from "@/lib/attachments";

type Props = {
  messages: Message[];
  live: LiveRun | null;
  thinking: boolean;
  onSuggestion: (text: string) => void;
  onDecide: (decision: "approve" | "reject") => void;
  busy: boolean;
  /**
   * Who answers a sensitive action. "person" (default, the console chat) shows approve/reject;
   * "company" (the embedded chat) only says the company has to decide: the person never can.
   */
  approvalBy?: "person" | "company";
  /** Scroll the last message into view. The embedded chat scrolls its own container instead. */
  autoScroll?: boolean;
  /** Streaming text is a live region. The embedded chat announces finished answers instead. */
  announce?: boolean;
};

const time = (t: number) => new Date(t).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

export function Messages({ messages, live, thinking, onSuggestion, onDecide, busy, approvalBy = "person", autoScroll = true, announce = true }: Props) {
  const polite = announce ? "polite" : "off";
  const streaming = live?.text ?? "";
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoScroll) return;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [autoScroll, messages.length, streaming, thinking, live?.tools.length, live?.approval]);

  const last = messages[messages.length - 1];
  const showFollowUps = !busy && last?.role === "assistant" && !!last.suggestions?.length;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 pt-4 pb-6 sm:px-6">
      {messages.map((m) =>
        m.tool ? (
          <ToolLine key={m.id} state={m.tool.state} skill={m.tool.skill} live={polite} company={approvalBy === "company"} />
        ) : m.role === "user" ? (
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
              {m.author === "human" && <span className="text-[11px] font-medium text-subtle">Persona del equipo</span>}
              {(m.content || !m.status) && (
                <div
                  className={`max-w-full text-[15.5px] leading-[1.65] whitespace-pre-wrap ${
                    m.error ? "rounded-2xl bg-[color-mix(in_oklab,var(--danger)_8%,transparent)] px-3.5 py-2 text-[var(--danger)]" : "text-fg"
                  }`}
                  role={m.error ? "alert" : undefined}
                >
                  {m.content}
                </div>
              )}
              {m.status === "cancelled" && <span className="text-xs text-subtle">Respuesta detenida</span>}
              <Meta m={m} />
            </div>
          </div>
        ),
      )}

      {live?.tools.map((t) => (
        <ToolLine key={t.callId} state={t.state} skill={t.skill} live={polite} company={approvalBy === "company"} />
      ))}

      {thinking && !streaming && !live?.approval && (
        <div className="fade-up flex items-center gap-3" aria-live={polite}>
          <BotAvatar size={30} />
          <div className="flex items-center gap-1.5 pt-1.5 text-muted">
            <span className="goo-dots" aria-hidden>
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </span>
            <span className="sr-only">Maker está pensando</span>
          </div>
        </div>
      )}

      {streaming && (
        <div className="flex gap-3" aria-live={polite}>
          <BotAvatar size={30} />
          <div className="min-w-0 pt-[3px] text-[15.5px] leading-[1.65] whitespace-pre-wrap text-fg">
            {streaming}
            <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-[var(--accent)]" />
          </div>
        </div>
      )}

      {live?.approval &&
        (approvalBy === "company" ? (
          <WaitingForCompany skill={live.approval.skill} />
        ) : (
          <ApprovalCard approval={live.approval} error={live.approvalError} stopping={live.stopping} onDecide={onDecide} />
        ))}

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

/** One small line per tool call: what happened, never its arguments. */
function ToolLine({ state, skill, live = "polite", company = false }: { state: "running" | "waiting" | "done" | "error" | "skipped"; skill: string; live?: "polite" | "off"; company?: boolean }) {
  return (
    <p className="fade-up pl-[42px] text-xs text-subtle" data-state={state} aria-live={live}>
      {company && state === "waiting" ? `Esperando aprobación de la empresa: ${skillLabel(skill)}` : toolLineText({ skill, state })}
    </p>
  );
}

/** Embedded chat: a sensitive action is approved by the company, never by the person. No buttons. */
function WaitingForCompany({ skill }: { skill: string }) {
  return (
    <section className="fade-up glass ml-[42px] flex max-w-full flex-col gap-1 rounded-3xl rounded-tl-lg p-4" role="status" aria-label="Esperando aprobación">
      <p className="text-sm font-medium">Esperando aprobación de la empresa</p>
      <p className="text-sm text-muted">
        <strong className="font-medium text-fg">{skillLabel(skill)}</strong> necesita que la empresa lo apruebe. Te avisaremos aquí cuando continúe.
      </p>
    </section>
  );
}

const plain = (v: unknown): string => (typeof v === "string" ? v : v === null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
const fieldName = (k: string) => k.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());

/** The only place a call's arguments are shown: exactly what the person is asked to confirm. */
function ApprovalCard({
  approval,
  error,
  stopping,
  onDecide,
}: {
  approval: NonNullable<LiveRun["approval"]>;
  error: string | null;
  stopping: boolean;
  onDecide: (decision: "approve" | "reject") => void;
}) {
  const entries = Object.entries(approval.arguments);
  const locked = approval.deciding || stopping;
  return (
    <section className="fade-up glass ml-[42px] flex max-w-full flex-col gap-3 rounded-3xl rounded-tl-lg p-4" role="group" aria-label="Confirmación necesaria">
      <div>
        <p className="text-sm font-medium">Necesito tu confirmación</p>
        <p className="text-sm text-muted">Esto es lo que voy a hacer. No haré nada hasta que lo apruebes.</p>
      </div>
      <ul className="grid gap-2 text-sm" aria-label="Lo que voy a hacer">
        <li className="rounded-2xl border border-line px-3 py-2.5">
          <strong className="font-medium text-fg">{skillLabel(approval.skill)}</strong>
          {entries.length > 0 && (
            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {entries.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-subtle">{fieldName(k)}</dt>
                  <dd className="min-w-0 break-words">{plain(v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </li>
      </ul>
      {error && (
        <p className="text-sm text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={locked} onClick={() => onDecide("approve")} className="glass-pill rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
          Aprobar
        </button>
        <button type="button" disabled={locked} onClick={() => onDecide("reject")} className="glass glass-hover rounded-full px-5 py-2 text-sm text-muted hover:text-fg disabled:opacity-50">
          Rechazar
        </button>
      </div>
    </section>
  );
}
