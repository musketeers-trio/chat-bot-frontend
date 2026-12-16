"use client";

import { useEffect, useRef, useState } from "react";
import { Character, type BotState } from "../character/Character";
import { IconChat, IconMic, IconStop, IconX } from "../icons";
import { listen, sayFiller, speak, speechSupport } from "@/lib/speech";
import { getSettings } from "@/lib/settings";
import { WakeLens } from "./WakeLens";
import { LightBars } from "../LightBars";

type Props = {
  /** Sends a turn and resolves with the reply text (null on error/abort). */
  send: (text: string) => Promise<string | null>;
  onClose: () => void;
  suggestions: string[];
  /** Opened by "Hola Maker": play the wake-up entrance and greet first */
  greet?: boolean;
};

const GREETING: Record<string, string> = {
  cercano: "¡Hola! Aquí estoy. ¿En qué te ayudo?",
  profesional: "Hola, aquí estoy. ¿En qué puedo ayudarte?",
  divertido: "¡Holaaa! ¡Me llamaste! ¿Qué hacemos hoy?",
  calmado: "Hola… aquí estoy. Cuéntame, ¿en qué te ayudo?",
};

const STATUS: Record<BotState, string> = {
  idle: "Toca el micrófono para hablar",
  listening: "Te escucho…",
  thinking: "Pensando…",
  speaking: "Maker está hablando",
};

/**
 * Hands-free loop: listen → send → speak the reply → listen again.
 * Tapping the mic interrupts at any point.
 */
export function VoiceMode({ send, onClose, suggestions, greet: greetProp = false }: Props) {
  // fixed for the lifetime of this voice session
  const [greet] = useState(greetProp);
  const [phase, setPhase] = useState<BotState>("idle");
  const [heard, setHeard] = useState("");
  const [said, setSaid] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [supported] = useState(() => speechSupport().listen);

  const cancelRef = useRef<() => void>(() => {});
  const alive = useRef(true);

  // listen ⇄ respond call each other; keep the latest versions in a ref so the
  // async loop never runs stale closures.
  const actions = useRef<{ listen: () => void; respond: (text: string) => Promise<void> }>({
    listen: () => {},
    respond: async () => {},
  });

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
    actions.current = {
      listen() {
        if (!supported) return;
        setError(null);
        setHeard("");
        setPhase("listening");
        const l = listen({ onInterim: setHeard });
        cancelRef.current = l.abort;
        l.promise
          .then((text) => {
            if (!alive.current) return;
            if (text) actions.current.respond(text);
            else setPhase("idle");
          })
          .catch((e: Error) => {
            if (!alive.current) return;
            setPhase("idle");
            setError(
              e.message === "not-allowed"
                ? "Necesito permiso para usar el micrófono."
                : "No pude escucharte. Inténtalo de nuevo.",
            );
          });
      },
      async respond(text) {
        setHeard(text);
        setSaid("");
        setPhase("thinking");
        // hum like a person while the answer arrives
        const filler = sayFiller();
        cancelRef.current = filler.cancel;
        const reply = await send(text);
        await filler.promise;
        if (!alive.current) return;
        if (!reply) return setPhase("idle");
        setPhase("speaking");
        // caption follows the voice word by word
        const words = reply.split(/\s+/);
        const s = speak(reply, {
          onProgress: (f) => setSaid(words.slice(0, Math.max(1, Math.ceil(f * words.length))).join(" ")),
        });
        cancelRef.current = s.cancel;
        await s.promise;
        if (!alive.current) return;
        if (supported) actions.current.listen();
        else setPhase("idle");
      },
    };
  });

  // Start listening as soon as the mode opens; clean everything on close
  useEffect(() => {
    alive.current = true;
    let t: ReturnType<typeof setTimeout>;
    if (greet) {
      // wake-up entrance, then say hi, then listen
      t = setTimeout(() => {
        const { tone, userName } = getSettings();
        const hi = userName ? GREETING[tone].replace(/^(¡?Hola+)([!…,]?)/, `$1, ${userName}$2`) : GREETING[tone];
        setPhase("speaking");
        const words = hi.split(" ");
        const s = speak(hi, {
          onProgress: (f) => setSaid(words.slice(0, Math.max(1, Math.ceil(f * words.length))).join(" ")),
        });
        cancelRef.current = s.cancel;
        s.promise.then(() => alive.current && actions.current.listen());
      }, 1200);
    } else {
      t = setTimeout(() => actions.current.listen(), 450);
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      alive.current = false;
      clearTimeout(t);
      cancelRef.current();
      window.removeEventListener("keydown", onKey);
    };
  }, [greet]);

  const toggleMic = () => {
    if (phase === "idle") return actions.current.listen();
    cancelRef.current();
    setPhase("idle");
  };

  const caption = phase === "speaking" || (phase === "idle" && said) ? said : heard;

  return (
    <div
      className="voice-stage scale-in fixed inset-0 z-50 flex flex-col items-center overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Modo voz"
    >

      <LightBars mood={phase} />
      <header className="relative z-10 flex w-full max-w-3xl items-center justify-between p-4">
        <span />
        <button
          onClick={onClose}
          className="glass glass-hover grid size-10 place-items-center rounded-full text-muted hover:text-fg"
          aria-label="Cerrar modo voz"
        >
          <IconX />
        </button>
      </header>

      <div className="relative z-10 flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-8 px-6 text-center">
        <div className="relative origin-center scale-[0.78] sm:scale-100">
          {greet && <WakeLens />}
          <Character
            className={greet ? "orb--wake" : ""}
            state={phase}
            size={240} mood={phase === "idle" && said ? "happy" : "neutral"} onClick={toggleMic} label="Maker. Toca para hablar o interrumpir" />
        </div>

        <div className="min-h-[7.5rem] space-y-3" aria-live="polite">
          <p className="text-sm font-medium tracking-wide text-[var(--accent)]">{STATUS[phase]}</p>
          {caption ? (
            <p
              key={phase === "speaking" ? "said" : "heard"}
              className={`fade-up mx-auto max-w-xl text-balance ${
                phase === "speaking" || said === caption
                  ? "text-lg leading-relaxed text-fg sm:text-xl"
                  : "text-2xl font-medium tracking-tight text-fg sm:text-3xl"
              }`}
            >
              {caption}
            </p>
          ) : (
            <p className="text-2xl font-medium tracking-tight text-subtle sm:text-3xl">
              {supported ? "¿En qué te ayudo?" : "Tu navegador no reconoce voz"}
            </p>
          )}
          {!supported && (
            <p className="text-sm text-muted">Usa Chrome, Edge o Safari para hablar. Mientras, elige una sugerencia y te respondo en voz alta.</p>
          )}
          {error && <p className="text-sm text-[var(--danger)]">{error}</p>}
        </div>
      </div>

      {phase === "idle" && (
        <div className="fade-up relative z-10 mb-6 flex max-w-2xl flex-wrap justify-center gap-2 px-6">
          <span className="w-full pb-1 text-xs text-subtle">Prueba a decir</span>
          {suggestions.slice(0, 3).map((s) => (
            <button
              key={s}
              onClick={() => actions.current.respond(s)}
              className="glass glass-hover rounded-full px-4 py-2 text-sm text-muted hover:text-fg"
            >
              “{s}”
            </button>
          ))}
        </div>
      )}

      <footer className="relative z-10 flex items-center gap-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <button
          onClick={onClose}
          className="glass glass-hover grid size-12 place-items-center rounded-full text-muted hover:text-fg"
          aria-label="Volver al chat"
          title="Volver al chat"
        >
          <IconChat />
        </button>
        <button
          onClick={toggleMic}
          disabled={!supported && phase === "idle"}
          className={`relative grid size-18 place-items-center rounded-full text-white transition active:scale-95 disabled:opacity-40 ${
            phase === "idle"
              ? "glass-pill"
              : "bg-[var(--danger)] shadow-[inset_0_1px_1px_rgba(255,255,255,.6),0_10px_30px_-8px_var(--danger)]"
          }`}
          aria-label={phase === "idle" ? "Empezar a hablar" : "Detener"}
        >
          {phase === "listening" && (
            <span className="absolute inset-0 animate-ping rounded-full bg-[var(--danger)] opacity-30" />
          )}
          {phase === "idle" ? <IconMic size={26} /> : <IconStop size={22} />}
        </button>
        <span className="size-12" aria-hidden />
      </footer>
    </div>
  );
}
