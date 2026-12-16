"use client";

import { useId, useState } from "react";

import { setSkillSource, type SkillSource } from "@/lib/mcp";

const OPTIONS: { value: SkillSource; title: string; sub: string }[] = [
  { value: "api", title: "Por API", sub: "Registras cada skill a mano y Musk llama a tu servidor, firmado." },
  { value: "mcp", title: "Por MCP", sub: "Das la dirección de tu servidor MCP y Musk lee sus herramientas solo." },
];

/** Chooses how the company gives Musk its tools. Only one way at a time. */
export function SkillSourcePicker({ value, onChange }: { value: SkillSource; onChange: (s: SkillSource) => void }) {
  const name = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pick = async (next: SkillSource) => {
    if (next === value || busy) return;
    setBusy(true);
    setError("");
    const r = await setSkillSource(next);
    setBusy(false);
    if (r.ok) onChange(r.data);
    else setError(r.message);
  };

  return (
    <section className="glass panel" aria-label="Cómo le das herramientas a Musk">
      <h2 className="text-lg font-semibold">¿Cómo le das herramientas a Musk?</h2>
      <p className="mt-1 text-sm text-muted">Elige una forma. Para cambiar, primero quita las herramientas de la otra.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup">
        {OPTIONS.map((o) => (
          <label
            key={o.value}
            className={`flex cursor-pointer items-start gap-3 rounded-2xl border px-4 py-3 ${value === o.value ? "border-[var(--accent)] bg-[var(--glass-solid)]" : "border-line"}`}
          >
            <input
              type="radio"
              name={name}
              className="mt-1"
              checked={value === o.value}
              disabled={busy}
              onChange={() => void pick(o.value)}
            />
            <span>
              <span className="block font-medium">{o.title}</span>
              <span className="block text-[13px] text-muted">{o.sub}</span>
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
