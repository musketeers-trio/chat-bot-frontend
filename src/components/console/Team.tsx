"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { goToPanel } from "@/lib/panel-nav";
import { inviteMember, isCustom, KINDS, MAX_MEMBERS, PERMS, PERM_LABEL, removeMember, ROLES, roleCan, STATUS_LABEL, updateMember, useTeam, type Member, type MemberKind, type MemberStatus, type Perm, type Role } from "@/lib/team";
import { ConfirmDialog, DangerBtn, fmtAgo, Field, Sheet } from "./ui";

type Scope = { id: string; name: string; adminEmail: string };
type Panel = null | { t: "invite" } | { t: "edit"; id: string };

const PAGE = 10;
const STATUS_DOT: Record<MemberStatus, string> = { activo: "#16a34a", invitado: "#d97706", pausado: "#94a3b8" };
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const initials = (n: string) =>
  n
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";

/**
 * Employees and agents of one company. Built to stay short with hundreds of people: one line per
 * person, search + filters, pages of 10, and the detail (role, status, modules) in a side sheet.
 * Everything is scoped to the company id.
 */
export function Team({ company, canOpenOffice = false }: { company: Scope; canOpenOffice?: boolean }) {
  const members = useTeam(company.id);
  const [panel, setPanel] = useState<Panel>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"todos" | MemberStatus>("todos");
  const [role, setRole] = useState<"todos" | Role>("todos");
  const [page, setPage] = useState(0);
  const close = useCallback(() => setPanel(null), []);

  const counts = useMemo(() => {
    const c: Record<"todos" | MemberStatus, number> = { todos: members.length, activo: 0, invitado: 0, pausado: 0 };
    for (const m of members) c[m.status]++;
    return c;
  }, [members]);

  const list = useMemo(() => {
    const needle = plain(q.trim());
    return members
      .filter((m) => (status === "todos" || m.status === status) && (role === "todos" || m.role === role) && (!needle || plain(`${m.name} ${m.email}`).includes(needle)))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [members, q, status, role]);

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = list.slice(cur * PAGE, cur * PAGE + PAGE);
  const filtered = q.trim() !== "" || status !== "todos" || role !== "todos";
  const editing = panel?.t === "edit" ? members.find((m) => m.id === panel.id) : undefined;

  return (
    <div className="grid gap-5">
      <section className="glass panel" aria-label="Personas del equipo">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">Equipo</h2>
            <p className="mt-1 text-sm text-muted">{members.length === 0 ? "Aún no invitaste a nadie. La cuenta propietaria siempre tiene todos los permisos." : `${members.length} ${members.length === 1 ? "persona" : "personas"} además del propietario.`}</p>
          </div>
          <button type="button" className="cbtn cbtn--primary glass-pill" onClick={() => setPanel({ t: "invite" })} disabled={members.length >= MAX_MEMBERS}>
            Invitar persona
          </button>
        </div>

        {members.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input type="search" className="input !h-10 min-w-[200px] flex-1 !py-2" placeholder="Buscar por nombre o correo" aria-label="Buscar personas" value={q} onChange={(e) => (setQ(e.target.value), setPage(0))} autoComplete="off" spellCheck={false} />
            <select className="input !h-10 !w-auto !py-2 !pr-12" aria-label="Filtrar por rol" value={role} onChange={(e) => (setRole(e.target.value as "todos" | Role), setPage(0))}>
              <option value="todos">Todos los roles</option>
              {(Object.keys(ROLES) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLES[r].label}
                </option>
              ))}
            </select>
          </div>
        )}
        {members.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por estado">
            {(["todos", "activo", "invitado", "pausado"] as const).map((s) => (
              <button key={s} type="button" aria-pressed={status === s} onClick={() => (setStatus(s), setPage(0))} className={`rounded-full border px-3 py-1 text-[13px] transition ${status === s ? "border-[var(--accent)] bg-[color-mix(in_oklab,var(--accent)_12%,transparent)] font-medium" : "border-line text-muted hover:bg-[var(--glass-strong)]"}`}>
                {s === "todos" ? "Todos" : STATUS_LABEL[s]} <span className="tabular-nums opacity-70">{counts[s]}</span>
              </button>
            ))}
          </div>
        )}

        <ul className="mt-4 divide-y divide-[var(--line,rgba(120,130,160,0.18))] overflow-hidden rounded-2xl border border-line">
          <li className="flex items-center gap-3 px-3 py-2.5">
            <span aria-hidden className="grid size-9 flex-none place-items-center rounded-xl text-[13px] font-semibold text-[var(--accent)]" style={{ background: "color-mix(in oklab, var(--accent) 12%, transparent)" }}>
              {initials(company.adminEmail)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14.5px] font-semibold">{company.adminEmail}</p>
              <p className="text-[12.5px] text-muted">Propietario de la cuenta</p>
            </div>
            <span className="text-[13px] text-muted">Todos los permisos</span>
          </li>
          {shown.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => setPanel({ t: "edit", id: m.id })} aria-label={`Editar a ${m.name}`} className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-[var(--glass-strong)] focus-visible:bg-[var(--glass-strong)]">
                <span aria-hidden className="grid size-9 flex-none place-items-center rounded-xl text-[13px] font-semibold text-[var(--accent)]" style={{ background: "color-mix(in oklab, var(--accent) 12%, transparent)" }}>
                  {initials(m.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold">{m.name}</span>
                  <span className="block truncate text-[12.5px] text-muted">{m.email}</span>
                </span>
                <span className="hidden flex-none rounded-full border border-line px-2.5 py-0.5 text-[12.5px] sm:inline">{ROLES[m.role].label}</span>
                <span className="hidden w-[84px] flex-none items-center gap-1.5 text-[13px] md:flex">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: STATUS_DOT[m.status] }} />
                  {STATUS_LABEL[m.status]}
                </span>
                <span className="hidden w-[92px] flex-none text-right text-[13px] text-muted lg:block" data-tip={isCustom(m) ? "Módulos distintos a los de su rol" : undefined} data-tip-pos="top">
                  {m.perms.length === PERMS.length ? "Todos" : `${m.perms.length} de ${PERMS.length}`}
                  {isCustom(m) && <span aria-hidden> •</span>}
                </span>
                <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none text-muted">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              </button>
            </li>
          ))}
          {members.length > 0 && shown.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted">
              Nadie coincide con esos filtros.{" "}
              {filtered && (
                <button type="button" className="font-medium text-[var(--accent)] underline-offset-2 hover:underline" onClick={() => (setQ(""), setStatus("todos"), setRole("todos"), setPage(0))}>
                  Limpiar filtros
                </button>
              )}
            </li>
          )}
        </ul>

        {list.length > PAGE && (
          <nav className="mt-3 flex items-center justify-between gap-3 text-sm" aria-label="Páginas del equipo">
            <span className="text-muted tabular-nums">
              {cur * PAGE + 1}–{Math.min(list.length, cur * PAGE + PAGE)} de {list.length}
            </span>
            <span className="flex items-center gap-2">
              <button type="button" className="cbtn !h-9 !px-4 !text-sm" disabled={cur === 0} onClick={() => setPage(cur - 1)}>
                Anterior
              </button>
              <span className="tabular-nums text-muted">
                {cur + 1} / {pages}
              </span>
              <button type="button" className="cbtn !h-9 !px-4 !text-sm" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>
                Siguiente
              </button>
            </span>
          </nav>
        )}
      </section>

      {panel?.t === "invite" && (
        <Sheet label="Invitar a una persona" onClose={close}>
          <InviteBody company={company} count={members.length} onClose={close} />
        </Sheet>
      )}
      {editing && (
        <Sheet label={`Editar a ${editing.name}`} onClose={close}>
          <PersonBody key={editing.id} companyId={company.id} m={editing} onClose={close} />
        </Sheet>
      )}

      <section className="glass panel" aria-label="Asistentes">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">Asistentes</h2>
            <p className="mt-1 text-sm text-muted">Los asistentes no son personas: se contratan en la Oficina, donde también decides qué hace cada uno y cómo se ve.</p>
          </div>
          {canOpenOffice && (
            <button className="cbtn glass-pill" onClick={() => goToPanel({ s: "oficina" })}>
              Ir a la Oficina
            </button>
          )}
        </div>
      </section>

      <section className="glass panel" aria-label="Qué puede hacer cada rol">
        <h2 className="text-lg font-semibold">Lo que trae cada rol</h2>
        <p className="mt-1 text-sm text-muted">Son plantillas: al invitar a alguien o al editarlo puedes marcar o quitar módulos aparte.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Sección
                </th>
                {(Object.keys(ROLES) as Role[]).map((r) => (
                  <th key={r} scope="col" className="px-3 py-2 text-center font-medium">
                    {ROLES[r].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMS.map((p) => (
                <tr key={p} className="border-t border-line">
                  <th scope="row" className="py-2 pr-4 font-normal">
                    {PERM_LABEL[p]}
                  </th>
                  {(Object.keys(ROLES) as Role[]).map((r) => (
                    <td key={r} className="px-3 py-2 text-center">
                      <span aria-label={roleCan(r, p) ? "Puede" : "No puede"}>{roleCan(r, p) ? "Sí" : "—"}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">Esta pantalla ya guarda los módulos de cada persona. Que entre con su propio correo y solo abra esos módulos lo exige el servidor, que revisa sesión, módulos y empresa en cada llamada.</p>
      </section>
    </div>
  );
}

function SheetClose({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" onClick={onClose} aria-label="Cerrar" className="grid size-9 flex-none place-items-center rounded-full border border-line hover:bg-[var(--glass-strong)]">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
    </button>
  );
}

/** Invite form, in the side sheet. It stays open after each invite so several people can be added in a row. */
function InviteBody({ company, count, onClose }: { company: Scope; count: number; onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [kind, setKind] = useState<MemberKind>("empleado");
  const [role, setRole] = useState<Role>("lector");
  const [perms, setPerms] = useState<Perm[]>([...ROLES.lector.perms]);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  return (
    <>
      <div className="sheet__head">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold">Invitar a una persona</h2>
            <p className="mt-1 text-sm text-muted">Solo ve lo que su rol permite, y solo de {company.name}. Nada se comparte con otras empresas.</p>
          </div>
          <SheetClose onClose={onClose} />
        </div>
      </div>
      <form
        className="sheet__body"
        onSubmit={(e) => {
          e.preventDefault();
          const r = inviteMember(company.id, { name, email, kind, role, perms }, company.adminEmail);
          if (!r.ok) return (setError(r.message), setDone(""));
          setError("");
          setDone(`Invitaste a ${r.data.name}. Puedes invitar a otra persona.`);
          setName("");
          setEmail("");
        }}
      >
        <Field label="Nombre">{({ id }) => <input id={id} autoFocus className="input !py-2.5" maxLength={60} value={name} onChange={(e) => (setName(e.target.value), setDone(""))} autoComplete="off" />}</Field>
        <Field label="Correo">
          {({ id }) => <input id={id} type="email" className="input !py-2.5" maxLength={120} value={email} onChange={(e) => (setEmail(e.target.value), setDone(""))} autoComplete="off" autoCapitalize="none" spellCheck={false} />}
        </Field>
        <Choice label="Tipo" value={kind} options={(Object.keys(KINDS) as MemberKind[]).map((k) => ({ id: k, label: KINDS[k].label, hint: KINDS[k].hint }))} onPick={setKind} />
        <Choice label="Rol" value={role} options={(Object.keys(ROLES) as Role[]).map((r) => ({ id: r, label: ROLES[r].label, hint: ROLES[r].hint }))} onPick={(r) => (setRole(r), setPerms([...ROLES[r].perms]))} />
        <div>
          <p className="mb-1.5 text-sm font-medium">Módulos a los que puede entrar</p>
          <ModuleSelect value={perms} onChange={setPerms} roleDefault={ROLES[role].perms} label="Módulos de la nueva persona" />
          <p className="mt-1.5 text-[13px] text-muted">Empieza con lo que trae su rol; ajústalo como quieras.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="cbtn cbtn--primary glass-pill" disabled={count >= MAX_MEMBERS}>
            Invitar
          </button>
          <button type="button" className="cbtn glass-pill" onClick={onClose}>
            Cerrar
          </button>
        </div>
        <p role="status" className="text-sm text-muted">
          {done}
        </p>
        {error && (
          <p role="alert" className="text-sm text-[var(--danger,#e11d48)]">
            {error}
          </p>
        )}
      </form>
    </>
  );
}

/** One person in the side sheet. Nothing is saved until "Guardar", so a mis-click never changes access. */
function PersonBody({ companyId, m, onClose }: { companyId: string; m: Member; onClose: () => void }) {
  const [role, setRole] = useState<Role>(m.role);
  const [status, setStatus] = useState<MemberStatus>(m.status);
  const [perms, setPerms] = useState<Perm[]>(m.perms);
  const [asking, setAsking] = useState(false);
  const same = role === m.role && status === m.status && perms.length === m.perms.length && perms.every((p) => m.perms.includes(p));
  const custom = !(perms.length === ROLES[role].perms.length && ROLES[role].perms.every((p) => perms.includes(p)));
  const set = (p: Perm[]) => p.length > 0 && setPerms(PERMS.filter((x) => p.includes(x)));

  return (
    <>
      <div className="sheet__head">
        <div className="flex items-center gap-3">
          <span aria-hidden className="sheet__av">
            {initials(m.name)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-semibold">{m.name}</h2>
            <p className="truncate text-[13px] text-muted">
              {m.email} · {KINDS[m.kind].label} · {fmtAgo(m.createdAt)}
            </p>
          </div>
          <SheetClose onClose={onClose} />
        </div>
      </div>
      <div className="sheet__body">
        <Choice label="Rol" value={role} options={(Object.keys(ROLES) as Role[]).map((r) => ({ id: r, label: ROLES[r].label, hint: ROLES[r].hint }))} onPick={(r) => (setRole(r), setPerms([...ROLES[r].perms]))} />
        <Choice label="Estado" value={status} options={(Object.keys(STATUS_LABEL) as MemberStatus[]).map((s) => ({ id: s, label: STATUS_LABEL[s], hint: "" }))} onPick={setStatus} />
        <div>
          <div className="mb-1 flex items-center gap-2">
            <p className="flex-1 text-sm font-medium">
              Módulos <span className="font-normal text-muted">· {perms.length === PERMS.length ? "todos" : `${perms.length} de ${PERMS.length}`}</span>
              {custom && <span className="ml-2 rounded-full border border-line px-2 py-0.5 text-[11.5px] font-normal text-muted">Personalizado</span>}
            </p>
            <button type="button" className="rounded-full border border-line px-3 py-1 text-[13px] hover:bg-[var(--glass-strong)]" onClick={() => set([...PERMS])}>
              Todos
            </button>
            <button type="button" className="rounded-full border border-line px-3 py-1 text-[13px] hover:bg-[var(--glass-strong)]" onClick={() => set([...ROLES[role].perms])}>
              Los de su rol
            </button>
          </div>
          <div role="group" aria-label="Módulos" className="grid gap-0.5">
            {PERMS.map((p) => {
              const on = perms.includes(p);
              return (
                <button key={p} type="button" role="checkbox" aria-checked={on} onClick={() => set(on ? perms.filter((x) => x !== p) : [...perms, p])} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-[var(--glass-strong)]">
                  <span aria-hidden className="grid size-[18px] flex-none place-items-center rounded-md border border-line" style={on ? { background: "var(--accent)", borderColor: "var(--accent)" } : undefined}>
                    {on && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 12 5 5 9-10" />
                      </svg>
                    )}
                  </span>
                  {PERM_LABEL[p]}
                </button>
              );
            })}
          </div>
          {perms.length === 1 && <p className="mt-1 px-3 text-[12.5px] text-muted">Debe quedar al menos un módulo.</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--glass-border)] px-5 py-4">
        {(
          <>
            <DangerBtn className="!h-10 !px-4 !text-sm mr-auto" onClick={() => setAsking(true)}>
              Quitar del equipo
            </DangerBtn>
            <button type="button" className="cbtn !h-10 !px-5 !text-sm" onClick={onClose}>
              {same ? "Cerrar" : "Cancelar"}
            </button>
            <button
              type="button"
              className="cbtn cbtn--primary !h-10 !px-5 !text-sm disabled:opacity-50"
              disabled={same}
              onClick={() => {
                updateMember(companyId, m.id, { role, status, perms });
                onClose();
              }}
            >
              Guardar
            </button>
          </>
        )}
      </div>
      {asking && (
        <ConfirmDialog
          title={`¿Quitar a ${m.name} del equipo?`}
          effects={[`${m.name} deja de tener acceso a tu panel en cuanto confirmes.`, "Se borran su rol y los módulos que tenía asignados."]}
          reversible="Puedes volver a invitarle, pero tendrás que elegir de nuevo su rol y sus módulos. Si solo quieres frenarlo un tiempo, ponlo en «Pausado»."
          confirmLabel="Quitar del equipo"
          onCancel={() => setAsking(false)}
          onConfirm={() => (removeMember(companyId, m.id), onClose())}
        />
      )}
    </>
  );
}

/**
 * A dropdown to pick the modules a person can open. The list is drawn in a portal with fixed
 * position, so no panel can clip it or cover it. At least one module always stays on.
 */
function ModuleSelect({ value, onChange, roleDefault, label, compact = false }: { value: Perm[]; onChange: (p: Perm[]) => void; roleDefault: readonly Perm[]; label: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ x: number; y: number; w: number; up: boolean }>({ x: 0, y: 0, w: 280, up: false });
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !pop.current?.contains(t)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      btn.current?.focus();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function toggleOpen() {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const w = Math.max(r.width, 300);
    const room = window.innerHeight - r.bottom;
    const up = room < 380 && r.top > room;
    setAt({ x: Math.min(r.left, window.innerWidth - w - 8), y: up ? r.top - 6 : r.bottom + 6, w, up });
    setOpen((v) => !v);
  }

  const set = (p: Perm[]) => p.length > 0 && onChange(PERMS.filter((x) => p.includes(x)));
  const text = value.length === PERMS.length ? "Todos los módulos" : `${value.length} de ${PERMS.length} módulos`;

  return (
    <>
      <button ref={btn} type="button" aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${text}`} onClick={toggleOpen} className={`input flex items-center justify-between gap-3 text-left ${compact ? "!h-9 !w-auto min-w-[200px] !py-1.5" : "!h-11 w-full !py-2"}`}>
        <span>{text}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform .2s" }}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open &&
        createPortal(
          <div
            ref={pop}
            role="listbox"
            aria-multiselectable="true"
            aria-label={label}
            className="fixed z-[2147482000] max-h-[min(420px,70dvh)] overflow-y-auto rounded-2xl border border-[var(--glass-border)] bg-[var(--bg)] p-2 shadow-[0_24px_60px_-20px_rgba(10,20,48,0.55)]"
            style={{ left: at.x, top: at.y, width: at.w, transform: at.up ? "translateY(-100%)" : undefined }}
          >
            <div className="flex items-center gap-2 px-2 pb-2 pt-1 text-[13px]">
              <span className="flex-1 text-muted">{text}</span>
              <button type="button" className="rounded-full px-2.5 py-1 hover:bg-[var(--glass-strong)]" onClick={() => set([...PERMS])}>
                Todos
              </button>
              <button type="button" className="rounded-full px-2.5 py-1 hover:bg-[var(--glass-strong)]" onClick={() => set([...roleDefault])}>
                Los de su rol
              </button>
            </div>
            {PERMS.map((p) => {
              const on = value.includes(p);
              return (
                <button
                  key={p}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => set(on ? value.filter((x) => x !== p) : [...value, p])}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-[var(--glass-strong)]"
                >
                  <span aria-hidden className="grid size-[18px] flex-none place-items-center rounded-md border border-line" style={on ? { background: "var(--accent)", borderColor: "var(--accent)" } : undefined}>
                    {on && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="m5 12 5 5 9-10" />
                      </svg>
                    )}
                  </span>
                  {PERM_LABEL[p]}
                </button>
              );
            })}
            {value.length === 1 && <p className="px-3 pb-1 pt-2 text-[12.5px] text-muted">Debe quedar al menos un módulo.</p>}
          </div>,
          document.body,
        )}
    </>
  );
}

function Choice<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; label: string; hint: string }[]; onPick: (v: T) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            data-tip={o.hint || undefined}
            data-tip-pos="top"
            onClick={() => onPick(o.id)}
            className="rounded-full border border-line bg-[var(--glass-solid)] px-3.5 py-1.5 text-sm transition hover:bg-[var(--glass-strong)] aria-checked:border-[var(--accent)] aria-checked:bg-[var(--glass-strong)] aria-checked:font-medium aria-checked:shadow-[0_0_0_1px_var(--accent)]"
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
