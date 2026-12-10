"use client";

import { useRef, useState } from "react";
import { IconSend, IconSparkle, IconStop } from "../icons";

type Props = {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onVoice: () => void;
  autoFocus?: boolean;
};

export function Composer({ busy, onSend, onStop, onVoice, autoFocus }: Props) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  const submit = () => {
    if (!value.trim() || busy) return;
    onSend(value);
    setValue("");
    if (ref.current) ref.current.style.height = "";
  };

  return (
    <div className="halo" data-busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="glass group rounded-[30px] p-2 transition focus-within:shadow-[0_0_0_4px_color-mix(in_oklab,var(--accent)_14%,transparent),var(--glass-shadow)]"
      >
        <div className="flex items-start gap-2 px-3 pt-2">
          <IconSparkle
            size={16}
            className="mt-1 shrink-0 text-[var(--accent)]"
          />
          <textarea
            ref={ref}
            value={value}
            autoFocus={autoFocus}
            rows={1}
            onChange={(e) => {
              setValue(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
            }}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder="Pregúntame lo que quieras…"
            aria-label="Escribe tu mensaje"
            className="min-h-[44px] w-full resize-none bg-transparent pt-0.5 text-[15px] leading-relaxed text-fg outline-none placeholder:text-subtle"
          />
        </div>
        <div className="flex items-center justify-end gap-2 px-1 pt-1">
          <div className="flex items-center gap-2">
            <VoiceButton onClick={onVoice} />
            {busy ? (
              <button
                type="button"
                onClick={onStop}
                className="glass-pill grid h-10 w-14 place-items-center rounded-full active:scale-95"
                aria-label="Detener respuesta"
              >
                <IconStop size={16} />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!value.trim()}
                className="glass-pill grid h-10 w-14 place-items-center rounded-full active:scale-95"
                aria-label="Enviar"
              >
                <IconSend />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}

/** Opens voice mode. Live equalizer bars say "talk to me" better than a mic glyph. */
function VoiceButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="voice-btn glass flex h-10 items-center gap-2 rounded-full pr-4 pl-3 text-sm font-medium text-fg transition hover:-translate-y-px active:scale-95"
      aria-label="Hablar con Musk por voz"
      data-tour="voice"
      title="Hablar por voz"
    >
      <span className="voice-bars" aria-hidden>
        {[0, 1, 2, 3, 4].map((i) => (
          <span
            key={i}
            style={{ animationDelay: `${[0.1, 0.35, 0, 0.25, 0.5][i]}s` }}
          />
        ))}
      </span>
      <span className="relative">Voz</span>
    </button>
  );
}
