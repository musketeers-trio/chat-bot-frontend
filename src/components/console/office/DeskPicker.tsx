"use client";

import { useState } from "react";
import { areaInfo, seatKey, type Assistant, type OfficeConfig, type Seat } from "@/lib/assistants";
import { colsFor } from "./layout";

/**
 * Choose a desk: the floor, the area, then the desk itself drawn like the area (same rows and columns).
 * Free desks are plain; taken ones show who sits there. With `swap`, taking a seat that is not free swaps places.
 */
export function DeskPicker({ cfg, list, value, onPick, swap = false, meId }: { cfg: OfficeConfig; list: Assistant[]; value: Seat | null; onPick: (s: Seat) => void; swap?: boolean; meId?: string }) {
  const here = value ? areaInfo(cfg, value.areaId) : null;
  const [floor, setFloor] = useState(here?.floor ?? 0);
  const f = cfg.floors[Math.min(floor, cfg.floors.length - 1)];
  const [areaId, setAreaId] = useState(value?.areaId ?? f.areas[0].id);
  const area = f.areas.find((a) => a.id === areaId) ?? f.areas[0];
  const taken = new Map(list.map((a) => [seatKey(a), a]));
  const cols = colsFor(area.desks);
  const free = (fl: number) => cfg.floors[fl].areas.reduce((n, a) => n + a.desks, 0) - list.filter((x) => areaInfo(cfg, x.areaId)?.floor === fl).length;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {cfg.floors.length > 1 && (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted">Piso</span>
            <select
              className="input !h-9 !w-auto !py-1.5"
              value={cfg.floors.indexOf(f)}
              onChange={(e) => {
                const n = Number(e.target.value);
                setFloor(n);
                setAreaId(cfg.floors[n].areas[0].id);
              }}
            >
              {cfg.floors.map((x, i) => (
                <option key={i} value={i}>
                  {x.name} ({free(i)} {free(i) === 1 ? "libre" : "libres"})
                </option>
              ))}
            </select>
          </label>
        )}
        {f.areas.length > 1 && (
          <div role="radiogroup" aria-label="Área" className="flex flex-wrap gap-1.5">
            {f.areas.map((a) => (
              <button key={a.id} type="button" role="radio" aria-checked={a.id === area.id} onClick={() => setAreaId(a.id)} className="rounded-full border border-line bg-[var(--glass-solid)] px-3 py-1 text-sm transition aria-checked:border-[var(--accent)] aria-checked:font-medium aria-checked:shadow-[0_0_0_1px_var(--accent)]">
                {a.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div role="radiogroup" aria-label={`Puestos de ${area.name}`} className="grid gap-1.5 rounded-2xl border border-line bg-[var(--glass-solid)] p-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: cols * 72 }}>
        {Array.from({ length: area.desks }, (_, slot) => {
          const seat = { areaId: area.id, slot };
          const who = taken.get(seatKey(seat));
          const mine = who?.id === meId;
          const on = !!value && seatKey(value) === seatKey(seat);
          const blocked = !!who && !mine && !swap;
          return (
            <button
              key={slot}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={blocked}
              onClick={() => onPick(seat)}
              aria-label={`Puesto ${slot + 1}${who ? `, ${mine ? "este asistente" : `ocupado por ${who.name}`}` : ", libre"}`}
              data-tip={who ? (mine ? "Aquí está ahora" : swap ? `${who.name}: se intercambian` : `Ocupado: ${who.name}`) : `Puesto ${slot + 1}, libre`}
              data-tip-pos="top"
              className="grid aspect-square place-items-center rounded-xl border text-[13px] font-medium transition hover:scale-[1.04] disabled:cursor-not-allowed disabled:opacity-45 aria-checked:ring-2 aria-checked:ring-[var(--accent)] aria-checked:ring-offset-2 aria-checked:ring-offset-[var(--bg)]"
              style={who ? { background: who.look.shirt, borderColor: "rgba(0,0,0,.12)", color: "#fff" } : { background: "transparent", borderStyle: "dashed", borderColor: "var(--line, rgba(0,0,0,.2))" }}
            >
              {who ? who.name.charAt(0).toUpperCase() : slot + 1}
            </button>
          );
        })}
      </div>
      <p className="text-[13px] text-subtle">{area.desks} {area.desks === 1 ? "puesto" : "puestos"} en {area.name}. Los de color ya tienen a alguien{swap ? "; al elegirlos se intercambian" : ""}.</p>
    </div>
  );
}
