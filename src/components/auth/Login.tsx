"use client";

import "@/app/login.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api";
import { signIn } from "next-auth/react";
import { landingFor, login, register, useSession } from "@/lib/auth";
import { useApplyLook } from "@/lib/settings";
import { ThemeToggle, useTheme } from "../ThemeToggle";
import { BotAvatar, Character } from "../character/Character";
import { useLiquidGlass } from "@/lib/liquid-glass";
import { SpeechBubble } from "./SpeechBubble";

const LiquidBackdrop = dynamic(() => import("./LiquidBackdrop"), { ssr: false });

type Phase = "idle" | "email" | "password" | "loading" | "ok" | "error";

const LOOK_AT_CARD: [number, number] = [0.9, 0.25];
const LOOK_DOWN: [number, number] = [0, 0.9];
const isDesktop = () => window.matchMedia("(min-width: 1024px)").matches;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function Login({ mode = "login", google = false, notice = "" }: { mode?: "login" | "register"; google?: boolean; notice?: string }) {
  const signup = mode === "register";
  useApplyLook();
  const theme = useTheme();
  const router = useRouter();
  const session = useSession();
  const ids = { name: useId(), email: useId(), password: useId(), error: useId() };

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);
  useLiquidGlass(cardRef, { bezel: 28, depth: 44, extra: "blur(10px) saturate(1.6) brightness(1.04)" });
  useLiquidGlass(brandRef, { bezel: 12, depth: 16, extra: "blur(2px) saturate(1.8) brightness(1.08)" });
  useLiquidGlass(themeRef, { bezel: 12, depth: 16, extra: "blur(2px) saturate(1.8) brightness(1.08)" });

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
    if (session && phase !== "ok" && phase !== "loading") void Promise.resolve(landingFor(session)).then((to) => router.replace(to));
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
      const to = Promise.resolve(landingFor(s));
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

  /* ---------- how Maker reacts ---------- */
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

  // At rest, Maker's eyes follow the cursor around the stage (desktop only)
  const coreRef = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const onStageMove = useCallback(
    (e: React.PointerEvent) => {
      if (phase !== "idle" || e.pointerType !== "mouse" || !isDesktop()) return;
      const { clientX, clientY } = e;
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(() => {
        const r = coreRef.current?.getBoundingClientRect();
        if (!r) return;
        const x = (clientX - (r.left + r.width / 2)) / (window.innerWidth * 0.35);
        const y = (clientY - (r.top + r.height / 2)) / (window.innerHeight * 0.35);
        setGaze([Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y))]);
      });
    },
    [phase],
  );

  return (
    <main className="login">
      <div ref={themeRef} className="login__theme">
        <ThemeToggle />
      </div>

      {/* A single full-bleed scene: the loading screen's liquid, spread out for the glass to bend */}
      <section className="login__stage" aria-hidden>
        <LiquidBackdrop dark={theme === "dark"} vibe={phase === "loading" ? "thinking" : phase === "ok" ? "ok" : phase === "error" ? "error" : phase === "email" || phase === "password" ? "typing" : "idle"} />
      </section>
      <div ref={brandRef} className="login__brand">
        <BotAvatar size={30} />
        <span>Maker</span>
      </div>

      {/* Card */}
      <section className="login__side" onPointerMove={onStageMove} onPointerLeave={() => phase === "idle" && setGaze(null)}>
        <div className="net" data-phase={phase}>
          <div className="net__core" ref={coreRef}>
            <Character state={botState} mood={mood} size={420} interactive={false} gaze={gaze} intro label="Maker" />
          </div>

          <SpeechBubble text={say} />
        </div>
        <div ref={cardRef} className="login-card" data-shake={shake}>
          <h1 className="login-title">{signup ? "Solicita acceso" : "Inicia sesión"}</h1>
          <p className="login-lede">
            {signup ? "Cuéntanos de tu empresa. El equipo de Maker la revisa y te abre la consola." : "Entra para conectar tus apps y configurar a Maker."}
          </p>

          <form onSubmit={onSubmit} noValidate className="login-form">
            {signup && (
              <div>
                <label htmlFor={ids.name} className="login-label">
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
                  className="login-field"
                />
                {fieldErr.name && (
                  <p id={`${ids.name}-err`} className="field-error">
                    {fieldErr.name}
                  </p>
                )}
              </div>
            )}
            <div>
              <label htmlFor={ids.email} className="login-label">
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
                className="login-field"
              />
              {fieldErr.email && (
                <p id={`${ids.email}-err`} className="field-error">
                  {fieldErr.email}
                </p>
              )}
            </div>

            <div>
              <label htmlFor={ids.password} className="login-label">
                Contraseña
              </label>
              <div className="login-pw">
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
                  className="login-field login-field--pw"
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
                  className="login-eye"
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

            <button type="submit" disabled={busy} className="login-submit" data-phase={phase} aria-live="polite">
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

          <p className="login-switch">
            {signup ? "¿Ya tienes cuenta? " : "¿Tu empresa aún no está? "}
            <Link href={signup ? "/login" : "/registro"} className="login-switch__link">
              {signup ? "Inicia sesión" : "Solicita acceso"}
            </Link>
          </p>
        </div>
      </section>

    </main>
  );
}
