"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { apiBaseUrl, apiIsLive } from "@/lib/api";
import { createEmbedApi } from "@/lib/embed-api";
import { acceptParentMessage, MSG, PROTOCOL_VERSION, refreshDelayMs, type IframeMessage } from "@/lib/embed-protocol";
import { nextConnection, READY_RETRY_MS, TOKEN_TIMEOUT_MS, type Connection } from "@/lib/embed-connection";
import type { EmbedAppearance } from "@/lib/embed-appearance";
import { TokenHolder } from "@/lib/embed-token";
import { BotAvatar, Character } from "../character/Character";
import { Messages } from "../chat/Messages";
import { greetingOf, orbStateFor, parseThemePref, statusLine } from "@/lib/embed-look";
import { useEmbedTheme } from "./useEmbedTheme";
import { useEmbedChat } from "./useEmbedChat";
import "./embed.css";

type Props = { company: string; allowedOrigins: string[]; greeting: string | null; theme: string | null; appearance: EmbedAppearance };

/**
 * Chat inside the host's iframe. Talks to the host page only through postMessage, accepting the
 * person's token only from one of the company's allowed origins AND from the framing window, and
 * keeps that token in memory (never the URL, a cookie or web storage).
 */
export function EmbedChat({ company, allowedOrigins, greeting, theme, appearance }: Props) {
  void company;
  const holder = useMemo(() => new TokenHolder(), []);
  const [hasToken, setHasToken] = useState(false);
  const [conn, setConn] = useState<Connection>("connecting");
  const [attempt, setAttempt] = useState(0);
  const hasTokenRef = useRef(false);
  const framed = useSyncExternalStore(
    () => () => undefined,
    () => window.parent !== window,
    () => true,
  );
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");

  /** Every message goes to each allowed origin explicitly: never to "*". */
  const toParent = useCallback(
    (message: IframeMessage) => {
      if (window.parent === window) return;
      for (const origin of allowedOrigins) window.parent.postMessage(message, origin);
    },
    [allowedOrigins],
  );

  const api = useMemo(
    () => createEmbedApi({ base: apiBaseUrl(), holder, requestToken: () => toParent({ type: MSG.tokenExpired }) }),
    [holder, toParent],
  );
  const chat = useEmbedChat(api, hasToken);
  const run = chat.live ? { active: true, text: chat.live.text, waitingForCompany: !!chat.live.approval } : null;
  const [happy, setHappy] = useState(false);
  useEffect(() => {
    if (chat.status !== "ready" && !chat.announcement) return;
    const on = setTimeout(() => setHappy(true), 0);
    const off = setTimeout(() => setHappy(false), 2600);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [chat.status, chat.announcement]);

  useEmbedTheme(parseThemePref(theme), "chat", appearance);

  // Protocol: tell the parent we are ready (repeating a couple of times: the loader may not have been
  // listening yet), then accept tokens. No token in ~15 s, or a `musk:token-error`, ends in a visible error.
  useEffect(() => {
    if (window.parent === window) return;
    const ready = () => toParent({ type: MSG.ready, v: PROTOCOL_VERSION });
    const onMessage = (event: MessageEvent) => {
      const accepted = acceptParentMessage(event, window.parent, allowedOrigins);
      if (!accepted) return;
      if (accepted.type === MSG.tokenError) {
        setConn((c) => nextConnection(c, "token-error", hasTokenRef.current));
        return;
      }
      holder.set(accepted.token, accepted.expires_at);
      hasTokenRef.current = true;
      setHasToken(true);
      setConn((c) => nextConnection(c, "token", true));
      clearTimeout(timer.current);
      // Ask for a new token about 60 s before this one expires.
      timer.current = setTimeout(() => toParent({ type: MSG.tokenExpired }), refreshDelayMs(accepted.expires_at, Date.now()));
    };
    window.addEventListener("message", onMessage);
    ready();
    const timers = [
      ...READY_RETRY_MS.map((ms) => setTimeout(() => !hasTokenRef.current && ready(), ms)),
      setTimeout(() => setConn((c) => nextConnection(c, "timeout", hasTokenRef.current)), TOKEN_TIMEOUT_MS),
    ];
    return () => {
      window.removeEventListener("message", onMessage);
      timers.forEach(clearTimeout);
      clearTimeout(timer.current);
    };
  }, [allowedOrigins, holder, toParent, attempt]);

  const retryConnect = () => {
    setConn((c) => nextConnection(c, "retry", hasTokenRef.current));
    setAttempt((n) => n + 1);
  };

  // Report the height the content would like (the parent clamps it to the viewport).
  useEffect(() => {
    const root = rootRef.current;
    const list = listRef.current;
    if (!root || !list) return;
    const report = () => {
      const chrome = root.scrollHeight - list.clientHeight;
      toParent({ type: MSG.resize, height: chrome + list.scrollHeight });
    };
    const ro = new ResizeObserver(report);
    ro.observe(list);
    report();
    return () => ro.disconnect();
  }, [toParent, chat.messages.length, chat.live?.text, chat.status]);

  // Keep the newest message in view by scrolling our own container (scrollIntoView could move the host page).
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages.length, chat.live?.text, chat.live?.tools.length, chat.live?.approval, chat.status]);

  // The parent focuses the iframe when the chat opens: land on the message box.
  useEffect(() => {
    const focusInput = () => inputRef.current?.focus();
    window.addEventListener("focus", focusInput);
    return () => window.removeEventListener("focus", focusInput);
  }, []);
  useEffect(() => {
    if (chat.status === "ready") inputRef.current?.focus();
  }, [chat.status]);

  const unavailable = !framed || allowedOrigins.length === 0 || !apiIsLive();
  const submit = () => {
    if (!draft.trim() || chat.busy) return;
    void chat.send(draft);
    setDraft("");
  };

  if (unavailable) {
    return (
      <main className="grid h-dvh place-items-center p-6 text-center" role="alert">
        <p className="text-sm text-muted">Este chat no está disponible en este sitio.</p>
      </main>
    );
  }

  const first = chat.messages.length === 0 && !chat.live;
  return (
    <div
      ref={rootRef}
      className="flex h-dvh min-h-0 flex-col"
      onKeyDown={(e) => {
        if (e.key === "Escape") toParent({ type: MSG.close });
      }}
    >
      <header className="flex items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Character state={orbStateFor(run)} mood={happy ? "happy" : "neutral"} size={40} interactive label={appearance.name} />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold leading-tight">{appearance.name}</h1>
            <p className="truncate text-xs text-subtle" role="status">
              {statusLine(run, hasToken && chat.status !== "loading", !hasToken && conn === "error")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={chat.startNew} className="rounded-full px-3 py-1.5 text-xs text-muted hover:text-fg" aria-label="Empezar una conversación nueva">
            Nueva
          </button>
          <button type="button" onClick={() => toParent({ type: MSG.close })} className="rounded-full px-3 py-1.5 text-xs text-muted hover:text-fg" aria-label="Cerrar el chat">
            ✕
          </button>
        </div>
      </header>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto" role="log" aria-label="Conversación" tabIndex={-1}>
        {!hasToken && conn === "error" && <Notice text="No pudimos conectar con el asistente." action="Reintentar" onAction={retryConnect} />}
        {chat.status === "loading" && (hasToken || conn !== "error") && <p className="p-6 text-center text-sm text-muted">{hasToken ? "Cargando tu conversación…" : "Conectando…"}</p>}
        {chat.status === "auth" && (
          <Notice text="No pudimos verificar tu sesión. Inténtalo de nuevo." action="Reintentar" onAction={() => { toParent({ type: MSG.tokenExpired }); chat.retry(); }} />
        )}
        {chat.status === "not-found" && <Notice text="Esta conversación ya no está disponible. Empieza un chat nuevo." action="Empezar un chat nuevo" onAction={chat.startNew} />}
        {chat.status === "error" && <Notice text="No pude conectar con el asistente." action="Reintentar" onAction={chat.retry} />}
        {chat.status === "ready" && first && (
          <div className="fade-up mx-auto flex w-full max-w-3xl gap-3 px-4 pt-4 sm:px-6">
            <BotAvatar size={30} />
            <div className="glass max-w-full rounded-3xl rounded-tl-lg px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap">{greetingOf(greeting, appearance.subtitle)}</div>
          </div>
        )}
        {chat.status === "ready" && first && appearance.starters.length > 0 && (
          <div className="fade-up mx-auto flex w-full max-w-3xl flex-wrap gap-2 px-4 pt-3 pl-[58px] sm:px-6 sm:pl-[66px]" role="group" aria-label="Sugerencias">
            {appearance.starters.map((t) => (
              <button key={t} type="button" onClick={() => void chat.send(t)} className="glass glass-hover rounded-full px-3.5 py-1.5 text-sm text-muted hover:text-fg">
                {t}
              </button>
            ))}
          </div>
        )}
        {chat.status === "ready" && (
          <Messages
            messages={chat.messages}
            live={chat.live}
            thinking={chat.busy}
            onSuggestion={(t) => void chat.send(t)}
            onDecide={() => undefined}
            busy={chat.busy}
            approvalBy="company"
            autoScroll={false}
            announce={false}
          />
        )}
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {chat.announcement}
      </p>

      <form
        className="px-3 pt-1 pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="glass flex items-end gap-2 rounded-3xl p-2">
          <textarea
            ref={inputRef}
            value={draft}
            rows={1}
            maxLength={8000}
            disabled={chat.status !== "ready"}
            onChange={(e) => {
              setDraft(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Escribe tu mensaje…"
            aria-label="Escribe tu mensaje"
            className="min-h-[40px] w-full resize-none bg-transparent px-2 py-2 text-[15px] leading-relaxed outline-none placeholder:text-subtle"
          />
          {chat.busy ? (
            <button type="button" onClick={chat.stop} disabled={chat.live?.stopping} className="glass-pill h-10 shrink-0 rounded-full px-4 text-sm disabled:opacity-50" aria-label="Detener respuesta">
              Detener
            </button>
          ) : (
            <button type="submit" disabled={!draft.trim() || chat.status !== "ready"} className="glass-pill h-10 shrink-0 rounded-full px-4 text-sm disabled:opacity-50" aria-label="Enviar mensaje">
              Enviar
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function Notice({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="flex flex-col items-center gap-3 p-6 text-center" role="alert">
      <p className="text-sm text-muted">{text}</p>
      <button ref={ref} type="button" onClick={onAction} className="glass-pill rounded-full px-5 py-2 text-sm">
        {action}
      </button>
    </div>
  );
}
