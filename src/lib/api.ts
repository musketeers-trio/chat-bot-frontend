/**
 * Chat API client.
 *
 * Follows the backend's API standard (chat-bot repo, docs/adr/0009):
 * routes under /api/v1, success `{ data, meta }`, error `{ error, meta }`.
 *
 * While the backend is in progress, NEXT_PUBLIC_API_URL is unset and replies
 * come from a local mock. The endpoint path below is a placeholder to agree
 * with the backend team.
 */

export type Meta = { request_id: string | null; [key: string]: unknown };
export type ApiSuccess<T> = { data: T; meta: Meta };
export type ApiFailure = { error: { code: string; message: string }; meta: Meta };

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type ChatReply = {
  reply: string;
  /** Follow-up questions the UI shows as chips */
  suggestions: string[];
};

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const API_URL = process.env.NEXT_PUBLIC_API_URL;
// TODO(backend): confirm path and payload with the backend team.
const CHAT_PATH = "/api/v1/chat/messages";
// When "1", chat goes through this app's /api/chat route, which holds the backend key on the server.
const VIA_BFF = process.env.NEXT_PUBLIC_CHAT_VIA_BFF === "1";
const BACKEND_CONV_KEY = "cb.backend-conversations.v1";

function backendConversationId(id: string): string | undefined {
  try {
    return (JSON.parse(localStorage.getItem(BACKEND_CONV_KEY) ?? "{}") as Record<string, string>)[id];
  } catch {
    return undefined;
  }
}

function rememberBackendConversation(id: string, backendId: string) {
  try {
    const map = JSON.parse(localStorage.getItem(BACKEND_CONV_KEY) ?? "{}") as Record<string, string>;
    map[id] = backendId;
    localStorage.setItem(BACKEND_CONV_KEY, JSON.stringify(map));
  } catch {}
}

async function sendViaBff(
  input: { conversationId: string; message: string },
  signal?: AbortSignal,
): Promise<ChatReply> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      message: input.message,
      backend_conversation_id: backendConversationId(input.conversationId),
    }),
    signal,
  });
  const body = (await res.json().catch(() => null)) as
    | (ApiSuccess<ChatReply & { backend_conversation_id?: string }>)
    | ApiFailure
    | null;
  if (!res.ok || !body || "error" in body) {
    const err = body && "error" in body ? body.error : null;
    throw new ApiError(err?.code ?? `http_${res.status}`, err?.message ?? "No pude conectar con el asistente.");
  }
  if (body.data.backend_conversation_id) rememberBackendConversation(input.conversationId, body.data.backend_conversation_id);
  return { reply: body.data.reply, suggestions: body.data.suggestions ?? [] };
}

export type Tone = "cercano" | "profesional" | "divertido" | "calmado";

export async function sendMessage(
  input: { conversationId: string; message: string; history: ChatTurn[]; tone: Tone; userName?: string },
  signal?: AbortSignal,
): Promise<ChatReply> {
  if (VIA_BFF) return sendViaBff(input, signal);
  if (!API_URL) return mockReply(input.message, input.tone, input.userName ?? "", signal);

  const res = await fetch(`${API_URL}${CHAT_PATH}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      conversation_id: input.conversationId,
      message: input.message,
      history: input.history,
      tone: input.tone, // desired speaking style, for the assistant's prompt
      user_name: input.userName || undefined, // how to address the user (TODO: confirm field with backend)
    }),
    signal,
  });
  const body = (await res.json().catch(() => null)) as ApiSuccess<ChatReply> | ApiFailure | null;
  if (!res.ok || !body || "error" in body) {
    const err = body && "error" in body ? body.error : null;
    throw new ApiError(err?.code ?? `http_${res.status}`, err?.message ?? "No pude conectar con el asistente.");
  }
  return { reply: body.data.reply, suggestions: body.data.suggestions ?? [] };
}

/* ---------- Mock (prototype only) ---------- */

const MOCKS: { match: RegExp; reply: string; suggestions: string[] }[] = [
  {
    match: /hola|buen[oa]s|hey/i,
    reply:
      "¡Hola! Qué bueno verte por aquí. Soy tu asistente: puedo responder preguntas, ayudarte a redactar algo o explicarte un tema paso a paso. ¿Por dónde empezamos?",
    suggestions: ["¿Qué puedes hacer?", "Ayúdame a escribir un correo", "Explícame algo en 3 pasos"],
  },
  {
    match: /qué puedes|que puedes|ayuda|funciones/i,
    reply:
      "Puedo conversar contigo por texto o por voz, resumir información, darte ideas y explicarte temas de forma sencilla. Además guardo nuestras conversaciones para que puedas retomarlas cuando quieras.",
    suggestions: ["Dame una idea creativa", "Resume un texto por mí", "¿Cómo guardas el historial?"],
  },
  {
    match: /correo|email|mail|escrib/i,
    reply:
      "Claro. Para un correo efectivo: 1) un asunto claro y corto, 2) una primera línea que diga qué necesitas, 3) el contexto mínimo, y 4) un cierre con la acción siguiente. Si me dices a quién va y qué quieres lograr, te lo redacto.",
    suggestions: ["Es para pedir una reunión", "Hazlo más formal", "Hazlo más corto"],
  },
  {
    match: /idea|creativ/i,
    reply:
      "Aquí va una: un mini reto de 7 días donde cada día aprendes una cosa nueva en solo 10 minutos y la compartes con alguien. Pequeño, constante y fácil de mantener.",
    suggestions: ["Dame otra idea", "Hazlo para un equipo", "¿Qué aprendo el día 1?"],
  },
  {
    match: /resum/i,
    reply:
      "Con gusto. Pega el texto que quieres resumir y dime si lo prefieres en una frase, en tres puntos clave o en un párrafo corto.",
    suggestions: ["En tres puntos clave", "En una sola frase", "Para un niño de 10 años"],
  },
];

const FALLBACK = {
  reply:
    "Buena pregunta. Ahora mismo soy un prototipo y respondo con ejemplos, pero cuando el equipo conecte el backend te daré una respuesta real. Mientras tanto, prueba a hablarme por voz o elige una de las sugerencias.",
  suggestions: ["¿Qué puedes hacer?", "Dame una idea creativa", "Ayúdame a escribir un correo"],
};

// How each style opens and closes a reply (mock only; the real model gets `tone`)
const TONE_WRAP: Record<Tone, (r: string, n: string) => string> = {
  cercano: (r, n) => {
    if (!n) return r;
    const bang = r.startsWith("¡");
    const rest = bang ? r.slice(1) : r;
    return `${bang ? "¡" : ""}${n}, ${rest.charAt(0).toLowerCase()}${rest.slice(1)}`;
  },
  profesional: (r) => r.replace(/^¡?[^.!?]*[!.]\s*/, "").replace(/^./, (c) => c.toUpperCase()),
  divertido: (r, n) => `¡Uy${n ? `, ${n}` : ""}, me encanta esta! ${r} 😄`,
  calmado: (r, n) => `Tranquilo${n ? `, ${n}` : ""}, vamos paso a paso. ${r}`,
};

function mockReply(message: string, tone: Tone, userName: string, signal?: AbortSignal): Promise<ChatReply> {
  const hit = MOCKS.find((m) => m.match.test(message)) ?? FALLBACK;
  const reply = TONE_WRAP[tone](hit.reply, userName);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve({ reply, suggestions: hit.suggestions }), 700 + Math.random() * 700);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });
}

/** Base URL the company's own app must call. Empty until the backend URL is configured. */
export const apiBaseUrl = () => (API_URL ? `${API_URL}/api/v1` : "https://api.tu-dominio.com/api/v1");
export const apiIsLive = () => Boolean(API_URL);

// TODO(backend): confirm the health route.
const HEALTH_PATH = "/api/v1/health";

/** Pings the backend. Without NEXT_PUBLIC_API_URL it is simulated so the flow can be designed. */
export async function testConnection(signal?: AbortSignal): Promise<{ ok: boolean; simulated: boolean; ms: number }> {
  const t0 = performance.now();
  if (!API_URL) {
    await new Promise((r) => setTimeout(r, 900));
    return { ok: true, simulated: true, ms: Math.round(performance.now() - t0) };
  }
  try {
    const res = await fetch(`${API_URL}${HEALTH_PATH}`, { signal, headers: { Accept: "application/json" } });
    return { ok: res.ok, simulated: false, ms: Math.round(performance.now() - t0) };
  } catch {
    return { ok: false, simulated: false, ms: Math.round(performance.now() - t0) };
  }
}
