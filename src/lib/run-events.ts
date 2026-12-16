/**
 * Pure helpers for the backend's run event stream (chat-bot repo, docs/frontend-integration.md §5).
 *
 * No React, no fetch and no `@/` imports, so it runs under `node --test` as is.
 * Wire format: SSE with snake_case payloads (`step_index`, `call_id`, `input_hash`).
 */

export type RunEvent = { id: number; event: string; data: Record<string, unknown> };

/* ---------- SSE parsing ---------- */

/**
 * Splits a growing SSE buffer into complete events. Comments (`: ping`), `retry:` lines and
 * blocks without an `event:` are dropped. A block with unparseable data is skipped, never thrown.
 */
export function parseSse(buffer: string): { events: RunEvent[]; rest: string } {
  const blocks = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: RunEvent[] = [];
  for (const block of blocks) {
    let id = NaN;
    let event = "";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue;
      const i = line.indexOf(":");
      const name = i < 0 ? line : line.slice(0, i);
      const value = i < 0 ? "" : line.slice(i + 1).replace(/^ /, "");
      if (name === "id") id = Number(value);
      else if (name === "event") event = value;
      else if (name === "data") data.push(value);
    }
    if (!event) continue;
    try {
      const parsed = JSON.parse(data.join("\n") || "{}") as unknown;
      events.push({ id, event, data: parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {} });
    } catch {
      /* a malformed block must not break the stream */
    }
  }
  return { events, rest };
}

/* ---------- Errors in human words ---------- */

export type RunError = { code: string; message: string; details?: Record<string, unknown> };

export type HumanError = {
  text: string;
  /** The company's side (its key, its provider, its limits): not something the person can fix. */
  companySide: boolean;
  retryable: boolean;
};

const LIMIT_TEXT: Record<string, string> = {
  max_steps: "La respuesta necesitó demasiados pasos y se detuvo.",
  timeout: "La respuesta tardó demasiado y se detuvo.",
  token_budget: "La respuesta superó el límite de uso permitido y se detuvo.",
};

export function humanError(error: RunError | null | undefined): HumanError {
  const code = error?.code ?? "INTERNAL_ERROR";
  switch (code) {
    case "LLM_KEY_INVALID":
      return {
        text: "El asistente de esta empresa está mal configurado: el proveedor de IA rechazó su clave. Avisa al administrador de la empresa.",
        companySide: true,
        retryable: false,
      };
    case "LLM_NOT_CONFIGURED":
      return {
        text: "La empresa todavía no conectó un proveedor de IA. Avisa al administrador para que lo configure.",
        companySide: true,
        retryable: false,
      };
    case "RUN_LIMIT_EXCEEDED": {
      const limit = typeof error?.details?.limit === "string" ? error.details.limit : "";
      return {
        text: `${LIMIT_TEXT[limit] ?? "La respuesta superó un límite de la empresa y se detuvo."} Intenta con una pregunta más corta o avisa al administrador.`,
        companySide: true,
        retryable: true,
      };
    }
    case "LLM_QUOTA_EXCEEDED":
      return { text: "El asistente está ocupado en este momento. Inténtalo de nuevo en un momento.", companySide: false, retryable: true };
    case "LLM_PROVIDER_UNAVAILABLE":
      return { text: "El proveedor de IA no responde ahora mismo. Inténtalo de nuevo.", companySide: false, retryable: true };
    default:
      return { text: "Algo salió mal al responder. Inténtalo de nuevo.", companySide: false, retryable: true };
  }
}

/* ---------- Run view state ---------- */

export type ToolLine = {
  callId: string;
  skill: string;
  state: "running" | "waiting" | "done" | "error" | "skipped";
  /** Error code only (never arguments), for the status line. */
  errorCode?: string;
};

export type PendingApproval = {
  callId: string;
  skill: string;
  /** Exactly what the person is asked to confirm. */
  arguments: Record<string, unknown>;
  /** Echoed back when deciding: it binds the decision to these arguments. */
  inputHash: string;
  /** The decision is on its way to the backend. */
  deciding: boolean;
};

export type RunStatus = "running" | "requires_action" | "completed" | "failed" | "cancelled";

export type RunView = {
  status: RunStatus;
  /** Text by step, so a re-emitted step does not double its text. */
  steps: Record<number, string>;
  /** Steps that started again: the text re-sent so far, compared with what is already shown. */
  replay: Record<number, string>;
  tools: ToolLine[];
  approval: PendingApproval | null;
  error: RunError | null;
  lastEventId: number;
  /** `done` was seen. Nothing after it is applied. */
  done: boolean;
};

export const initialRunView = (): RunView => ({
  status: "running",
  steps: {},
  replay: {},
  tools: [],
  approval: null,
  error: null,
  lastEventId: 0,
  done: false,
});

export const runText = (view: RunView): string =>
  Object.keys(view.steps)
    .map(Number)
    .sort((a, b) => a - b)
    .map((k) => view.steps[k])
    .join("");

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown, fallback = 0): number => (typeof v === "number" ? v : fallback);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function upsertTool(tools: ToolLine[], callId: string, patch: Partial<ToolLine>): ToolLine[] {
  const i = tools.findIndex((t) => t.callId === callId);
  if (i < 0) return [...tools, { callId, skill: "", state: "running", ...patch }];
  return tools.map((t, j) => (j === i ? { ...t, ...patch } : t));
}

/** The decision was accepted by the backend: the run goes on, so the card goes away. */
export function approvalDecided(view: RunView, callId: string): RunView {
  if (view.approval?.callId !== callId) return view;
  return {
    ...view,
    approval: null,
    status: view.status === "requires_action" ? "running" : view.status,
    tools: upsertTool(view.tools, callId, { state: "running" }),
  };
}

/** The person's decision is on its way (or failed and goes back to waiting). */
export function setDeciding(view: RunView, deciding: boolean): RunView {
  return view.approval ? { ...view, approval: { ...view.approval, deciding } } : view;
}

/**
 * Applies one event. Idempotent for replays: an event whose id is not greater than the last one
 * applied is ignored (reconnects and `Last-Event-ID` overlap), and a step that starts again
 * (a retried turn re-emits its deltas under new ids) does not double its text: re-sent text that
 * matches what is shown is absorbed, and only what goes beyond it is appended. If the step
 * starts again but sends new text instead of repeating, that text is a continuation.
 * Unknown event names are ignored, as the contract asks.
 */
export function applyRunEvent(view: RunView, ev: RunEvent): RunView {
  if (view.done) return view;
  if (Number.isFinite(ev.id)) {
    if (ev.id <= view.lastEventId) return view;
  }
  const next: RunView = { ...view, lastEventId: Number.isFinite(ev.id) ? ev.id : view.lastEventId };
  const d = ev.data;

  switch (ev.event) {
    case "run.step.started": {
      const step = num(d.step_index);
      return step in next.steps && next.steps[step] ? { ...next, replay: { ...next.replay, [step]: "" } } : next;
    }
    case "message.delta": {
      const step = num(d.step_index);
      const text = str(d.text);
      const shown = next.steps[step] ?? "";
      const replayed = next.replay[step];
      if (replayed === undefined) return { ...next, steps: { ...next.steps, [step]: shown + text } };
      const candidate = replayed + text;
      const { [step]: _drop, ...others } = next.replay;
      void _drop;
      if (shown.startsWith(candidate)) return { ...next, replay: { ...next.replay, [step]: candidate } }; // still repeating
      if (candidate.startsWith(shown)) return { ...next, replay: others, steps: { ...next.steps, [step]: candidate } }; // repeated it all and went beyond
      if (replayed === "") return { ...next, replay: others, steps: { ...next.steps, [step]: shown + text } }; // new text, not a repeat
      return { ...next, replay: others, steps: { ...next.steps, [step]: candidate } }; // the retry said something else
    }
    case "tool_call.ready":
      return { ...next, tools: upsertTool(next.tools, str(d.call_id), { skill: str(d.skill), state: "running" }) };
    case "run.requires_action": {
      const callId = str(d.call_id);
      const skill = str(d.skill);
      return {
        ...next,
        status: "requires_action",
        tools: upsertTool(next.tools, callId, { skill, state: "waiting" }),
        approval: { callId, skill, arguments: obj(d.arguments), inputHash: str(d.input_hash), deciding: false },
      };
    }
    case "tool.result": {
      const callId = str(d.call_id);
      return resume({ ...next, tools: upsertTool(next.tools, callId, { state: "done" }) }, callId);
    }
    case "tool.error": {
      const callId = str(d.call_id);
      return resume({ ...next, tools: upsertTool(next.tools, callId, { state: "error", errorCode: str(obj(d.error).code) || undefined }) }, callId);
    }
    case "error": {
      const e = obj(d.error);
      return { ...next, error: { code: str(e.code) || "INTERNAL_ERROR", message: str(e.message), details: obj(e.details) } };
    }
    case "run.completed":
      return { ...next, status: "completed", approval: null };
    case "run.failed":
      return { ...next, status: "failed", approval: null, error: next.error ?? { code: "INTERNAL_ERROR", message: "" } };
    case "run.cancelled":
      return { ...next, status: "cancelled", approval: null };
    case "done": {
      const s = str(d.status);
      const status: RunStatus = s === "completed" || s === "failed" || s === "cancelled" ? s : next.status === "running" ? "completed" : next.status;
      return { ...next, status, approval: null, done: true, error: status === "failed" ? (next.error ?? { code: "INTERNAL_ERROR", message: "" }) : next.error };
    }
    default:
      return next;
  }
}

/** A result for the call that was waiting means the run went on: the card goes away. */
function resume(view: RunView, callId: string): RunView {
  if (view.approval?.callId !== callId) return view;
  return { ...view, approval: null, status: view.status === "requires_action" ? "running" : view.status };
}

/* ---------- Tool status lines ---------- */

/** Skill slugs look like `create_service` or `crm__lookup`: show them as plain words. */
export function skillLabel(skill: string): string {
  const name = skill.split("__").pop() ?? skill;
  const words = name.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "una acción";
}

export function toolLineText(t: Pick<ToolLine, "skill" | "state">): string {
  const label = skillLabel(t.skill);
  switch (t.state) {
    case "running":
      return `Ejecutando: ${label}…`;
    case "waiting":
      return `Esperando tu confirmación: ${label}`;
    case "done":
      return `Listo: ${label}`;
    case "error":
      return `No se pudo: ${label}`;
    case "skipped":
      return `No se ejecutó: ${label}`;
  }
}

/** The state a tool line keeps once the run is over: a call that never got its result did not run. */
export function settleTool(t: ToolLine, status: RunStatus): ToolLine["state"] {
  if (t.state === "waiting") return "skipped";
  if (t.state === "running") return status === "completed" ? "done" : "skipped";
  return t.state;
}
