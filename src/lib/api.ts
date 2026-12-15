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

/**
 * A file sent with the message. Images go as a JPEG data URL; plain-text files as text.
 * TODO(backend): PDF, Word, Excel and PowerPoint need an upload endpoint (multipart) that
 * returns a file id to send here instead; today only their name, type and size travel.
 */
export type ChatFile = { name: string; type: string; size: number; kind: "image" | "doc"; data?: string; text?: string };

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

export type Tone = "cercano" | "profesional" | "divertido" | "calmado";

export async function sendMessage(
  input: { conversationId: string; message: string; history: ChatTurn[]; tone: Tone; userName?: string; files?: ChatFile[] },
  signal?: AbortSignal,
): Promise<ChatReply> {
  if (!API_URL) return mockReply(input.message, input.tone, input.userName ?? "", signal, input.files);

  const res = await fetch(`${API_URL}${CHAT_PATH}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      conversation_id: input.conversationId,
      message: input.message,
      history: input.history,
      tone: input.tone, // desired speaking style, for the assistant's prompt
      user_name: input.userName || undefined, // how to address the user (TODO: confirm field with backend)
      attachments: input.files?.length ? input.files : undefined, // TODO(backend): confirm field and limits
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

/** What the prototype says about the files it got (it can't read them without the backend). */
function filesNote(files: ChatFile[]) {
  const imgs = files.filter((f) => f.kind === "image");
  const docs = files.filter((f) => f.kind === "doc");
  const parts: string[] = [];
  if (imgs.length) parts.push(imgs.length === 1 ? `tu imagen «${imgs[0].name}»` : `tus ${imgs.length} imágenes`);
  if (docs.length) parts.push(docs.length === 1 ? `«${docs[0].name}»` : `${docs.length} documentos`);
  const read = docs.find((d) => d.text);
  const words = read?.text ? read.text.trim().split(/\s+/).filter(Boolean).length : 0;
  return (
    `Recibí ${parts.join(" y ")}.` +
    (read ? ` Leí «${read.name}»: tiene unas ${words} palabras.` : "") +
    " Cuando el backend esté conectado podré analizarlos y responder sobre su contenido."
  );
}

function mockReply(message: string, tone: Tone, userName: string, signal?: AbortSignal, files?: ChatFile[]): Promise<ChatReply> {
  const hit = MOCKS.find((m) => m.match.test(message)) ?? FALLBACK;
  const base = files?.length
    ? `${filesNote(files)}${message.trim() ? ` Sobre lo que me pides: ${hit === FALLBACK ? "en cuanto pueda leerlos te respondo con detalle." : hit.reply}` : " ¿Qué quieres que haga con ellos?"}`
    : hit.reply;
  const reply = TONE_WRAP[tone](base, userName);
  return new Promise((resolve, reject) => {
    const sugg = files?.length ? ["Resúmelo en 3 puntos", "¿Qué ves en la imagen?", "Sácame las ideas clave"] : hit.suggestions;
    const t = setTimeout(() => resolve({ reply, suggestions: sugg }), 700 + Math.random() * 700);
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
