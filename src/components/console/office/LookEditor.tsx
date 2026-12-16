"use client";

import { useState } from "react";
import { EYES, HAIRS, HAIR_STYLES, HATS, PANTS, SHIRTS, SHIRT_STYLES, SKINS, type Eyes, type Hat, type HairStyle, type Look, type ShirtStyle } from "@/lib/assistants";
import { Switch } from "../ui";

const SKIN_NAMES = ["Muy claro", "Claro", "Medio", "Oscuro", "Muy oscuro"];
const HAIR_NAMES = ["Negro", "Castaño", "Miel", "Rubio", "Pelirrojo", "Canoso", "Azul", "Rosa", "Verde"];
const PANTS_NAMES = ["Grafito", "Azul marino", "Gris", "Café", "Blanco", "Verde bosque"];
const SHIRT_NAMES = ["Azul", "Cielo", "Violeta", "Rosa", "Naranja", "Verde", "Turquesa", "Grafito"];


export function Swatches({ label, colors, names, value, onPick }: { label: string; colors: string[]; names: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {colors.map((c, i) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value.toLowerCase() === c}
          aria-label={names[i] ?? c}
          data-tip={names[i]}
          data-tip-pos="top"
          onClick={() => onPick(c)}
          className="size-8 rounded-full border border-black/10 transition hover:scale-105 aria-checked:ring-2 aria-checked:ring-[var(--accent)] aria-checked:ring-offset-2 aria-checked:ring-offset-[var(--bg)]"
          style={{ background: c }}
        />
      ))}
    </div>
  );
}

export function Chips<T extends string>({ label, options, value, onPick }: { label: string; options: { id: T; label: string; hint?: string }[]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          data-tip={o.hint}
          data-tip-pos="top"
          onClick={() => onPick(o.id)}
          className="rounded-full border border-line bg-[var(--glass-solid)] px-3.5 py-1.5 text-sm transition hover:bg-[var(--glass-strong)] aria-checked:border-[var(--accent)] aria-checked:bg-[var(--glass-strong)] aria-checked:font-medium aria-checked:shadow-[0_0_0_1px_var(--accent)]"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const pickOne = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];


/** A random look, but with one accessory at most so the surprise still looks like a person. */
export function randomLook(): Partial<Look> {
  const extra = pickOne(["none", "none", "gorra", "gafas", "audifonos", "sombrero", "bufanda"]);
  return {
    skin: pickOne(SKINS),
    hair: pickOne(HAIRS),
    hairStyle: pickOne(Object.keys(HAIR_STYLES) as HairStyle[]),
    shirt: pickOne(SHIRTS),
    shirtStyle: pickOne(Object.keys(SHIRT_STYLES) as ShirtStyle[]),
    pants: pickOne(PANTS),
    hat: extra === "gorra" ? "gorra" : extra === "sombrero" ? "sombrero" : "none",
    eyes: extra === "gafas" ? "gafas" : "none",
    headset: extra === "audifonos",
    scarf: extra === "bufanda",
  };
}

type Tab = "piel" | "pelo" | "ropa" | "extras";
const TABS: { id: Tab; label: string }[] = [
  { id: "piel", label: "Piel" },
  { id: "pelo", label: "Pelo" },
  { id: "ropa", label: "Ropa" },
  { id: "extras", label: "Extras" },
];

/** Every control to shape how an assistant looks, one small tab at a time so nothing needs scrolling. Used when hiring, in the assistant's card and in "Mi personaje". */
export function LookEditor({ look: L, onChange }: { look: Look; onChange: (p: Partial<Look>) => void }) {
  const look = onChange;
  const [tab, setTab] = useState<Tab>("pelo");
  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <div role="tablist" aria-label="Qué quieres cambiar" className="inline-flex gap-1 rounded-full border border-line bg-[var(--glass-solid)] p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`look-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="look-panel"
              onClick={() => setTab(t.id)}
              className="rounded-full px-3.5 py-1.5 text-sm transition hover:bg-[var(--glass-strong)] aria-selected:bg-[var(--accent)] aria-selected:font-medium aria-selected:text-white"
            >
              {t.label}
            </button>
          ))}
        </div>
        <button type="button" className="cbtn" onClick={() => look(randomLook())} data-tip="Un look al azar" data-tip-pos="top">
          Sorpréndeme
        </button>
      </div>
      <div id="look-panel" role="tabpanel" aria-labelledby={`look-tab-${tab}`} className="grid min-h-[168px] content-start gap-3">
        {tab === "piel" && (
          <div className="grid gap-2">
            <p className="text-sm font-medium">Tono de piel</p>
            <Swatches label="Tono de piel" colors={SKINS} names={SKIN_NAMES} value={L.skin} onPick={(c) => look({ skin: c })} />
          </div>
        )}
        {tab === "pelo" && (
          <>
            <Chips<HairStyle> label="Peinado" value={L.hairStyle} onPick={(v) => look({ hairStyle: v })} options={(Object.keys(HAIR_STYLES) as HairStyle[]).map((k) => ({ id: k, label: HAIR_STYLES[k] }))} />
            {L.hairStyle !== "calvo" && (
              <div className="grid gap-2">
                <p className="text-[13px] text-muted">Color</p>
                <Swatches label="Color de pelo" colors={HAIRS} names={HAIR_NAMES} value={L.hair} onPick={(c) => look({ hair: c })} />
              </div>
            )}
          </>
        )}
        {tab === "ropa" && (
          <>
            <Chips<ShirtStyle> label="Estilo de ropa" value={L.shirtStyle} onPick={(v) => look({ shirtStyle: v })} options={(Object.keys(SHIRT_STYLES) as ShirtStyle[]).map((k) => ({ id: k, label: SHIRT_STYLES[k] }))} />
            <div className="grid gap-2">
              <p className="text-[13px] text-muted">Color de la ropa</p>
              <Swatches label="Color de la ropa" colors={SHIRTS} names={SHIRT_NAMES} value={L.shirt} onPick={(c) => look({ shirt: c })} />
            </div>
            <div className="grid gap-2">
              <p className="text-[13px] text-muted">Pantalón</p>
              <Swatches label="Color del pantalón" colors={PANTS} names={PANTS_NAMES} value={L.pants} onPick={(c) => look({ pants: c })} />
            </div>
          </>
        )}
        {tab === "extras" && (
          <>
            <div className="grid gap-2">
              <p className="text-[13px] text-muted">Sombrero</p>
              <Chips<Hat> label="Sombrero" value={L.hat} onPick={(v) => look({ hat: v })} options={(Object.keys(HATS) as Hat[]).map((k) => ({ id: k, label: HATS[k] }))} />
            </div>
            <div className="grid gap-2">
              <p className="text-[13px] text-muted">Gafas</p>
              <Chips<Eyes> label="Gafas" value={L.eyes} onPick={(v) => look({ eyes: v })} options={(Object.keys(EYES) as Eyes[]).map((k) => ({ id: k, label: EYES[k] }))} />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Switch checked={L.headset} onChange={(v) => look({ headset: v })} label="Audífonos" />
              <Switch checked={L.scarf} onChange={(v) => look({ scarf: v })} label="Bufanda" />
              <Switch checked={L.logo} onChange={(v) => look({ logo: v })} label="Logo de tu empresa" hint="Muestra la inicial de tu empresa en la ropa" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
