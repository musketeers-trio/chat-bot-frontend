"use client";

import "@/app/login.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { homeFor, login, register, useSession } from "@/lib/auth";
import { useApplyLook } from "@/lib/settings";
import { LightBars } from "../LightBars";
import { ThemeToggle } from "../ThemeToggle";
import { BotAvatar, Character } from "../character/Character";

type Phase = "idle" | "email" | "password" | "loading" | "ok" | "error";

/* ---------- the apps around Musk ---------- */
const W = 560;
const H = 500;
const CENTER = { x: W / 2, y: H / 2 };
const CHIPS = [
  { name: "Pedidos", meta: "skill http", x: 100, y: 92, bob: 6.2 },
  { name: "Citas", meta: "servidor mcp", x: 468, y: 74, bob: 7.1 },
  { name: "Soporte", meta: "webhook", x: 76, y: 262, bob: 5.6 },
  { name: "Facturas", meta: "skill http", x: 494, y: 266, bob: 6.6 },
  { name: "Inventario", meta: "skill http", x: 158, y: 434, bob: 7.4 },
  { name: "CRM", meta: "servidor mcp", x: 424, y: 424, bob: 5.9 },
] as const;

/** Soft curve from Musk to each app (alternating the bend so lines don't fan out evenly). */
const PATHS = CHIPS.map((c, i) => {
  const mx = (CENTER.x + c.x) / 2;
  const my = (CENTER.y + c.y) / 2;
  const dx = c.x - CENTER.x;
  const dy = c.y - CENTER.y;
  const bend = (i % 2 === 0 ? 1 : -1) * 0.16;
  return `M${CENTER.x} ${CENTER.y} Q${(mx - dy * bend).toFixed(1)} ${(my + dx * bend).toFixed(1)} ${c.x} ${c.y}`;
});

const LOOK_AT_CARD: [number, number] = [0.9, 0.25];
const LOOK_DOWN: [number, number] = [0, 0.9];
const isDesktop = () => window.matchMedia("(min-width: 1024px)").matches;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Login({ mode = "login" }: { mode?: "login" | "register" }) {
  const signup = mode === "register";
  useApplyLook();
  const router = useRouter();
  const session = useSession();
  const ids = { name: useId(), email: useId(), password: useId(), error: useId() };

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [fieldErr, setFieldErr] = useState<{ name?: string; email?: string; password?: string }>({});
  const [formErr, setFormErr] = useState("");
  const [shake, setShake] = useState(false);
  const [company, setCompany] = useState("");
  const [gaze, setGaze] = useState<[number, number] | null>(null);

  // Next keeps this screen alive (hidden) while you are in the chat, so after
  // "Salir" it would come back in its "ok" state. Reset it when the session ends.
  const [prevSession, setPrevSession] = useState(session);
  if (session !== prevSession) {
    setPrevSession(session);
    if (session === null) {
      setName("");
      setEmail("");
      setPassword("");
      setShow(false);
      setPhase("idle");
      setFieldErr({});
      setFormErr("");
      setShake(false);
      setCompany("");
      setGaze(null);
    }
  }

  // Already signed in: nothing to do here
  useEffect(() => {
    if (session && phase !== "ok" && phase !== "loading") router.replace(homeFor(session.role));
  }, [session, phase, router]);

  // Desktop: start typing right away. On phones the keyboard would cover the screen.
  useEffect(() => {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) (signup ? nameRef : emailRef).current?.focus();
    return () => abort.current?.abort();
  }, [signup]);

  const busy = phase === "loading" || phase === "ok";

  const validate = () => {
    const next: { name?: string; email?: string; password?: string } = {};
    if (signup && name.trim().length < 2) next.name = "Escribe el nombre de tu empresa.";
    if (!email.trim()) next.email = "Escribe tu correo de trabajo.";
    else if (!EMAIL_RE.test(email.trim())) next.email = "Revisa el correo: parece incompleto.";
    if (!password) next.password = "Escribe tu contraseña.";
    else if (signup && password.length < 8) next.password = "Usa al menos 8 caracteres.";
    setFieldErr(next);
    return next;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFormErr("");
    const errs = validate();
    if (errs.name || errs.email || errs.password) {
      setPhase("error");
      setShake(true);
      setTimeout(() => setShake(false), 520);
      (errs.name ? nameRef : errs.email ? emailRef : passRef).current?.focus();
      return;
    }
    setPhase("loading");
    setGaze(null);
    abort.current = new AbortController();
    try {
      const s = signup ? await register({ company: name, email, password }, abort.current.signal) : await login({ email, password }, abort.current.signal);
      setCompany(s.company);
      setPhase("ok");
      // let the apps light up one by one before entering
      setTimeout(() => router.replace(homeFor(s.role)), isDesktop() ? 1500 : 800);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setFormErr(err instanceof ApiError ? err.message : "No pudimos conectar. Inténtalo de nuevo.");
      setPhase("error");
      setShake(true);
      setTimeout(() => setShake(false), 520);
      passRef.current?.focus();
      passRef.current?.select();
    }
  };

  /* ---------- how Musk reacts ---------- */
  const eyesShut = phase === "password" && !show;
  const botState = phase === "loading" ? "thinking" : phase === "email" ? "listening" : "idle";
  const mood = phase === "error" ? "ouch" : phase === "ok" || eyesShut ? "happy" : "neutral";
  const say = useMemo(() => {
    switch (phase) {
      case "email":
        return "Te escucho…";
      case "password":
        return show ? "Ahora sí te veo. Cuidado con quién mira" : "No miro, lo prometo";
      case "loading":
        return "Verificando…";
      case "ok":
        if (signup) return company ? `¡Gracias, ${company}! Ya tenemos tu solicitud` : "¡Gracias! Ya tenemos tu solicitud";
        return company ? `¡Listo, ${company}! Conectando tus apps` : "¡Listo! Conectando tus apps";
      case "error":
        return "Uy, revisa los datos";
      default:
        return signup ? "¡Hola! Cuéntame de tu empresa" : "¡Hola! Entra para conectar tus apps";
    }
  }, [phase, show, company, signup]);

  const focusField = (which: "email" | "password") => {
    if (busy) return;
    setPhase(which);
    setGaze(which === "email" || show ? (isDesktop() ? LOOK_AT_CARD : LOOK_DOWN) : null);
  };
  const blurField = () => {
    if (busy) return;
    // keep the reaction to an error until the next interaction
    setPhase((p) => (p === "error" ? p : "idle"));
    setGaze(null);
  };

  const lightMood = phase === "loading" ? "thinking" : phase === "ok" ? "speaking" : phase === "email" ? "listening" : "idle";

  return (
    <main className="login">
      <div className="login__theme">
        <ThemeToggle />
      </div>

      {/* Stage */}
      <section className="login__stage" aria-hidden={false}>
        <div className="slide-in-left flex items-center gap-2.5">
          <BotAvatar size={32} />
          <span className="text-lg font-semibold tracking-tight">Musk</span>
        </div>

        <div className="net" data-phase={phase} aria-hidden>
          <svg className="net__lines" viewBox={`0 0 ${W} ${H}`} fill="none">
            {PATHS.map((d, i) => (
              <g key={i}>
                <path className="net__base" d={d} />
                <path className="net__flow" d={d} style={{ animationDelay: `${-i * 0.37}s` }} />
              </g>
            ))}
          </svg>

          <div className="net__core">
            <Character
              state={botState}
              mood={mood}
              size={156}
              interactive={false}
              gaze={gaze}
              intro
              label="Musk"
            />
          </div>

          {CHIPS.map((c, i) => (
            <div
              key={c.name}
              className="chip"
              style={{ left: `${(c.x / W) * 100}%`, top: `${(c.y / H) * 100}%`, ["--i" as string]: i, ["--bob" as string]: `${c.bob}s` }}
            >
              <div className="chip__in glass">
                <span className="chip__dot" />
                <span className="chip__name">{c.name}</span>
              </div>
            </div>
          ))}

          <p key={say} className="say glass">
            {say}
          </p>
        </div>

        <div className="login__headline rise" style={{ animationDelay: "0.25s" }}>
          <p className="login__eyebrow">Asistentes para tu producto</p>
          <h2 className="login__title">
            Conecta tus apps.
            <br />
            <span className="text-gradient">Dale voz a tu negocio.</span>
          </h2>
          <p className="max-w-[460px] text-[15px] text-muted">
            Musk usa tus propias herramientas y tus propias keys. Tus datos no se mezclan con los de nadie.
          </p>
        </div>
      </section>

      {/* Card */}
      <section className="login__side">
        <div className="login-card glass rise" data-shake={shake} style={{ animationDelay: "0.1s" }}>
          <h1 className="mt-2 text-[28px] leading-tight font-semibold tracking-tight">{signup ? "Solicita acceso" : "Inicia sesión"}</h1>
          <p className="mt-1.5 text-[15px] text-muted">
            {signup ? "Cuéntanos de tu empresa. El equipo de Musk la revisa y te abre la consola." : "Entra para conectar tus apps y configurar a Musk."}
          </p>

          <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
            {signup && (
              <div>
                <label htmlFor={ids.name} className="mb-1.5 block text-sm font-medium">
                  Nombre de la empresa
                </label>
                <input
                  ref={nameRef}
                  id={ids.name}
                  autoComplete="organization"
                  placeholder="Mi empresa"
                  value={name}
                  disabled={busy}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErr.name) setFieldErr((f) => ({ ...f, name: undefined }));
                  }}
                  onFocus={() => focusField("email")}
                  onBlur={blurField}
                  aria-invalid={fieldErr.name ? true : undefined}
                  aria-describedby={fieldErr.name ? `${ids.name}-err` : undefined}
                  className="input !py-3 !text-[15px]"
                />
                {fieldErr.name && (
                  <p id={`${ids.name}-err`} className="field-error">
                    {fieldErr.name}
                  </p>
                )}
              </div>
            )}
            <div>
              <label htmlFor={ids.email} className="mb-1.5 block text-sm font-medium">
                Correo de trabajo
              </label>
              <input
                ref={emailRef}
                id={ids.email}
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="tu@empresa.com"
                value={email}
                disabled={busy}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErr.email) setFieldErr((f) => ({ ...f, email: undefined }));
                }}
                onFocus={() => focusField("email")}
                onBlur={blurField}
                aria-invalid={fieldErr.email ? true : undefined}
                aria-describedby={fieldErr.email ? `${ids.email}-err` : undefined}
                className="input !py-3 !text-[15px]"
              />
              {fieldErr.email && (
                <p id={`${ids.email}-err`} className="field-error">
                  {fieldErr.email}
                </p>
              )}
            </div>

            <div>
              <label htmlFor={ids.password} className="mb-1.5 block text-sm font-medium">
                Contraseña
              </label>
              <div className="relative">
                <input
                  ref={passRef}
                  id={ids.password}
                  type={show ? "text" : "password"}
                  autoComplete={signup ? "new-password" : "current-password"}
                  placeholder={signup ? "Mínimo 8 caracteres" : "Tu contraseña"}
                  value={password}
                  disabled={busy}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErr.password) setFieldErr((f) => ({ ...f, password: undefined }));
                  }}
                  onFocus={() => focusField("password")}
                  onBlur={blurField}
                  aria-invalid={fieldErr.password ? true : undefined}
                  aria-describedby={[fieldErr.password ? `${ids.password}-err` : "", formErr ? ids.error : ""].filter(Boolean).join(" ") || undefined}
                  className="input !py-3 !pr-12 !text-[15px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShow((v) => !v);
                    setGaze((g) => (g ? null : isDesktop() ? LOOK_AT_CARD : LOOK_DOWN));
                    passRef.current?.focus();
                  }}
                  aria-pressed={show}
                  aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
                  aria-controls={ids.password}
                  disabled={busy}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-2 text-muted transition hover:text-fg"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="3" />
                    {show && <path d="M4 20 20 4" />}
                  </svg>
                </button>
              </div>
              {fieldErr.password && (
                <p id={`${ids.password}-err`} className="field-error">
                  {fieldErr.password}
                </p>
              )}
            </div>

            {formErr && (
              <p id={ids.error} role="alert" className="login-alert">
                {formErr}
              </p>
            )}

            <button type="submit" disabled={busy} className="login-submit glass-pill" aria-live="polite">
              {phase === "loading" ? (
                <span className="flex items-center gap-1.5" role="status">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="sr-only">Verificando</span>
                </span>
              ) : phase === "ok" ? (
                <span className="flex items-center gap-2">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                  {signup ? "Enviado" : "Entrando"}
                </span>
              ) : (
                signup ? "Solicitar acceso" : "Entrar"
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-[14.5px] text-muted">
            {signup ? "¿Ya tienes cuenta? " : "¿Tu empresa aún no está? "}
            <Link href={signup ? "/login" : "/registro"} className="font-medium text-fg underline decoration-[var(--accent)] underline-offset-4 hover:text-[var(--accent)]">
              {signup ? "Inicia sesión" : "Solicita acceso"}
            </Link>
          </p>
        </div>
      </section>

      <LightBars mood={lightMood} />
    </main>
  );
}
