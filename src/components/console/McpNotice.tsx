"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { listSkills, type Skill } from "@/lib/skills";

const DISMISSED = "cb.mcp-notice.dismissed";
const EVERY_MS = 60_000;

/** Each tool at its version: a tool that changes again shows up again even if it was dismissed. */
const stamp = (s: Skill) => `${s.slug}@${String(s.version)}`;

function readDismissed(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

function saveDismissed(stamps: Set<string>) {
  try {
    window.localStorage.setItem(DISMISSED, JSON.stringify([...stamps].slice(-200)));
  } catch {
    // Without storage the notice simply shows again next time.
  }
}

/**
 * "Found new tools on your MCP server, switch them on in Musk." Musk reads the company's MCP
 * servers on its own when someone talks to the assistant; new or changed tools arrive switched
 * off, and this tells the company. Musk never switches them on by itself.
 */
export function McpNotice({ reviewHref, onReview, className = "" }: { reviewHref?: string; onReview?: () => void; className?: string }) {
  const [pending, setPending] = useState<Skill[]>([]);

  const check = useCallback(async () => {
    const r = await listSkills();
    if (!r.ok) return;
    const dismissed = readDismissed();
    setPending(r.data.filter((s) => s.mcp !== null && !s.enabled && !dismissed.has(stamp(s))));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the tools live on the server; this reads them now and every minute
    void check();
    const t = window.setInterval(() => void check(), EVERY_MS);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [check]);

  if (pending.length === 0) return null;
  const servers = [...new Set(pending.map((s) => s.slug.split("__")[0]))];
  const dismiss = () => {
    const dismissed = readDismissed();
    for (const s of pending) dismissed.add(stamp(s));
    saveDismissed(dismissed);
    setPending([]);
  };

  return (
    <div role="status" className={`glass rounded-2xl border border-line px-4 py-3 text-sm ${className}`}>
      <p className="font-medium">
        Encontré {pending.length === 1 ? "una herramienta nueva" : `${String(pending.length)} herramientas nuevas`} en tu servidor MCP {servers.map((s) => `«${s}»`).join(", ")}
      </p>
      <p className="mt-1 text-muted">
        {pending.map((s) => (
          <code key={s.id} className="secret mr-1.5">
            {s.slug}
          </code>
        ))}
        — {pending.length === 1 ? "está apagada" : "están apagadas"}. Actívala{pending.length === 1 ? "" : "s"} en Musk para que el asistente pueda usarla{pending.length === 1 ? "" : "s"}.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {onReview ? (
          <button className="cbtn cbtn--primary !h-8" onClick={onReview}>
            Revisar y activar
          </button>
        ) : (
          reviewHref && (
            <Link className="cbtn cbtn--primary !h-8" href={reviewHref}>
              Revisar y activar
            </Link>
          )
        )}
        <button className="cbtn !h-8" onClick={dismiss}>
          Ahora no
        </button>
      </div>
    </div>
  );
}
