"use client";

import { useState } from "react";
import { EMPTY_SKILL_RULES, type SkillRules } from "@/lib/appgraph";
import type { Skill } from "@/lib/skills";
import { DangerBtn, Field, Switch } from "./ui";

/** Rules of one skill inside one app: when and how Maker may use it. Saved per app, so the same skill can behave differently in each. */
export function SkillRulesPanel({ skill, rules, onSave, onRemove }: { skill: Skill; rules: SkillRules | undefined; onSave: (r: SkillRules) => void; onRemove?: () => void }) {
  const base = rules ?? EMPTY_SKILL_RULES;
  const [draft, setDraft] = useState<SkillRules>(base);
  const [saved, setSaved] = useState(false);
  const dirty = draft.confirm !== base.confirm || draft.readOnly !== base.readOnly || draft.extra !== base.extra;
  const set = <K extends keyof SkillRules>(k: K, v: SkillRules[K]) => (setDraft((d) => ({ ...d, [k]: v })), setSaved(false));

  return (
    <div className="grid gap-4">
      <p className="text-[13.5px] text-muted">
        Estas reglas valen solo para <span className="font-mono text-[13px] text-fg">{skill.slug}</span> en esta app.
      </p>
      <div className="grid gap-2">
        <Switch checked={draft.confirm} onChange={(v) => set("confirm", v)} label="Pedir confirmación antes de usarla" hint="Maker le pregunta a la persona si está de acuerdo antes de ejecutarla." />
        <Switch checked={draft.readOnly} onChange={(v) => set("readOnly", v)} label="Solo consultar" hint="Maker la usa para leer información, nunca para cambiar o borrar datos." />
      </div>
      <Field label="Cuándo usarla y cuándo no" hint="Solo puedes restringir: por ejemplo «solo si el cliente ya dio su número de pedido».">
        {({ id, describedBy }) => <textarea id={id} aria-describedby={describedBy} rows={4} maxLength={600} className="input !py-2.5 !text-[15px]" value={draft.extra} onChange={(e) => set("extra", e.target.value)} />}
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="cbtn cbtn--primary glass-pill"
          disabled={!dirty}
          onClick={() => {
            onSave({ ...draft, extra: draft.extra.trim() });
            setSaved(true);
          }}
        >
          Guardar reglas
        </button>
        {dirty && (
          <button type="button" className="cbtn glass-pill" onClick={() => (setDraft(base), setSaved(false))}>
            Descartar
          </button>
        )}
        <span role="status" className="text-sm text-muted">
          {saved && !dirty && "Guardado"}
        </span>
      </div>
      {onRemove && (
        <div className="border-t border-line pt-4">
          <DangerBtn onClick={onRemove}>Quitar de esta app</DangerBtn>
          <p className="mt-1.5 text-[12.5px] text-muted">La skill sigue en tu empresa; solo deja de usarla esta app.</p>
        </div>
      )}
    </div>
  );
}

/** Pick which of the company's skills this app can use. */
export function AddSkillPanel({ available, total, onConnect, onCreate }: { available: Skill[]; total: number; onConnect: (id: string) => void; onCreate: () => void }) {
  return (
    <div className="grid gap-4">
      {available.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-4 text-sm text-muted">{total === 0 ? "Aún no tienes skills. Crea la primera y quedará conectada a esta app." : "Todas tus skills ya están conectadas a esta app."}</p>
      ) : (
        <ul className="grid gap-2">
          {available.map((s) => (
            <li key={s.id} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[13.5px]">{s.slug}</span>
                <span className="block truncate text-[12.5px] text-muted">{s.description || "Sin descripción"}</span>
                {!s.enabled && <span className="block text-[12px] text-muted">Apagada: enciéndela en su editor para que Maker la use.</span>}
              </span>
              <button type="button" className="cbtn glass-pill flex-none" onClick={() => onConnect(s.id)}>
                Conectar
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="cbtn glass-pill justify-self-start" onClick={onCreate}>
        Crear una skill nueva
      </button>
    </div>
  );
}
