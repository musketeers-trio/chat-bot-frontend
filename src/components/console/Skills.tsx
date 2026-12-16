"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createSkill,
  deleteSkill,
  descriptionHint,
  FIELD_TYPES,
  fieldsProblem,
  listSkills,
  rotateSkillSecret,
  schemaToFields,
  setSkillEnabled,
  skillsAreDemo,
  SLUG,
  testArguments,
  testSkill,
  updateSkill,
  SKILL_TEMPLATES,
  type FieldType,
  type Skill,
  type SkillDraft,
  type SkillField,
  type TestReport,
} from "@/lib/skills";
import { ConfirmDialog, DangerBtn, Field, fmtAgo, SecretBanner, Switch } from "./ui";

const EMPTY: SkillDraft = { slug: "", description: "", url: "", fields: [], timeoutSeconds: 5, idempotent: false };
const presetDraft = (id?: string): SkillDraft => {
  const tpl = SKILL_TEMPLATES.find((x) => x.id === id);
  return tpl ? { ...EMPTY, ...tpl.draft, idempotent: tpl.draft.idempotent ?? false } : EMPTY;
};
const NEW_FIELD: SkillField = { name: "", type: "string", description: "", required: true };

/** Skills: capabilities of the company's own app that the assistant may call. */
/** `canCreate`: false when the company gives its tools through MCP (they come from its servers). */
export function SkillsTab({ startNew = false, editId, onChange, preset, canCreate = true }: { startNew?: boolean; editId?: string; onChange?: () => void; preset?: string; canCreate?: boolean }) {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState<{ id: string | null; draft: SkillDraft; keepSchema: boolean } | null>(
    startNew && canCreate ? { id: null, draft: presetDraft(preset), keepSchema: false } : null,
  );
  const [secret, setSecret] = useState<{ secret: string; slug: string; rotated: boolean } | null>(null);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    const r = await listSkills();
    if (r.ok) {
      setSkills(r.data);
      setLoadError("");
      onChange?.();
    } else setLoadError(r.message);
  }, [onChange]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the list lives on the server; this loads it when the tab opens
    void refresh();
  }, [refresh]);

  const [jumped, setJumped] = useState(false);
  const edit = (s: Skill) => {
    const fields = schemaToFields(s.schema);
    setEditing({
      id: s.id,
      keepSchema: fields === null,
      draft: { slug: s.slug, description: s.description, url: s.url, fields: fields ?? [], timeoutSeconds: s.timeoutMs / 1000, idempotent: s.idempotent },
    });
  };

  // Opened on one skill (from the skills flow): go straight to its editor once the list is there
  const target = editId && !jumped && skills ? skills.find((x) => x.id === editId) : undefined;
  useEffect(() => {
    if (!target) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time jump to the skill that was opened
    setJumped(true);
    edit(target);
  }, [target]);

  return (
    <div className="grid gap-5">
      {secret && (
        <SecretBanner
          secret={secret.secret}
          label={secret.slug}
          title={secret.rotated ? `Nuevo secreto de «${secret.slug}»` : `Skill «${secret.slug}» creada`}
          hint="Es el secreto con el que firmamos cada llamada a tu servidor. Cópialo ahora y guárdalo en tu servidor: no se vuelve a mostrar."
          onDone={() => setSecret(null)}
        />
      )}

      {!editing && (
        <header className="skhead">
          <p className="skhead__title">
            {skills === null ? "Skills" : skills.length === 1 ? "1 skill" : `${skills.length} skills`}
          </p>
          {canCreate && (
            <button type="button" className="cbtn cbtn--primary glass-pill skhead__new" onClick={() => setEditing({ id: null, draft: EMPTY, keepSchema: false })}>
              Nueva skill
            </button>
          )}
        </header>
      )}
      {!editing && (
        <details className="skinfo">
          <summary>¿Cómo funcionan y qué cuidar?</summary>
          <p>Tú dices qué hace una skill y qué datos necesita. Cuando la persona lo pide en el chat, Maker llama a tu servidor con esos datos, firmados.</p>
          <p>
            <b>Ojo:</b> el asistente las ejecuta por su cuenta, sin pedir confirmación. Valida siempre los datos en tu servidor y evita acciones que no se puedan deshacer.
          </p>
          {skills && skillsAreDemo() && <p className="skinfo__demo">Datos de ejemplo: el backend de skills aún no está conectado en esta copia.</p>}
        </details>
      )}
      {!editing && notice && (
        <p role="status" className="skn">
          {notice}
        </p>
      )}

      {editing && (
        <SkillForm
          key={editing.id ?? "new"}
          initial={editing.draft}
          isNew={editing.id === null}
          keepSchema={editing.keepSchema}
          onCancel={() => setEditing(null)}
          onSave={async (draft) => {
            if (editing.id === null) {
              const r = await createSkill(draft);
              if (!r.ok) return r.message;
              setSecret({ secret: r.data.secret, slug: r.data.skill.slug, rotated: false });
            } else {
              const r = await updateSkill(editing.id, draft, editing.keepSchema);
              if (!r.ok) return r.message;
              setNotice(`Guardamos «${r.data.slug}» (versión ${r.data.version}).`);
            }
            setEditing(null);
            await refresh();
            return undefined;
          }}
        />
      )}

      {!editing && (
        <section aria-label="Tus skills" className="sklist">
          {loadError && <p className="text-sm text-danger">{loadError}</p>}
          {skills === null && !loadError && <p className="py-6 text-center text-sm text-muted">Cargando…</p>}
          {skills?.length === 0 && (
            <div className="skempty">
              <p className="skempty__t">Aún no tienes skills</p>
              <p className="skempty__s">Crea la primera para que Maker pueda hacer cosas en tu app, como crear un pedido o consultar un estado.</p>
            </div>
          )}
          {skills?.map((s) => (
            <SkillCard
              key={s.id}
              s={s}
              onEdit={() => edit(s)}
              onChanged={async (message) => {
                if (message) setNotice(message);
                await refresh();
              }}
              onSecret={(value) => setSecret({ secret: value, slug: s.slug, rotated: true })}
            />
          ))}
        </section>
      )}

      {!editing && <VerifyHelp />}
    </div>
  );
}

function SkillForm({
  initial,
  isNew,
  keepSchema,
  onSave,
  onCancel,
}: {
  initial: SkillDraft;
  isNew: boolean;
  keepSchema: boolean;
  onSave: (d: SkillDraft) => Promise<string | undefined>;
  onCancel: () => void;
}) {
  const [d, setD] = useState<SkillDraft>(initial);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof SkillDraft>(k: K, v: SkillDraft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setField = (i: number, patch: Partial<SkillField>) => set("fields", d.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  const hint = descriptionHint(d.description);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isNew && !SLUG.test(d.slug.trim())) return setErr("El nombre necesita 2 a 64 caracteres: minúsculas, números y _, empezando por una letra.");
    if (d.description.trim().length < 10) return setErr("Cuéntale al asistente qué hace esta skill (mínimo 10 caracteres).");
    if (!/^https?:\/\//i.test(d.url.trim())) return setErr("La dirección debe empezar por https://");
    const problem = keepSchema ? undefined : fieldsProblem(d.fields);
    if (problem) return setErr(problem);
    if (!(d.timeoutSeconds >= 1 && d.timeoutSeconds <= 30)) return setErr("El tiempo máximo debe estar entre 1 y 30 segundos.");
    setBusy(true);
    setErr("");
    const message = await onSave(d);
    setBusy(false);
    if (message) setErr(message);
  };

  return (
    <form className="skform" onSubmit={submit} noValidate aria-label={isNew ? "Nueva skill" : "Editar skill"}>
      <div className="skform__top">
        <button type="button" className="skback" onClick={onCancel} disabled={busy}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m15 6-6 6 6 6" />
          </svg>
          Skills
        </button>
        <h2 className="skform__title">{isNew ? "Nueva skill" : initial.slug}</h2>
      </div>

      <div className="skform__body">
        <Field label="Nombre" hint={isNew ? "Minúsculas, números y _. Ej.: crear_servicio" : "El nombre no se puede cambiar."}>
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} className="input" placeholder="crear_servicio" value={d.slug} disabled={!isNew} onChange={(e) => set("slug", e.target.value)} />
          )}
        </Field>

        <Field label="¿Qué hace?" hint={hint ?? "Maker lo lee para decidir cuándo usarla. Di qué hace, cuándo usarla y cuándo no."}>
          {({ id, describedBy }) => (
            <textarea
              id={id}
              aria-describedby={describedBy}
              className="input min-h-24"
              placeholder="Crea un servicio de grúa. Úsala cuando la persona ya dio su dirección."
              value={d.description}
              onChange={(e) => set("description", e.target.value)}
            />
          )}
        </Field>

        <Field label="Dirección de tu servidor" hint="Recibe un POST firmado. Debe ser https y público.">
          {({ id, describedBy }) => (
            <input id={id} aria-describedby={describedBy} className="input" placeholder="https://api.tuapp.com/musk/crear-servicio" value={d.url} onChange={(e) => set("url", e.target.value)} />
          )}
        </Field>

        <fieldset className="skfields">
          <legend>Datos que necesita</legend>
          {keepSchema ? (
            <p className="text-sm text-muted">Esta skill tiene un esquema que este formulario no puede mostrar. Sus campos se conservan; puedes cambiar lo demás.</p>
          ) : (
            <>
              {d.fields.length === 0 && <p className="text-sm text-muted">Ninguno: Maker la llama sin datos.</p>}
              {d.fields.map((f, i) => (
                <div key={i} className="skfield">
                  <div className="skfield__row">
                    <input aria-label={`Nombre del dato ${i + 1}`} className="input" placeholder="direccion" value={f.name} onChange={(e) => setField(i, { name: e.target.value })} />
                    <select aria-label={`Tipo del dato ${i + 1}`} className="input" value={f.type} onChange={(e) => setField(i, { type: e.target.value as FieldType })}>
                      {Object.entries(FIELD_TYPES).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input aria-label={`Descripción del dato ${i + 1}`} className="input" placeholder="Qué dato es (ayuda a Maker)" value={f.description} onChange={(e) => setField(i, { description: e.target.value })} />
                  <div className="skfield__foot">
                    <label className="skfield__req">
                      <input type="checkbox" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} />
                      Obligatorio
                    </label>
                    <DangerBtn className="!h-8" onClick={() => set("fields", d.fields.filter((_, j) => j !== i))}>
                      Quitar
                    </DangerBtn>
                  </div>
                </div>
              ))}
              <button type="button" className="cbtn skfields__add" onClick={() => set("fields", [...d.fields, { ...NEW_FIELD }])}>
                + Agregar dato
              </button>
            </>
          )}
        </fieldset>

        <details className="skadv">
          <summary>Opciones avanzadas</summary>
          <div className="skadv__body">
            <Field label="Tiempo máximo (segundos)" hint="Entre 1 y 30. Si tu servidor tarda más, Maker recibe un aviso.">
              {({ id, describedBy }) => (
                <input id={id} aria-describedby={describedBy} type="number" min={1} max={30} className="input" value={d.timeoutSeconds} onChange={(e) => set("timeoutSeconds", Number(e.target.value))} />
              )}
            </Field>
            <Switch checked={d.idempotent} onChange={(v) => set("idempotent", v)} label="Se puede repetir sin efectos dobles" hint="Si tu servidor falla, volvemos a llamar una vez con el mismo webhook-id." />
          </div>
        </details>

        {err && (
          <p role="alert" className="text-sm text-danger">
            {err}
          </p>
        )}
      </div>

      <div className="skform__foot">
        <button className="cbtn" type="button" onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
        <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={busy}>
          {busy ? "Guardando…" : isNew ? "Crear skill" : "Guardar cambios"}
        </button>
      </div>
    </form>
  );
}

function SkillCard({ s, onEdit, onChanged, onSecret }: { s: Skill; onEdit: () => void; onChanged: (message?: string) => Promise<void>; onSecret: (secret: string) => void }) {
  const [sure, setSure] = useState<"delete" | "rotate" | null>(null);
  const [testing, setTesting] = useState(false);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const fields = schemaToFields(s.schema);
  // An MCP tool's description, address and fields come from its server and are changed there.
  const mcp = s.mcp ? { server: s.slug.split("__")[0], tool: s.mcp.tool } : null;

  const run = async (action: () => Promise<{ ok: boolean; message?: string }>, done?: string) => {
    setErr("");
    const r = await action();
    if (!r.ok) return setErr(r.message ?? "No pudimos completar la acción.");
    await onChanged(done);
  };

  return (
    <article className="skrow" data-open={open || undefined} data-off={!s.enabled || undefined} aria-label={`Skill ${s.slug}`}>
      <div className="skrow__head">
        <button type="button" className="skrow__main" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <span className="skrow__icon" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z" />
            </svg>
          </span>
          <span className="skrow__text">
            <code className="skrow__name">{s.slug}</code>
            {(mcp || s.confirm) && (
              <span className="text-xs text-subtle">
                {mcp ? `MCP · ${mcp.server}` : ""}
                {mcp && s.confirm ? " · " : ""}
                {s.confirm ? "pide confirmación" : ""}
              </span>
            )}
            <span className="skrow__desc">{s.description}</span>
          </span>
        </button>
        <Switchless enabled={s.enabled} onToggle={() => run(() => setSkillEnabled(s.id, !s.enabled), s.enabled ? `Apagamos «${s.slug}»: Maker ya no la ve.` : `Activamos «${s.slug}».`)} />
      </div>

      {open && (
        <div className="skrow__more">
          <p className="skrow__full">{s.description}</p>
          <dl className="skrow__meta">
            <div>
              <dt>Servidor</dt>
              <dd className="secret">{mcp ? `Herramienta «${mcp.tool}» de tu servidor MCP` : s.url}</dd>
            </div>
            <div>
              <dt>Datos</dt>
              <dd>{fields === null ? "Esquema avanzado" : fields.length === 0 ? "Sin datos" : fields.map((f) => f.name + (f.required ? "" : "?")).join(", ")}</dd>
            </div>
            <div>
              <dt>Ajustes</dt>
              <dd>
                {s.timeoutMs / 1000} s{s.idempotent ? " · repetible" : ""} · versión {s.version} · {fmtAgo(s.updatedAt)}
              </dd>
            </div>
          </dl>
          <div className="skrow__actions">
            {!mcp && (
              <button type="button" className="cbtn !h-9" onClick={onEdit}>
                Editar
              </button>
            )}
            <button type="button" className="cbtn !h-9" onClick={() => setTesting((v) => !v)} aria-expanded={testing}>
              Probar
            </button>
            {!mcp && (
              <button type="button" className="cbtn !h-9" onClick={() => setSure("rotate")}>
                Cambiar secreto
              </button>
            )}
            <DangerBtn className="!h-9" onClick={() => setSure("delete")}>
              Eliminar
            </DangerBtn>
          </div>
        </div>
      )}
      {sure === "rotate" && (
        <ConfirmDialog
          title={`¿Cambiar el secreto de «${s.slug}»?`}
          effects={["El secreto anterior deja de funcionar en el momento.", "Todo lo que lo use (tu sistema, tus automatizaciones) empezará a fallar hasta que pongas el nuevo."]}
          reversible="No se puede volver al secreto anterior. El nuevo se muestra una sola vez: cópialo antes de cerrar."
          confirmLabel="Cambiar secreto"
          onCancel={() => setSure(null)}
          onConfirm={() => {
            setSure(null);
            void rotateSkillSecret(s.id).then((r) => (r.ok ? (onSecret(r.data.secret), onChanged()) : setErr(r.message)));
          }}
        />
      )}
      {sure === "delete" && (
        <ConfirmDialog
          title={`¿Eliminar la habilidad «${s.slug}»?`}
          effects={["Los asistentes y Dots que la usan dejan de tenerla.", "Se borran su configuración y su secreto."]}
          reversible="No se puede deshacer. Si solo quieres que nadie la use por ahora, apágala en vez de eliminarla."
          confirmLabel="Eliminar habilidad"
          onCancel={() => setSure(null)}
          onConfirm={() => {
            setSure(null);
            void run(() => deleteSkill(s.id), `Eliminamos «${s.slug}».`);
          }}
        />
      )}
      {err && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      )}
      {open && testing && <TestPanel s={s} fields={fields} />}
    </article>
  );
}

/** A compact on/off, so a skill can be paused without deleting it. */
function Switchless({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={enabled} aria-label={enabled ? "Apagar la skill" : "Activar la skill"} onClick={onToggle} className="switch" data-on={enabled}>
      <span />
    </button>
  );
}

function TestPanel({ s, fields }: { s: Skill; fields: SkillField[] | null }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [raw, setRaw] = useState("{}");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [report, setReport] = useState<TestReport | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    let args: Record<string, unknown>;
    if (fields === null) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
        args = parsed as Record<string, unknown>;
      } catch {
        return setErr("Escribe un objeto JSON válido.");
      }
    } else {
      const built = testArguments(fields, values);
      if ("error" in built) return setErr(built.error);
      args = built.args;
    }
    setBusy(true);
    setErr("");
    setReport(null);
    const r = await testSkill(s.id, args);
    setBusy(false);
    if (r.ok) setReport(r.data);
    else setErr(r.message);
  };

  return (
    <form className="mt-4 grid gap-3 rounded-2xl border border-line bg-[var(--glass-solid)] p-4" onSubmit={send} aria-label={`Probar ${s.slug}`}>
      <p className="text-sm text-muted">
        Enviamos una llamada de prueba (<code>mode: &quot;test&quot;</code>) con datos inventados por ti, firmada igual que una real. Úsala para comprobar la dirección, la firma y la respuesta.
      </p>
      {fields === null ? (
        <textarea aria-label="Datos de prueba en JSON" className="input secret min-h-20 !py-2" value={raw} onChange={(e) => setRaw(e.target.value)} />
      ) : (
        fields.map((f) => (
          <Field key={f.name} label={`${f.name}${f.required ? "" : " (opcional)"}`} hint={f.description || undefined}>
            {({ id, describedBy }) =>
              f.type === "boolean" ? (
                <select id={id} aria-describedby={describedBy} className="input !py-2" value={values[f.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}>
                  <option value="">{f.required ? "No" : "Sin valor"}</option>
                  <option value="true">Sí</option>
                  <option value="false">No</option>
                </select>
              ) : (
                <input id={id} aria-describedby={describedBy} className="input !py-2" value={values[f.name] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))} />
              )
            }
          </Field>
        ))
      )}
      <div>
        <button className="cbtn cbtn--primary glass-pill" type="submit" disabled={busy}>
          {busy ? "Enviando…" : "Enviar prueba"}
        </button>
      </div>
      {err && (
        <p role="alert" className="text-sm text-danger">
          {err}
        </p>
      )}
      {report && (
        <div role="status" className="rounded-2xl border border-line px-4 py-3 text-sm">
          <p className="font-medium">
            {report.ok ? "Tu servidor respondió bien" : "La prueba falló"}
            {report.status !== null && ` · HTTP ${report.status}`} · {report.durationMs} ms
          </p>
          {report.message && <pre className="secret mt-2 max-h-48 overflow-auto text-[13px] whitespace-pre-wrap break-words text-muted">{report.message}</pre>}
        </div>
      )}
    </form>
  );
}

const SNIPPET = `import { createHmac, timingSafeEqual } from "node:crypto";

// secret: the whsec_... value shown when you created the skill
export function verify(secret, headers, rawBody) {
  const id = headers["webhook-id"];
  const ts = headers["webhook-timestamp"];
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // 5 min
  const key = Buffer.from(secret.replace("whsec_", ""), "base64");
  const expected = createHmac("sha256", key).update(\`\${id}.\${ts}.\${rawBody}\`).digest("base64");
  return headers["webhook-signature"].split(" ").some((s) => {
    const given = Buffer.from(s.split(",")[1] ?? "");
    return given.length === Buffer.byteLength(expected) && timingSafeEqual(given, Buffer.from(expected));
  });
}`;

function VerifyHelp() {
  return (
    <details className="glass panel">
      <summary className="cursor-pointer text-[15px] font-semibold">Cómo recibe tu servidor la llamada</summary>
      <div className="mt-3 grid gap-3 text-sm text-muted">
        <p>
          Maker hace un <b>POST</b> con JSON: <code>call_id</code>, <code>skill</code>, <code>version</code>, <code>arguments</code>, <code>conversation_id</code>, <code>run_id</code> y <code>mode</code> (<code>live</code> o <code>test</code>). Responde con un 2xx y un JSON con el resultado: eso es lo que lee el asistente.
        </p>
        <p>
          Verifica la firma de los encabezados <code>webhook-id</code>, <code>webhook-timestamp</code> y <code>webhook-signature</code> (Standard Webhooks) sobre el cuerpo <b>sin modificar</b> y rechaza lo que no coincida. El <code>webhook-id</code> es el mismo en los reintentos: úsalo para no repetir efectos.
        </p>
        <pre className="secret overflow-auto rounded-2xl border border-line bg-[var(--glass-solid)] p-3 text-[12.5px]">{SNIPPET}</pre>
      </div>
    </details>
  );
}
