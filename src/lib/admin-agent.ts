import {
  activeKeys,
  approveCompany,
  createKey,
  keysOf,
  reactivateCompany,
  rejectCompany,
  suspendCompany,
  type Company,
  type Platform,
} from "./platform";

/**
 * Maker as the super admin's copilot. Understands a small set of Spanish commands
 * over the platform data and, for anything that changes something, returns a
 * confirmation the admin must click: Maker never acts on its own.
 *
 * PROTOTYPE: a keyword matcher over local data. TODO(backend): replace with the
 * real assistant calling the same admin endpoints as tools.
 */

export type Reply = {
  text: string;
  /** A change waiting for the admin's OK. `run` returns what to say afterwards. */
  confirm?: { label: string; run: () => Promise<{ text: string; secret?: { secret: string; label: string }; failed?: boolean }> };
  mood?: "happy" | "neutral";
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const names = (cs: Company[]) => cs.map((c) => c.name).join(", ");

const failed = { text: "No pude hacerlo. Mira el aviso rojo de arriba y vuelve a intentarlo.", failed: true } as const;

export const SUGGESTIONS = ["¿Qué hay pendiente?", "Dame el resumen", "Aprueba a Nubex", "Emite una key para Acme"];

export function ask(input: string, p: Platform): Reply {
  const q = norm(input);
  const target = [...p.companies].sort((a, b) => b.name.length - a.name.length).find((c) => q.includes(norm(c.name)));
  const reasonMatch = input.match(/(?:porque|motivo|por)\s*[:,]?\s*(.+)$/i);
  const reason = reasonMatch?.[1]?.trim() ?? "";

  const pending = p.companies.filter((c) => c.status === "pending");

  if (/\b(hola|ayuda|que puedes|que sabes)\b/.test(q))
    return {
      text: "Puedo decirte qué hay por revisar, darte el resumen, y aprobar, rechazar, suspender o reactivar empresas. También emito keys. Antes de cambiar algo te pido confirmación.",
    };

  if (/(aprueb|aprobar|aprobada)/.test(q)) {
    if (!target) return { text: "¿A qué empresa? Por ejemplo: «Aprueba a Nubex»." };
    if (target.status === "approved") return { text: `${target.name} ya está activa.` };
    return { text: `Voy a aprobar a ${target.name} (${target.adminEmail}) con el tope por defecto y sin key. Si quieres darle una, dime «emite una key para ${target.name}» después. Para fijar el tope usa «Revisar y aprobar» en su tarjeta.`, confirm: { label: `Aprobar a ${target.name}`, run: async () => ((await approveCompany(target.id)).ok ? { text: `Listo, ${target.name} ya está activa.` } : failed) }, mood: "happy" };
  }

  if (/(rechaz)/.test(q)) {
    if (!target) return { text: "¿A qué empresa? Por ejemplo: «Rechaza a Lumo porque el dominio no existe»." };
    if (!reason) return { text: `Dime el motivo para rechazar a ${target.name}: «Rechaza a ${target.name} porque …». Ella lo verá.` };
    return { text: `Voy a rechazar a ${target.name} con este motivo: ${reason}`, confirm: { label: `Rechazar a ${target.name}`, run: async () => ((await rejectCompany(target.id, reason)) ? { text: `${target.name} quedó rechazada.` } : failed) } };
  }

  if (/(suspend)/.test(q)) {
    if (!target) return { text: "¿A qué empresa? Por ejemplo: «Suspende a Pixel porque excedió el límite»." };
    if (!reason) return { text: `Dime el motivo para suspender a ${target.name}: «Suspende a ${target.name} porque …».` };
    return { text: `Voy a suspender a ${target.name}: ${reason}`, confirm: { label: `Suspender a ${target.name}`, run: async () => ((await suspendCompany(target.id, reason)) ? { text: `${target.name} quedó suspendida y sus keys dejan de funcionar.` } : failed) } };
  }

  if (/(reactiv)/.test(q)) {
    if (!target) return { text: "¿A qué empresa quieres reactivar?" };
    return { text: `Voy a reactivar a ${target.name}.`, confirm: { label: `Reactivar a ${target.name}`, run: async () => ((await reactivateCompany(target.id)) ? { text: `${target.name} está activa otra vez.` } : failed) } };
  }

  if (/(emite|emitir|crea|crear|genera|generar|nueva).*key|key.*(nueva|para)/.test(q)) {
    if (!target) return { text: "¿Para qué empresa? Por ejemplo: «Emite una key para Acme»." };
    if (target.status !== "approved") return { text: `${target.name} no está activa, así que no puedo emitirle keys.` };
    return {
      text: `Voy a emitir una key nueva para ${target.name}.`,
      confirm: {
        label: `Emitir key para ${target.name}`,
        run: async () => {
          const r = await createKey(target.id, "Emitida desde el chat");
          return r ? { text: `Hecha. Cópiala ahora: no se vuelve a mostrar.`, secret: { secret: r.secret, label: r.key.label } } : failed;
        },
      },
    };
  }

  if (/key/.test(q) && target) {
    const ks = activeKeys(keysOf(p, target.id));
    return { text: ks.length ? `${target.name} tiene ${ks.length} key${ks.length > 1 ? "s" : ""} activa${ks.length > 1 ? "s" : ""}: ${ks.map((k) => `${k.label} (…${k.last4})`).join(", ")}.` : `${target.name} no tiene keys activas.` };
  }

  if (/(pendiente|por revisar|cola|esperando)/.test(q))
    return pending.length
      ? { text: `Hay ${pending.length} por revisar: ${names(pending)}. Dime «Aprueba a ${pending[0].name}» y lo hago.` }
      : { text: "Todo al día. No hay empresas esperando.", mood: "happy" };

  if (/(resumen|como vamos|estado|panorama)/.test(q)) {
    const by = (s: Company["status"]) => p.companies.filter((c) => c.status === s).length;
    return {
      text: `${by("approved")} activas, ${by("pending")} por revisar, ${by("rejected")} rechazadas y ${by("suspended")} suspendidas. ${activeKeys(p.keys).length} keys activas en total.`,
    };
  }

  if (/(actividad|reciente|ultimo|que paso)/.test(q))
    return { text: p.log.length ? p.log.slice(0, 3).map((l) => `· ${l.text}`).join("\n") : "Aún no hay actividad." };

  if (target) return { text: `${target.name}: ${target.status === "pending" ? "en revisión" : target.status === "approved" ? "activa" : target.status === "rejected" ? "rechazada" : "suspendida"}, ${activeKeys(keysOf(p, target.id)).length} keys activas. ¿Quieres hacer algo con ella?` };

  return { text: "No te entendí. Prueba con «¿Qué hay pendiente?», «Aprueba a Nubex» o «Emite una key para Acme»." };
}
