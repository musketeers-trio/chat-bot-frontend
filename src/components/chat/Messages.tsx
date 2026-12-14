"use client";

import { useEffect, useRef } from "react";
import type { Message } from "@/lib/conversations";
import type { LiveRun } from "@/lib/use-chat";
import { skillLabel, toolLineText } from "@/lib/run-events.ts";
import { BotAvatar } from "../character/Character";
import { IconMic } from "../icons";

type Props = {
  messages: Message[];
  live: LiveRun | null;
  thinking: boolean;
  onSuggestion: (text: string) => void;
  onDecide: (decision: "approve" | "reject") => void;
  busy: boolean;
};

const time = (t: number) => new Date(t).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

export function Messages({ messages, live, thinking, onSuggestion, onDecide, busy }: Props) {
  const streaming = live?.text ?? "";
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, streaming, thinking, live?.tools.length, live?.approval]);

  const last = messages[messages.length - 1];
  const showFollowUps = !busy && last?.role === "assistant" && !!last.suggestions?.length;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 pt-4 pb-6 sm:px-6">
      {messages.map((m) =>
        m.tool ? (
          <ToolLine key={m.id} state={m.tool.state} skill={m.tool.skill} />
        ) : m.role === "user" ? (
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
              {m.author === "human" && <span className="px-2 text-[11px] font-medium text-subtle">Persona del equipo</span>}
              {(m.content || !m.status) && (
                <div
                  className={`glass max-w-full rounded-3xl rounded-tl-lg px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap ${
                    m.error ? "text-[var(--danger)]" : ""
                  }`}
                  role={m.error ? "alert" : undefined}
                >
                  {m.content}
                </div>
              )}
              {m.status === "cancelled" && <span className="px-2 text-xs text-subtle">Respuesta detenida</span>}
              <Meta m={m} />
            </div>
          </div>
        ),
      )}

      {live?.tools.map((t) => (
        <ToolLine key={t.callId} state={t.state} skill={t.skill} />
      ))}

      {thinking && !streaming && !live?.approval && (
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

      {live?.approval && <ApprovalCard approval={live.approval} error={live.approvalError} stopping={live.stopping} onDecide={onDecide} />}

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

/** One small line per tool call: what happened, never its arguments. */
function ToolLine({ state, skill }: { state: "running" | "waiting" | "done" | "error" | "skipped"; skill: string }) {
  return (
    <p className="fade-up pl-[42px] text-xs text-subtle" data-state={state} aria-live="polite">
      {toolLineText({ skill, state })}
    </p>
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
        <p className="text-sm text-muted">
          Quiero ejecutar <strong className="font-medium text-fg">{skillLabel(approval.skill)}</strong> con estos datos. No se hará nada hasta que respondas.
        </p>
      </div>
      {entries.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {entries.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-subtle">{fieldName(k)}</dt>
              <dd className="min-w-0 break-words">{plain(v)}</dd>
            </div>
          ))}
        </dl>
      )}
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
