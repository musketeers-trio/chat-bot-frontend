"use client";

/**
 * "Seguimiento": what happens to each person who talks to an assistant (what they write, answers
 * that failed, skills that did not respond, dropped connections). Everything goes through
 * /api/backend/activity. The backend decides who sees what: the Maker team every company, a company
 * only itself. Contract: chat-bot repo, docs/api-reference.md ("Activity log").
 *
 * The backend says to ignore fields and `kind` values it adds later, so an unknown kind is shown
 * with a neutral label instead of being dropped.
 */

import { useEffect, useState } from "react";
import type { Outcome } from "./users";

export type ActivitySeverity = "info" | "warn" | "error";

export type ActivityEvent = {
  id: string;
  at: number;
  kind: string;
  severity: ActivitySeverity;
  /** The company's id. Conversations from the console's own chat belong to no company. */
  companyId: string;
  conversationId: string | null;
  runId: string | null;
  /** The company's own id for the person who is talking. */
  endUserId: string | null;
  code: string | null;
  detail: Record<string, unknown> | null;
  /** What the person wrote (a short preview), only on `message.received`. */
  text: string | null;
};

export type ActivityPage = { events: ActivityEvent[]; page: number; totalPages: number; total: number };

export type ActivityQuery = {
  /** Only the Maker team may name a company; a company always sees its own. */
  companyId?: string;
  endUserId?: string;
  problemsOnly?: boolean;
  page: number;
  perPage?: number;
};

type Wire = {
  id: string;
  at: string;
  kind: string;
  severity: string;
  tenant_id: string;
  conversation_id: string | null;
  run_id: string | null;
  end_user_id: string | null;
  code: string | null;
  detail: Record<string, unknown> | null;
  text: string | null;
};

type WireList = {
  data?: Wire[];
  meta?: { pagination?: { page: number; total: number; total_pages: number } };
  error?: { message?: string };
};

export const toEvent = (w: Wire): ActivityEvent => ({
  id: w.id,
  at: Date.parse(w.at),
  kind: w.kind,
  severity: w.severity === "warn" || w.severity === "error" ? w.severity : "info",
  companyId: w.tenant_id,
  conversationId: w.conversation_id ?? null,
  runId: w.run_id ?? null,
  endUserId: w.end_user_id ?? null,
  code: w.code ?? null,
  detail: w.detail ?? null,
  text: w.text ?? null,
});

/* ---------- how an event reads ---------- */

export const KIND_LABEL: Record<string, string> = {
  "message.received": "Escribió un mensaje",
  "run.completed": "El asistente respondió",
  "run.failed": "No se pudo responder",
  "run.cancelled": "Se canceló la respuesta",
  "run.requires_action": "Espera una confirmación",
  "skill.failed": "Una skill no respondió",
  "stream.disconnected": "Se cortó la conexión",
};

export const kindLabel = (kind: string): string => KIND_LABEL[kind] ?? "Otro evento";

const RUN_FAILED: Record<string, string> = {
  LLM_KEY_INVALID: "El proveedor de IA rechazó la key.",
  LLM_NOT_CONFIGURED: "El proveedor de IA no está configurado o no ofrece ese modelo.",
  LLM_QUOTA_EXCEEDED: "Se agotó la cuota o el saldo del proveedor de IA.",
  LLM_PROVIDER_UNAVAILABLE: "El proveedor de IA no estaba disponible.",
  RUN_LIMIT_EXCEEDED: "La respuesta superó un límite (pasos, tiempo o tokens).",
  INTERNAL_ERROR: "Falló algo interno de la plataforma.",
};

const SKILL_FAILED: Record<string, string> = {
  "skill.error.timeout": "no respondió a tiempo",
  "skill.error.http": "respondió con un error",
  "skill.error.auth_required": "pidió que la persona vuelva a iniciar sesión",
  "skill.error.not_allowed": "no está permitida para este asistente",
  "skill.error.retry_cap_exceeded": "falló demasiadas veces y se dejó de intentar",
};

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** One sentence that says what happened and, when it is known, who has to act. Plain text. */
export function describeEvent(e: ActivityEvent): string | null {
  const skill = str(e.detail?.skill);
  switch (e.kind) {
    case "run.failed": {
      const why = (e.code && RUN_FAILED[e.code]) || (e.code ? `Código ${e.code}.` : "");
      const who = e.detail?.fault === "tenant" ? " Lo resuelve la empresa." : e.detail?.fault === "platform" ? " Lo resuelve el equipo de Maker." : "";
      return `${why}${who}`.trim() || null;
    }
    case "skill.failed": {
      const name = skill ? `La skill ${skill}` : "Una skill";
      const how = (e.code && SKILL_FAILED[e.code]) || (e.code ? `falló (${e.code})` : "falló");
      return `${name} ${how}. La respuesta pudo seguir sin ella.`;
    }
    case "run.requires_action":
      return skill ? `Espera que alguien confirme la acción de ${skill}.` : "Espera que alguien confirme una acción.";
    case "stream.disconnected":
      return "La conexión se cerró antes de terminar de recibir la respuesta. La respuesta sigue su curso.";
    default:
      return null;
  }
}

/* ---------- reading it ---------- */

function explain(status: number): string {
  if (status === 401) return "Tu sesión expiró. Inicia sesión de nuevo.";
  if (status === 404) return "El seguimiento todavía no está disponible en el servidor.";
  if (status === 422) return "Revisa los filtros: alguno no es válido.";
  return "No pudimos cargar el seguimiento. Inténtalo de nuevo.";
}

export async function fetchActivity(query: ActivityQuery, signal?: AbortSignal): Promise<Outcome<ActivityPage>> {
  const params = new URLSearchParams();
  if (query.companyId) params.set("company_id", query.companyId);
  const person = query.endUserId?.trim();
  if (person) params.set("end_user_id", person);
  if (query.problemsOnly) params.set("severity", "warn,error");
  params.set("page", String(query.page));
  params.set("per_page", String(query.perPage ?? 20));
  try {
    const res = await fetch(`/api/backend/activity?${params.toString()}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      ...(signal ? { signal } : {}),
    });
    const json = (await res.json().catch(() => null)) as WireList | null;
    if (!res.ok || !json || json.error || !Array.isArray(json.data)) return { ok: false, message: explain(res.status) };
    const p = json.meta?.pagination;
    return {
      ok: true,
      data: {
        events: json.data.map(toEvent),
        page: p?.page ?? query.page,
        total: p?.total ?? json.data.length,
        totalPages: p?.total_pages ?? 1,
      },
    };
  } catch {
    // A request we cancelled ourselves is not an error to show.
    return { ok: false, message: signal?.aborted ? "" : "No pudimos conectar con el servidor. Inténtalo de nuevo." };
  }
}

/**
 * The list for the given filters, refreshed every `refreshMs` while the screen is open. While a
 * new page or filter loads the previous list stays on screen; `loading` says it is stale.
 */
export function useActivity(query: ActivityQuery, refreshMs = 20_000) {
  const { companyId, endUserId, problemsOnly, page, perPage } = query;
  const key = `${companyId ?? ""}|${endUserId ?? ""}|${problemsOnly ? 1 : 0}|${page}|${perPage ?? 20}`;
  const [result, setResult] = useState<{ key: string; list: ActivityPage | null; error: string } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetchActivity(
      { ...(companyId ? { companyId } : {}), ...(endUserId ? { endUserId } : {}), ...(problemsOnly ? { problemsOnly } : {}), page, ...(perPage ? { perPage } : {}) },
      controller.signal,
    ).then((r) => {
      if (controller.signal.aborted) return;
      // A failed refresh keeps the list it already had for these same filters.
      setResult((prev) => ({ key, list: r.ok ? r.data : prev?.key === key ? prev.list : null, error: r.ok ? "" : r.message }));
    });
    return () => controller.abort();
  }, [key, tick, companyId, endUserId, problemsOnly, page, perPage]);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs]);

  return {
    list: result?.list ?? null,
    error: result?.error ?? "",
    /** True until the first answer for the current filters arrives. */
    loading: result?.key !== key,
    refresh: () => setTick((n) => n + 1),
  };
}
