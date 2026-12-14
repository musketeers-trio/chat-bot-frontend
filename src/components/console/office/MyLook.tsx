"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { Look } from "@/lib/assistants";
import { Avatar } from "./Avatar";
import { LookEditor } from "./LookEditor";
import { Modal } from "./Modal";
import { canWebGL, useReducedMotion } from "./webgl";

const CharacterPreview = dynamic(() => import("./CharacterPreview"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-[13px] text-subtle">Armando…</div> });

/** How you look in the office. It is the person who walks around it, so it is chosen here and not with an assistant. */
export function MyLook({ look, initial, onSave, onClose }: { look: Look; initial: string; onSave: (l: Look) => void; onClose: () => void }) {
  const [l, setL] = useState<Look>(look);
  const reduced = useReducedMotion();
  const [gl] = useState(() => canWebGL());
  return (
    <Modal title="Mi personaje" subtitle="Así te ven tus asistentes cuando caminas por la oficina." onClose={onClose} wide labelId="me-title">
      <div className="grid gap-4 sm:grid-cols-[190px_minmax(0,1fr)]">
        <div className="sm:sticky sm:top-0 sm:self-start">
          <div className="h-[220px] overflow-hidden rounded-2xl border border-line bg-[var(--glass-solid)]" role="img" aria-label="Así te verás en la oficina">
            {gl ? <CharacterPreview look={l} initial="T" reduced={reduced} /> : <div className="grid h-full place-items-center"><Avatar look={l} initial={initial} size={120} /></div>}
          </div>
          <p className="mt-1.5 text-center text-[12.5px] text-subtle">{gl ? "Arrastra para girarte" : "Vista previa"}</p>
        </div>
        <LookEditor look={l} onChange={(p) => setL((x) => ({ ...x, ...p }))} />
      </div>
      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" className="cbtn" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="cbtn cbtn--primary glass-pill" onClick={() => onSave(l)}>
          Guardar mi personaje
        </button>
      </div>
    </Modal>
  );
}
