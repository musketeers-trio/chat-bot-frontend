"use client";

import { useRef, useState } from "react";
import { useLiquidGlass } from "@/lib/liquid-glass";
import { ACCEPT, fileExt, fileSize, MAX_FILES, readFile, type OutgoingFile } from "@/lib/attachments";
import { IconFile, IconPaperclip, IconSend, IconSparkle, IconStop, IconX } from "../icons";

type Props = {
  busy: boolean;
  onSend: (text: string, files: OutgoingFile[]) => void;
  onStop: () => void;
  onVoice: () => void;
  autoFocus?: boolean;
};

type Pending = { key: string; name: string; state: "reading" | "ready"; file?: OutgoingFile };

export function Composer({ busy, onSend, onStop, onVoice, autoFocus }: Props) {
  const [value, setValue] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useLiquidGlass(formRef, { bezel: 20, depth: 28, extra: "blur(12px) saturate(1.9) brightness(1.04)" });

  const ready = pending.filter((p) => p.state === "ready" && p.file).map((p) => p.file!);
  const reading = pending.some((p) => p.state === "reading");
  const canSend = (!!value.trim() || ready.length > 0) && !reading && !busy;

  const addFiles = (list: FileList | File[]) => {
    const files = Array.from(list);
    if (!files.length) return;
    setErr("");
    const room = MAX_FILES - pending.length;
    if (room <= 0) return setErr(`Puedes adjuntar hasta ${MAX_FILES} archivos por mensaje.`);
    if (files.length > room) setErr(`Solo agregué ${room}: el máximo es ${MAX_FILES} por mensaje.`);
    for (const f of files.slice(0, room)) {
      const key = `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 7)}`;
      setPending((l) => [...l, { key, name: f.name || "imagen", state: "reading" }]);
      readFile(f)
        .then((file) => setPending((l) => l.map((p) => (p.key === key ? { ...p, state: "ready", file } : p))))
        .catch((e: Error) => {
          setPending((l) => l.filter((p) => p.key !== key));
          setErr(e.message);
        });
    }
  };

  const submit = () => {
    if (!canSend) return;
    onSend(value, ready);
    setValue("");
    setPending([]);
    setErr("");
    if (ref.current) ref.current.style.height = "";
  };

  return (
    <div className="halo" data-busy={busy}>
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          addFiles(e.dataTransfer.files);
        }}
        data-drag={drag || undefined}
        className="composer glass group rounded-[28px] py-2 pr-2 pl-2 transition focus-within:shadow-[0_0_0_4px_color-mix(in_oklab,var(--accent)_14%,transparent),var(--glass-shadow)]"
      >
        {pending.length > 0 && (
          <ul className="attach" aria-label="Archivos adjuntos">
            {pending.map((p) => (
              <li key={p.key} className="attach__item" data-kind={p.file?.kind ?? "doc"} data-state={p.state}>
                {p.file?.kind === "image" && p.file.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.file.preview} alt={p.name} className="attach__img" />
                ) : (
                  <>
                    <span className="attach__icon" aria-hidden>
                      {p.state === "reading" ? <span className="attach__spin" /> : <IconFile size={18} />}
                    </span>
                    <span className="attach__meta">
                      <b title={p.name}>{p.name}</b>
                      <small>{p.file ? `${fileExt(p.name)} · ${fileSize(p.file.size)}` : "Preparando…"}</small>
                    </span>
                  </>
                )}
                <button type="button" className="attach__x" aria-label={`Quitar ${p.name}`} onClick={() => setPending((l) => l.filter((x) => x.key !== p.key))}>
                  <IconX size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {err && (
          <p className="attach__err" role="alert">
            {err}
          </p>
        )}
        <div className="flex items-end gap-1.5">
          <button
            type="button"
            className="composer__clip"
            onClick={() => fileRef.current?.click()}
            aria-label="Adjuntar imágenes o documentos"
            data-tip="Adjuntar imágenes o documentos"
            data-tip-pos="top"
          >
            <IconPaperclip size={19} />
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <IconSparkle size={16} className="mb-[15px] hidden shrink-0 text-[var(--accent)] sm:block" />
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
            onPaste={(e) => {
              const imgs = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
              if (imgs.length) {
                e.preventDefault();
                addFiles(imgs);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={pending.length ? "Cuéntame qué hago con esto…" : "Pregúntame lo que quieras…"}
            aria-label="Escribe tu mensaje"
            className="min-h-[44px] w-full flex-1 resize-none bg-transparent py-[11px] pl-1 text-[15px] leading-relaxed text-fg outline-none placeholder:text-subtle"
          />
          <div className="flex shrink-0 items-center gap-2 pb-0.5">
            <VoiceButton onClick={onVoice} />
            {busy ? (
              <button type="button" onClick={onStop} className="glass-pill grid size-10 place-items-center rounded-full active:scale-95" aria-label="Detener respuesta">
                <IconStop size={16} />
              </button>
            ) : (
              <button type="submit" disabled={!canSend} className="glass-pill grid size-10 place-items-center rounded-full active:scale-95" aria-label="Enviar">
                <IconSend />
              </button>
            )}
          </div>
        </div>
        {drag && (
          <div className="composer__drop" aria-hidden>
            <IconPaperclip size={18} /> Suelta aquí para adjuntar
          </div>
        )}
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
      className="voice-btn glass flex h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-fg transition hover:-translate-y-px active:scale-95 sm:pr-4"
      aria-label="Hablar con Maker por voz"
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
      <span className="relative hidden sm:inline">Voz</span>
    </button>
  );
}
