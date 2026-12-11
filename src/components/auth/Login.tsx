"use client";

import "@/app/login.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { signIn } from "next-auth/react";
import { landingFor, login, register, useSession } from "@/lib/auth";
import { useApplyLook } from "@/lib/settings";
import { LightBars } from "../LightBars";
import { ThemeToggle } from "../ThemeToggle";
import { BotAvatar, Character } from "../character/Character";

type Phase = "idle" | "email" | "password" | "loading" | "ok" | "error";

const LOOK_AT_CARD: [number, number] = [0.9, 0.25];
const LOOK_DOWN: [number, number] = [0, 0.9];
const isDesktop = () => window.matchMedia("(min-width: 1024px)").matches;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Login({ mode = "login", google = false, notice = "" }: { mode?: "login" | "register"; google?: boolean; notice?: string }) {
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
  const [formErr, setFormErr] = useState(notice);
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
    if (session && phase !== "ok" && phase !== "loading") void landingFor(session).then((to) => router.replace(to));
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
      const s = signup ? await register({ company: name, email, password }, abort.current.signal) : await login({ email, password });
      setCompany(s.company);
      setPhase("ok");
      // let the apps light up one by one before entering
      const to = landingFor(s);
      setTimeout(() => void to.then((href) => router.replace(href)), isDesktop() ? 1500 : 800);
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

        <div className="net" data-phase={phase}>
          <div className="net__core">
            <Character state={botState} mood={mood} size={420} interactive={false} gaze={gaze} intro label="Musk" />
          </div>

          <p key={say} className="say glass" aria-live="polite">
            {say}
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

          {google && (
            <>
              <div className="login-or" aria-hidden>
                <span>o</span>
              </div>
              <button type="button" className="login-google" disabled={busy} onClick={() => signIn("google", { redirectTo: "/login" })}>
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
                  <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                  <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                  <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                  <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
                </svg>
                {signup ? "Registrarme con Google" : "Continuar con Google"}
              </button>
            </>
          )}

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
