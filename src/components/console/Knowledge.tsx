"use client";

import { useCallback, useRef, useState } from "react";
import {
  addSource,
  applySuggestion,
  CRM_PROVIDERS,
  dismissSuggestion,
  DRIVE_PROVIDERS,
  itemsLabel,
  knowledgeOf,
  relearnSource,
  removeSource,
  requestBeta,
  betaRequests,
  saveProfile,
  setBeta,
  SOURCE_KINDS,
  useKnowledge,
  type Profile,
  type SourceKind,
  type SourceView,
  type Suggestion,
} from "@/lib/knowledge";
import {
  activeKeys,
  keysOf,
  type Company,
  type Platform,
} from "@/lib/platform";
import { BotAvatar, Character } from "../character/Character";
import {
  DockFrame,
  FlowCanvas,
  FlowPanel,
  SheetFrame,
  StartCards,
  type FlowEdge,
  type FlowLayout,
  type FlowNode,
} from "./Flow";
import { ConfirmDialog, DangerBtn, fmtAgo, fmtNum } from "./ui";
import { useMinWidth } from "./useWide";

/* Brand knowledge (BETA): the company teaches Musk who it is; the super admin turns it on. */

const ICON: Record<SourceKind, React.ReactNode> = {
  web: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  ),
  crm: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden
    >
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20a6 6 0 0 1 12 0M16 4.5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5" />
    </svg>
  ),
  docs: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  ),
  drive: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  ),
};

const KIND_LABEL: Record<Suggestion["kind"], string> = {
  regla: "Regla",
  respuesta: "Respuesta",
  contenido: "Contenido",
};

/* ====================== Company ====================== */

type SourcePane = { kind: SourceKind; provider?: string } | null;

/** Brand colors of each source: tints only, no logos */
const TONE: Record<SourceKind, string> = {
  web: "#0ea5e9",
  crm: "#ff7a59",
  docs: "#6366f1",
  drive: "#1fa463",
};
const PROVIDER_TONE: Record<string, string> = {
  HubSpot: "#ff7a59",
  Salesforce: "#00a1e0",
  Pipedrive: "#1a9f5b",
  "Google Drive": "#1fa463",
  Notion: "#3f3f46",
};
const toneOf = (s: { kind: SourceKind; label: string }) =>
  s.kind === "crm" || s.kind === "drive"
    ? (PROVIDER_TONE[s.label] ?? TONE[s.kind])
    : TONE[s.kind];
const bigIcon = (k: SourceKind) => <span className="kicon">{ICON[k]}</span>;

export function CompanyKnowledge({ c }: { c: Company }) {
  const { st, now } = useKnowledge([c]);
  const k = knowledgeOf(st, c.id, now);
  const name = c.name.includes("@") ? "tu empresa" : c.name;
  const learning = k.sources.find((s) => s.status === "learning");
  const ready = k.sources.filter((s) => s.status === "ready");
  const [pane, setPane] = useState<SourcePane>(null);
  const close = useCallback(() => setPane(null), [setPane]);
  const profileRef = useRef<HTMLDivElement>(null);
  const sugRef = useRef<HTMLDivElement>(null);
  const wide = useMinWidth(1280);
  const [tab, setTab] = useState<"mapa" | "perfil" | "sugerencias">("mapa");

  if (!k.enabled) return <div className="wspage"><BetaPitch c={c} requestedAt={k.requestedAt} /></div>;

  const kinds = Object.keys(SOURCE_KINDS) as SourceKind[];
  const relearnAll = () => ready.forEach((s) => relearnSource(s.id));

  const layout = (narrow: boolean): FlowLayout => {
    const srcNodes: FlowNode[] = (
      k.sources.length ? k.sources : kinds.map(() => null)
    ).map((s, i) => {
      if (!s) {
        const kind = kinds[i];
        return {
          id: `g${kind}`,
          x: 0,
          y: 0,
          title: SOURCE_KINDS[kind].label,
          sub: "Conectar",
          icon: ICON[kind],
          tone: TONE[kind],
          ghost: true,
          onClick: () => setPane({ kind }),
          label: `Conectar ${SOURCE_KINDS[kind].label}`,
        };
      }
      return {
        id: s.id,
        x: 0,
        y: 0,
        title:
          s.kind === "crm" || s.kind === "drive"
            ? s.label
            : SOURCE_KINDS[s.kind].label,
        sub:
          s.status === "learning"
            ? `Leyendo… ${Math.round(s.progress * 100)}%`
            : s.kind === "crm" || s.kind === "drive"
              ? itemsLabel(s.kind, s.items)
              : s.label,
        icon: ICON[s.kind],
        tone: toneOf(s),
        state: s.status === "learning" ? "busy" : "live",
        progress: s.status === "learning" ? s.progress : undefined,
        onClick: () =>
          setPane({
            kind: s.kind,
            provider:
              s.kind === "crm" || s.kind === "drive" ? s.label : undefined,
          }),
        label: `${SOURCE_KINDS[s.kind].label}: ${s.label}`,
      };
    });
    const hub: FlowNode = {
      id: "musk",
      x: 0,
      y: 0,
      title: "Musk aprende",
      sub: learning
        ? `Leyendo ${learning.label}`
        : k.profile
          ? "Conoce tu marca"
          : "Esperando fuentes",
      icon: <BotAvatar size={36} />,
      tone: "#3b52ff",
      dark: true,
      state: learning ? "busy" : k.profile ? "live" : "warn",
      progress: learning ? learning.progress : undefined,
      label: "Musk aprende de tus fuentes",
    };
    const prof: FlowNode = {
      id: "prof",
      x: 0,
      y: 0,
      title: "Perfil de marca",
      sub: k.profile
        ? k.profile.sample
          ? "Por revisar"
          : "Revisado"
        : "Aún vacío",
      icon: <IconVoice />,
      tone: "#8b5cf6",
      ghost: !k.profile,
      state: k.profile ? (k.profile.sample ? "warn" : "live") : undefined,
      onClick: () =>
        wide
          ? setTab("perfil")
          : profileRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "start",
            }),
      label: "Ver el perfil de marca",
    };
    const sug: FlowNode = {
      id: "sug",
      x: 0,
      y: 0,
      title: "Sugerencias",
      sub: k.suggestions.length
        ? `${k.suggestions.length} ${k.suggestions.length === 1 ? "nueva" : "nuevas"}`
        : "Ninguna por ahora",
      icon: <IconBulb />,
      tone: "#f59e0b",
      ghost: !k.suggestions.length,
      badge: k.suggestions.length ? String(k.suggestions.length) : undefined,
      onClick: () =>
        wide
          ? setTab("sugerencias")
          : sugRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      label: "Ver las sugerencias",
    };
    const edges: FlowEdge[] = [
      ...srcNodes.map((n) => ({
        from: n.id,
        to: "musk",
        color: n.tone,
        dashed: n.ghost,
        active: n.state === "busy",
        onEdit: n.ghost ? undefined : n.onClick,
        editLabel: "Volver a leer o quitar",
      })),
      {
        from: "musk",
        to: "prof",
        color: "#8b5cf6",
        dashed: !k.profile,
        active: !!learning,
      },
      {
        from: "musk",
        to: "sug",
        color: "#f59e0b",
        dashed: !k.suggestions.length,
        active: !!learning,
      },
    ];
    const H = 148;
    if (narrow) {
      // phone: sources two by two on top, Musk in the middle, what it learned below
      const W = 156;
      srcNodes.forEach((n, i) => {
        n.w = W;
        n.x = (i % 2) * 192;
        n.y = Math.floor(i / 2) * (H + 20);
      });
      if (srcNodes.length % 2 === 1) srcNodes[srcNodes.length - 1].x = 96;
      const top = Math.ceil(srcNodes.length / 2) * (H + 20) + 40;
      hub.w = W;
      hub.x = 96;
      hub.y = top;
      prof.w = sug.w = W;
      prof.x = 0;
      sug.x = 192;
      prof.y = sug.y = top + H + 60;
      return {
        width: 348,
        height: prof.y + H,
        nodes: [...srcNodes, hub, prof, sug],
        edges,
      };
    }
    const gap = 20;
    const total = srcNodes.length * H + (srcNodes.length - 1) * gap;
    const height = Math.max(total, 2 * H + 48);
    srcNodes.forEach((n, i) => {
      n.x = 0;
      n.y = (height - total) / 2 + i * (H + gap);
    });
    hub.x = 340;
    hub.y = height / 2 - H / 2;
    prof.x = sug.x = 680;
    prof.y = height / 2 - H - 24;
    sug.y = height / 2 + 24;
    return { width: 848, height, nodes: [...srcNodes, hub, prof, sug], edges };
  };

  const groups = [
            {
              id: "web",
              title: "Sitio web",
              short: "Sitio",
              icon: ICON.web,
              items: [
                {
                  id: "web",
                  title: "Tu sitio",
                  sub: SOURCE_KINDS.web.hint,
                  icon: ICON.web,
                  tone: TONE.web,
                  onPick: () => setPane({ kind: "web" }),
                },
              ],
            },
            {
              id: "crm",
              title: "CRM",
              short: "CRM",
              icon: ICON.crm,
              items: CRM_PROVIDERS.map((pv) => ({
                id: pv,
                title: pv,
                sub: "Clientes, oportunidades y notas",
                icon: ICON.crm,
                tone: PROVIDER_TONE[pv],
                onPick: () => setPane({ kind: "crm", provider: pv }),
              })),
            },
            {
              id: "docs",
              title: "Documentos",
              short: "Docs",
              icon: ICON.docs,
              items: [
                {
                  id: "docs",
                  title: "Subir archivos",
                  sub: SOURCE_KINDS.docs.hint,
                  icon: ICON.docs,
                  tone: TONE.docs,
                  onPick: () => setPane({ kind: "docs" }),
                },
              ],
            },
            {
              id: "drive",
              title: "Drive y Notion",
              short: "Drive",
              icon: ICON.drive,
              items: DRIVE_PROVIDERS.map((pv) => ({
                id: pv,
                title: pv,
                sub: "Carpetas y espacios de trabajo",
                icon: ICON.drive,
                tone: PROVIDER_TONE[pv],
                onPick: () => setPane({ kind: "drive", provider: pv }),
              })),
            },
          ];

  if (wide) {
    const nSug = k.suggestions.length;
    const view = pane
      ? {
          title: SOURCE_KINDS[pane.kind].label,
          sub: SOURCE_KINDS[pane.kind].hint,
          icon: ICON[pane.kind],
          tone: pane.provider ? (PROVIDER_TONE[pane.provider] ?? TONE[pane.kind]) : TONE[pane.kind],
        }
      : null;
    return (
      <section className="kn wsroot" aria-label="Conocimiento de marca">
        <div className="flowwrap">
          <FlowPanel tiles title="Agrega una fuente" groups={groups} />
          <div className="kmain">
            <div className="kmain__bar">
              <div role="tablist" aria-label="Qué ver" className="ktabs">
                {(
                  [
                    ["mapa", "Mapa"],
                    ["perfil", "Perfil de marca"],
                    ["sugerencias", nSug ? `Sugerencias · ${nSug}` : "Sugerencias"],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} className="ktab" onClick={() => setTab(id)}>
                    {label}
                  </button>
                ))}
              </div>
              <p className="kmain__note">Vista previa: el aprendizaje es simulado y tus archivos no salen de este navegador.</p>
            </div>
            {tab === "mapa" && (
              <div className="kmain__body kmain__body--map">
                <FlowCanvas
          label="De dónde aprende Musk"
          layout={layout}
          run={{
            label: learning ? "Aprendiendo…" : "Volver a aprender",
            onClick: relearnAll,
            busy: !!learning || !ready.length,
          }}
          status={
            learning
              ? `Estoy leyendo ${learning.label}… ${Math.round(learning.progress * 100)}%`
              : k.profile
                ? `Ya conozco a ${name}. Revisa lo que aprendí y corrige lo que no suene a ustedes.`
                : "Conecta una fuente y aprendo cómo habla tu marca."
          }
        />
              </div>
            )}
            {tab === "perfil" && (
              <div className="kmain__body kmain__body--page">
                <ProfileCard c={c} profile={k.profile} learning={!!learning} readyCount={ready.length} />
              </div>
            )}
            {tab === "sugerencias" && (
              <div className="kmain__body kmain__body--page">
                <Suggestions c={c} list={k.suggestions} hasProfile={!!k.profile} />
              </div>
            )}
          </div>
          <aside className="fdock sheet glass" aria-label="Inspector">
            {view ? (
              <DockFrame key={`${pane?.kind}${pane?.provider ?? ""}`} title={view.title} sub={view.sub} icon={view.icon} tone={view.tone} onClose={close}>
                <SourceSheet key={`${pane?.kind}${pane?.provider ?? ""}`} kind={pane!.kind} initialProvider={pane!.provider} company={c} sources={k.sources.filter((x) => x.kind === pane!.kind)} onDone={close} />
              </DockFrame>
            ) : (
              <div className="ksum">
                <div className="ksum__musk">
                  <Character state={learning ? "thinking" : "idle"} mood={k.profile && !learning ? "happy" : "neutral"} size={84} interactive={false} label="Musk" />
                  <div>
                    <h2 className="ksum__title">{learning ? "Leyendo tus fuentes…" : k.profile ? `Ya conozco a ${name}` : "Enséñame sobre tu marca"}</h2>
                    <p className="ksum__sub">
                      {learning ? `${learning.label} · ${Math.round(learning.progress * 100)}%` : k.profile ? "Revisa lo que aprendí y corrige lo que no suene a ustedes." : "Conecta una fuente y aprendo cómo habla tu empresa."}
                    </p>
                  </div>
                </div>
                <ol className="ksum__steps">
                  <li data-done={ready.length > 0}>
                    <span className="ksum__dot" aria-hidden>{ready.length > 0 ? "✓" : "1"}</span>
                    <span>
                      <b>Conecta fuentes</b>
                      <small>{k.sources.length ? `${ready.length} lista${ready.length === 1 ? "" : "s"} de ${k.sources.length}` : "Elige una en el panel de la izquierda"}</small>
                    </span>
                  </li>
                  <li data-done={!!k.profile}>
                    <span className="ksum__dot" aria-hidden>{k.profile ? "✓" : "2"}</span>
                    <span>
                      <b>Revisa tu perfil de marca</b>
                      <small>{k.profile ? (k.profile.sample ? "Por revisar" : "Revisado") : "Aparece cuando termine de leer"}</small>
                      {k.profile && (
                        <button type="button" className="ksum__link" onClick={() => setTab("perfil")}>Abrir perfil</button>
                      )}
                    </span>
                  </li>
                  <li data-done={false}>
                    <span className="ksum__dot" aria-hidden>3</span>
                    <span>
                      <b>Acepta sugerencias</b>
                      <small>{nSug ? `${nSug} ${nSug === 1 ? "nueva" : "nuevas"} para ti` : "Ninguna por ahora"}</small>
                      {nSug > 0 && (
                        <button type="button" className="ksum__link" onClick={() => setTab("sugerencias")}>Ver sugerencias</button>
                      )}
                    </span>
                  </li>
                </ol>
                <button type="button" className="cbtn cbtn--primary glass-pill ksum__cta" onClick={relearnAll} disabled={!!learning || !ready.length}>
                  {learning ? "Aprendiendo…" : "Volver a aprender"}
                </button>
              </div>
            )}
          </aside>
        </div>
      </section>
    );
  }

  return (
    <div className="wspage">
    <section className="kn" aria-label="Conocimiento de marca">
      <StartCards
        musk={
          <Character
            state={learning ? "thinking" : "idle"}
            mood={k.profile && !learning ? "happy" : "neutral"}
            size={92}
            interactive={false}
            label="Musk"
          />
        }
        cards={kinds.map((kind) => {
          const n = k.sources.filter((s) => s.kind === kind).length;
          return {
            id: kind,
            icon: bigIcon(kind),
            tone: TONE[kind],
            title:
              kind === "web"
                ? "Lee tu sitio web"
                : kind === "crm"
                  ? "Conecta tu CRM"
                  : kind === "docs"
                    ? "Sube tus presentaciones"
                    : "Abre tu Drive o Notion",
            meta: n
              ? `${n} ${n === 1 ? "conectada" : "conectadas"}`
              : SOURCE_KINDS[kind].hint,
            done: n > 0,
            onClick: () => setPane({ kind }),
          };
        })}
      />

      <div className="flowwrap">
        <FlowCanvas
          label="De dónde aprende Musk"
          layout={layout}
          run={{
            label: learning ? "Aprendiendo…" : "Volver a aprender",
            onClick: relearnAll,
            busy: !!learning || !ready.length,
          }}
          status={
            learning
              ? `Estoy leyendo ${learning.label}… ${Math.round(learning.progress * 100)}%`
              : k.profile
                ? `Ya conozco a ${name}. Revisa lo que aprendí y corrige lo que no suene a ustedes.`
                : "Conecta una fuente y aprendo cómo habla tu marca."
          }
        />
        <FlowPanel title="Agrega una fuente" groups={groups} />
      </div>
      <p className="kn__note">
        Vista previa: el aprendizaje es simulado hasta que el backend esté
        conectado. Tus archivos no salen de este navegador.
      </p>

      <div className="today__grid">
        <div ref={profileRef} className="grid">
          <ProfileCard
            c={c}
            profile={k.profile}
            learning={!!learning}
            readyCount={ready.length}
          />
        </div>
        <div ref={sugRef} className="grid">
          <Suggestions c={c} list={k.suggestions} hasProfile={!!k.profile} />
        </div>
      </div>

      {pane && (
        <SheetFrame
          title={SOURCE_KINDS[pane.kind].label}
          sub={SOURCE_KINDS[pane.kind].hint}
          icon={ICON[pane.kind]}
          tone={
            pane.provider
              ? (PROVIDER_TONE[pane.provider] ?? TONE[pane.kind])
              : TONE[pane.kind]
          }
          onClose={close}
        >
          <SourceSheet
            key={`${pane.kind}${pane.provider ?? ""}`}
            kind={pane.kind}
            initialProvider={pane.provider}
            company={c}
            sources={k.sources.filter((s) => s.kind === pane.kind)}
            onDone={close}
          />
        </SheetFrame>
      )}
    </section>
    </div>
  );
}

const IconVoice = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M4 5h16v11H9l-5 4z" />
    <path d="M8 9.5h8M8 12.5h5" />
  </svg>
);
const IconBulb = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z" />
  </svg>
);

/** Without the beta: what it is, why it helps, and one button to ask for it. */
function BetaPitch({
  c,
  requestedAt,
}: {
  c: Company;
  requestedAt: number | null;
}) {
  const name = c.name.includes("@") ? "tu empresa" : c.name;
  const perks = [
    {
      t: "Suena como ustedes",
      d: "Musk aprende su tono y sus palabras, y responde con su propuesta de valor, no con frases genéricas.",
    },
    {
      t: "Responde con lo que ya saben",
      d: "Lee su sitio, sus presentaciones y su CRM, así no improvisa precios, plazos ni procesos.",
    },
    {
      t: "Te dice qué mejorar",
      d: "Detecta preguntas que nadie responde y mensajes que no coinciden, y te propone cómo arreglarlos.",
    },
  ];
  return (
    <section className="kpitch" aria-label="Conocimiento de marca">
      <div className="kpitch__lead card glass">
        <span className="kpitch__orb">
          <Character
            state="idle"
            mood={requestedAt ? "happy" : "neutral"}
            size={64}
            interactive={false}
          />
        </span>
        <div className="min-w-0">
          <span className="beta !ml-0">Beta</span>
          <h2 className="kpitch__title">Enséñale a Musk cómo es {name}</h2>
          <p className="kpitch__text">
            Conecta tu sitio web, tu CRM y tus documentos. Musk aprende tu
            propuesta de valor y tu voz, y la usa al responder a tus clientes.
          </p>
          {requestedAt ? (
            <p className="kpitch__sent" role="status">
              <IconCheckSmall /> Solicitud enviada {fmtAgo(requestedAt)}. El
              equipo de Musk te avisará aquí cuando la activen.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className="cbtn cbtn--primary glass-pill"
                onClick={() => requestBeta(c.id)}
              >
                Pedir acceso a la beta
              </button>
              <span className="text-xs text-subtle">
                Sin costo mientras esté en beta. Puedes quitar tus fuentes
                cuando quieras.
              </span>
            </div>
          )}
        </div>
      </div>
      <div className="kpitch__perks">
        {perks.map((p) => (
          <div key={p.t} className="card glass">
            <b>{p.t}</b>
            <p>{p.d}</p>
          </div>
        ))}
      </div>
      <div className="kn__sources kn__sources--ghost" aria-hidden>
        {(Object.keys(SOURCE_KINDS) as SourceKind[]).map((kind) => (
          <div key={kind} className="ksrc card glass">
            <div className="ksrc__head">
              <span className="ksrc__icon">{ICON[kind]}</span>
              <div className="min-w-0">
                <h3 className="ksrc__title">{SOURCE_KINDS[kind].label}</h3>
                <p className="ksrc__hint">{SOURCE_KINDS[kind].hint}</p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const IconCheckSmall = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);

function SourceSheet({
  kind,
  company,
  sources,
  initialProvider,
  onDone,
}: {
  kind: SourceKind;
  company: Company;
  sources: SourceView[];
  initialProvider?: string;
  onDone: () => void;
}) {
  const [url, setUrl] = useState(
    company.domain && !company.domain.includes("@")
      ? `https://${company.domain}`
      : "",
  );
  const [provider, setProvider] = useState<string>(
    initialProvider ?? (kind === "crm" ? CRM_PROVIDERS[0] : DRIVE_PROVIDERS[0]),
  );
  const [files, setFiles] = useState<File[]>([]);
  const [err, setErr] = useState("");
  const [askSrc, setAskSrc] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const connect = () => {
    setErr("");
    if (kind === "web") {
      let u: URL;
      try {
        u = new URL(/^https?:\/\//.test(url) ? url : `https://${url}`);
      } catch {
        return setErr("Revisa la dirección: parece incompleta.");
      }
      if (!u.hostname.includes("."))
        return setErr("Revisa la dirección: parece incompleta.");
      addSource(
        company.id,
        "web",
        u.hostname,
        18 + Math.round(Math.random() * 40),
      );
    } else if (kind === "docs") {
      if (!files.length) return setErr("Elige al menos un archivo.");
      addSource(
        company.id,
        "docs",
        files.length === 1
          ? files[0].name
          : `${files[0].name} y ${files.length - 1} más`,
        files.length,
      );
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
    } else {
      addSource(
        company.id,
        kind,
        provider,
        kind === "crm"
          ? 120 + Math.round(Math.random() * 600)
          : 12 + Math.round(Math.random() * 60),
      );
    }
    onDone();
  };

  return (
    <div className="ksheet">
      {sources.length > 0 && (
        <ul className="ksrc__list">
          {sources.map((s) => (
            <li key={s.id}>
              <div className="flex items-center justify-between gap-2">
                <b className="truncate" title={s.label}>
                  {s.label}
                </b>
                <span className="ksrc__state" data-state={s.status}>
                  {s.status === "learning"
                    ? `${Math.round(s.progress * 100)}%`
                    : "Listo"}
                </span>
              </div>
              {s.status === "learning" ? (
                <span
                  className="kbar"
                  aria-label={`Leyendo ${s.label}`}
                  role="progressbar"
                  aria-valuenow={Math.round(s.progress * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <i style={{ width: `${Math.max(4, s.progress * 100)}%` }} />
                </span>
              ) : (
                <div className="ksrc__meta">
                  <span>
                    {itemsLabel(s.kind, s.items)} · {fmtAgo(s.addedAt)}
                  </span>
                  <span className="flex gap-3">
                    <button type="button" onClick={() => relearnSource(s.id)}>
                      Volver a leer
                    </button>
                    <DangerBtn className="ksrc__rm" onClick={() => setAskSrc(s.id)}>
                      Quitar
                    </DangerBtn>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="ksrc__form">
        {kind === "web" && (
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Dirección de tu sitio</span>
            <input
              className="input !py-2.5"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://tuempresa.com"
              inputMode="url"
              autoFocus
            />
          </label>
        )}
        {(kind === "crm" || kind === "drive") && (
          <div className="grid gap-1.5 text-sm">
            <span className="text-muted">
              {kind === "crm"
                ? "¿Qué CRM usan?"
                : "¿Dónde guardan sus archivos?"}
            </span>
            <div className="qseg w-fit" role="group">
              {(kind === "crm" ? CRM_PROVIDERS : DRIVE_PROVIDERS).map((pv) => (
                <button
                  key={pv}
                  type="button"
                  aria-pressed={provider === pv}
                  onClick={() => setProvider(pv)}
                >
                  {pv}
                </button>
              ))}
            </div>
            <span className="text-xs text-subtle">
              Te pediremos permiso en {provider}. Musk solo lee; nunca cambia
              nada.
            </span>
          </div>
        )}
        {kind === "docs" && (
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted">Presentaciones, PDF o Word</span>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".pdf,.ppt,.pptx,.key,.doc,.docx,.txt,.md"
              className="kfile"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
            {files.length > 0 && (
              <span className="text-xs text-subtle">
                {files.length === 1
                  ? files[0].name
                  : `${files.length} archivos`}
              </span>
            )}
          </label>
        )}
        {err && <p className="text-sm text-[var(--danger)]">{err}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            className="cbtn cbtn--primary glass-pill"
            onClick={connect}
          >
            {kind === "docs" ? "Subir y aprender" : "Conectar"}
          </button>
          <button type="button" className="cbtn" onClick={onDone}>
            Cancelar
          </button>
        </div>
      </div>
      {askSrc && (
        <ConfirmDialog
          title={`¿Quitar «${sources.find((x) => x.id === askSrc)?.label ?? "esta fuente"}»?`}
          effects={["Musk deja de leerla para aprender cómo habla tu marca.", "Se quita de tu lista de fuentes."]}
          reversible="Puedes volver a conectarla, pero tendrá que leerse otra vez desde cero. Lo que Musk ya aprendió en tu perfil de marca no se borra."
          confirmLabel="Quitar fuente"
          onCancel={() => setAskSrc(null)}
          onConfirm={() => (removeSource(askSrc), setAskSrc(null))}
        />
      )}
    </div>
  );
}

function ProfileCard({
  c,
  profile,
  learning,
  readyCount,
}: {
  c: Company;
  profile: Profile | null;
  learning: boolean;
  readyCount: number;
}) {
  const [edit, setEdit] = useState<keyof Profile | null>(null);
  const [draft, setDraft] = useState("");
  if (!profile) {
    return (
      <div className="card glass kprof">
        <div className="tile__head">
          <h2 className="tile__title">Lo que Musk aprendió</h2>
        </div>
        <div className="kprof__empty">
          {learning ? <span className="kshimmer" aria-hidden /> : null}
          <p className="text-sm text-muted">
            {learning
              ? "Leyendo… en unos segundos verás su propuesta de valor, su público y su tono."
              : "Conecta una fuente y aquí verás su propuesta de valor, su público y su tono."}
          </p>
        </div>
      </div>
    );
  }

  const field = (key: "valueProp" | "audience", label: string) => (
    <div className="kfield">
      <div className="kfield__head">
        <span>{label}</span>
        {edit !== key && (
          <button
            type="button"
            onClick={() => {
              setEdit(key);
              setDraft(profile[key]);
            }}
          >
            Corregir
          </button>
        )}
      </div>
      {edit === key ? (
        <div className="grid gap-2">
          <textarea
            className="input !py-2.5 !text-[15px]"
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            autoFocus
          />
          <div className="flex gap-2">
            <button
              type="button"
              className="cbtn cbtn--primary glass-pill"
              disabled={!draft.trim()}
              onClick={() => {
                saveProfile(c.id, { [key]: draft.trim() });
                setEdit(null);
              }}
            >
              Guardar
            </button>
            <button
              type="button"
              className="cbtn"
              onClick={() => setEdit(null)}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <p>{profile[key]}</p>
      )}
    </div>
  );

  return (
    <div className="card glass kprof">
      <div className="tile__head">
        <h2 className="tile__title">Lo que Musk aprendió</h2>
        <span className="text-xs text-subtle">
          de {readyCount} {readyCount === 1 ? "fuente" : "fuentes"}
          {profile.sample && " · ejemplo"}
        </span>
      </div>
      {field("valueProp", "Propuesta de valor")}
      {field("audience", "A quién le hablan")}
      <div className="kfield">
        <div className="kfield__head">
          <span>Tono</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {profile.tone.map((t) => (
            <span key={t} className="ktag">
              {t}
            </span>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="kfield">
          <div className="kfield__head">
            <span>Mensajes clave</span>
          </div>
          <ul className="klist">
            {profile.messages.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
        <div className="kfield">
          <div className="kfield__head">
            <span>Evitar</span>
          </div>
          <ul className="klist klist--avoid">
            {profile.avoid.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Suggestions({
  c,
  list,
  hasProfile,
}: {
  c: Company;
  list: Suggestion[];
  hasProfile: boolean;
}) {
  return (
    <div className="card glass ksug">
      <div className="tile__head">
        <h2 className="tile__title">Sugerencias de Musk</h2>
        <span className="text-xs text-subtle">
          {list.length ? `${list.length} nuevas` : ""}
        </span>
      </div>
      {list.length === 0 ? (
        <p className="card__note">
          {hasProfile
            ? "Nada nuevo por ahora. Conecta otra fuente y te traigo más ideas."
            : "Cuando aprenda de tus fuentes, te propondré reglas, respuestas y contenidos."}
        </p>
      ) : (
        <ul className="ksug__list">
          {list.map((s) => (
            <li key={s.id}>
              <span className="ksug__kind" data-kind={s.kind}>
                {KIND_LABEL[s.kind]} · de{" "}
                {SOURCE_KINDS[s.from].label.toLowerCase()}
              </span>
              <b>{s.title}</b>
              <p>{s.body}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="cbtn cbtn--primary glass-pill !h-9"
                  onClick={() => applySuggestion(s.id, c)}
                >
                  {s.kind === "regla" ? "Agregar a mis reglas" : "Aplicar"}
                </button>
                <button
                  type="button"
                  className="cbtn !h-9"
                  onClick={() => dismissSuggestion(s.id)}
                >
                  Descartar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Small summary for the company's Hoy card */
export function useCompanyKnowledge(c: Company) {
  const { st, now } = useKnowledge([c]);
  return knowledgeOf(st, c.id, now);
}

/* ====================== Super admin ====================== */

export function AdminKnowledge({ p }: { p: Platform }) {
  const { st, now } = useKnowledge(p.companies);
  const companies = p.companies.filter((c) => c.status === "approved");
  const asked = new Map(betaRequests(st).map((r) => [r.companyId, r.at]));
  const rows = companies
    .map((c) => ({
      c,
      k: knowledgeOf(st, c.id, now),
      askedAt: asked.get(c.id) ?? null,
    }))
    .sort((a, b) => (a.askedAt ? 0 : 1) - (b.askedAt ? 0 : 1));
  const on = rows.filter((r) => r.k.enabled);
  const sources = on.reduce((a, r) => a + r.k.sources.length, 0);
  const profiles = on.filter((r) => r.k.profile).length;

  return (
    <section className="today" aria-label="Conocimiento de marca">
      <p className="kn__intro">
        Las empresas conectan su sitio, su CRM y sus documentos para que Musk
        aprenda su propuesta de valor y su voz. Activa la beta empresa por
        empresa.
      </p>
      <div className="kpis glass">
        <div className="kpi">
          <p className="tile__label">Con la beta</p>
          <p className="tile__n">{fmtNum(on.length)}</p>
          <p className="tile__hint">
            {asked.size
              ? `${asked.size} ${asked.size === 1 ? "pide" : "piden"} acceso`
              : `de ${companies.length} empresas activas`}
          </p>
        </div>
        <div className="kpi">
          <p className="tile__label">Fuentes conectadas</p>
          <p className="tile__n">{fmtNum(sources)}</p>
          <p className="tile__hint">sitio, CRM, documentos, Drive</p>
        </div>
        <div className="kpi">
          <p className="tile__label">Marcas aprendidas</p>
          <p className="tile__n">{fmtNum(profiles)}</p>
          <p className="tile__hint">con perfil listo</p>
        </div>
      </div>

      <div className="wq glass">
        <div className="wq__head">
          <h2 className="wq__title">Empresas</h2>
          <span className="text-xs text-subtle">
            solo las activas pueden usar la beta
          </span>
        </div>
        {rows.length === 0 ? (
          <p className="qempty">Aún no hay empresas activas.</p>
        ) : (
          <ul className="qlist">
            {rows.map(({ c, k, askedAt }) => {
              const state = askedAt
                ? `Pidió acceso ${fmtAgo(askedAt)}`
                : !k.enabled
                  ? "Apagada"
                  : k.learning
                    ? "Aprendiendo"
                    : k.profile
                      ? "Marca aprendida"
                      : k.sources.length
                        ? "Leyendo"
                        : "Sin fuentes";
              return (
                <li key={c.id}>
                  <div className="krow">
                    <span className="qrow__av" aria-hidden>
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="qrow__t">
                      <b>{c.name}</b>
                      <small>
                        {k.sources.length
                          ? k.sources
                              .map((s) => SOURCE_KINDS[s.kind].label)
                              .filter((v, i, a) => a.indexOf(v) === i)
                              .join(" · ")
                          : c.domain}{" "}
                        · {activeKeys(keysOf(p, c.id)).length} keys
                      </small>
                    </span>
                    <span
                      className="kstate"
                      data-on={k.enabled}
                      data-ready={!!k.profile}
                      data-asked={!!askedAt}
                    >
                      {state}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={k.enabled}
                      aria-label={`Beta de conocimiento para ${c.name}`}
                      className="ktoggle"
                      onClick={() => setBeta(c.id, !k.enabled)}
                    >
                      <i />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
