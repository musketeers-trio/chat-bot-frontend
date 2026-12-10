"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { speak, warmUpClips, warmUpVoice, type SpeakHandle } from "@/lib/speech";
import { helloLine, POKE } from "@/lib/personality";
import { getSettings, useApplyLook, useSettings } from "@/lib/settings";
import Link from "next/link";
import { useWakeWord } from "@/lib/use-wake-word";
import { RotatingWords } from "../RotatingWords";
import { LightBars } from "../LightBars";
import { useChat } from "@/lib/use-chat";
import { Character } from "../character/Character";
import { ThemeToggle } from "../ThemeToggle";
import { homeFor, logout, useSession } from "@/lib/auth";
import { IconBulb, IconGrid, IconList, IconLogout, IconMail, IconMenu, IconPlus, IconShield, IconSliders, IconSparkle, IconVolume, IconVolumeOff } from "../icons";
import { usePref } from "@/lib/prefs";
import { Composer } from "./Composer";
import { Messages } from "./Messages";
import { Sidebar } from "./Sidebar";
import { VoiceMode } from "../voice/VoiceMode";
import { Tour, type TourStep } from "../Tour";
import { Notifications } from "../Notifications";
import { activeSeason } from "@/lib/season";

const STARTER_ICONS = [IconSparkle, IconBulb, IconMail, IconList];

const noop = () => () => {};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

function chatTour(name: string, superAdmin: boolean): TourStep[] {
  return [
    { title: `Hola, soy ${name}`, body: "Te muestro en 20 segundos cómo hablar conmigo. Puedes saltarlo cuando quieras." },
    { target: ['[data-tour="composer"] form'], title: "Escríbeme", body: "Pregunta lo que quieras y envíalo con la flecha. Guardo cada conversación." },
    { target: ['[data-tour="voice"]'], title: "O háblame", body: "Toca Voz y conversamos en voz alta, como en una llamada." },
    { target: ['[data-tour="starters"]'], title: "Ideas para empezar", body: "¿No sabes qué preguntar? Toca una de estas." },
    { target: ['aside[data-tour="history"]', 'button[data-tour="history"]'], title: "Tus conversaciones", body: "Aquí quedan todas, para que las retomes cuando quieras." },
    { target: ['[data-tour="sound"]'], title: "Mi voz", body: "Activa o silencia la voz con la que leo mis respuestas." },
    { target: ['[data-tour="bell"]'], title: "Notificaciones", body: "Aquí te aviso lo importante: aprobaciones y lo que te falta configurar." },
    { target: ['[data-tour="personalize"]'], title: "Personalízame", body: "Cambia mi nombre, mi voz y mi forma de hablar." },
    {
      target: ['[data-tour="panel"]'],
      title: superAdmin ? "Administración" : "Tu panel",
      body: superAdmin ? "Aprueba empresas, emite keys y revisa la actividad de la plataforma." : "Crea tus keys, conecta tu IA y define las reglas de tu asistente.",
    },
    { target: ['[data-tour="help"]', 'button[data-tour="history"]'], title: "¿Te perdiste?", body: "En el menú de conversaciones puedes repetir este recorrido cuando quieras." },
  ];
}

export function ChatApp() {
  const session = useSession();
  const isSuper = session?.role === "super";
  const chat = useChat();
  const [menuOpen, setMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [sound, toggleSoundPref] = usePref("cb.sound", true);
  const [settings] = useSettings();
  const tourSteps = useMemo(() => chatTour(settings.name, isSuper), [settings.name, isSuper]);
  const [greet, setGreet] = useState(false);

  // Brand color, character colors and header style, everywhere
  useApplyLook();

  // Pre-generate the "mmm… a ver" and poke clips (per voice and tone) so they play instantly
  useEffect(() => {
    void warmUpVoice().then(() => warmUpClips([POKE[settings.tone]], "poke"));
  }, [settings.voiceId, settings.tone]);

  // Poke the character: it says "¡Cuidado!" with a squeezed face and a shake
  const pokeVoice = useRef<SpeakHandle | null>(null);
  const [poke, setPoke] = useState<{ id: number; line: string; mood: "ouch" | "happy"; talking: boolean; hello?: boolean; leaving?: boolean } | null>(null);
  const doPoke = useCallback(() => {
    if (chat.busy) return; // don't interrupt a real answer
    const id = Date.now();
    // already saying it: just shake again (new id restarts the animation), don't restart the voice
    if (poke?.talking) return setPoke({ ...poke, id });
    const line = POKE[settings.tone];
    setPoke({ id, line, mood: "ouch", talking: sound });
    const finish = () => {
      setPoke((p) => (p ? { ...p, talking: false } : p));
      setTimeout(() => setPoke((p) => (p && !p.talking ? null : p)), 700);
    };
    if (sound) {
      const h = speak(line, { kind: "poke" });
      pokeVoice.current = h;
      h.promise.then(finish);
    } else {
      setTimeout(finish, 600);
    }
  }, [chat.busy, poke, settings.tone, sound]);
  const heroState = poke?.talking ? "speaking" : "idle";

  // Greeting when the app opens: a silent bubble ("¡Holaaa, Pablo! Soy Musk")
  // with happy eyes, once per visit. Settings are read when it fires, after
  // the saved ones have loaded.
  const helloDone = useRef(false);
  useEffect(() => {
    const show = setTimeout(() => {
      if (helloDone.current) return; // strict mode runs effects twice
      helloDone.current = true;
      const { tone, userName, name } = getSettings();
      setPoke((p) => p ?? { id: Date.now(), line: helloLine(tone, userName, name, !!activeSeason(getSettings().season)), mood: "happy", talking: false, hello: true });
      setTimeout(() => setPoke((p) => (p?.hello ? { ...p, leaving: true } : p)), 3200);
      setTimeout(() => setPoke((p) => (p?.hello && p.leaving ? null : p)), 3650);
    }, 900);
    return () => clearTimeout(show);
  }, []);
  const [collapsed, toggleCollapsed] = usePref("cb.sidebar-collapsed", false);
  const toggleSound = () => {
    window.speechSynthesis?.cancel();
    toggleSoundPref();
  };
  // Clock read on the client only (prerender gets a neutral greeting)
  const hello = useSyncExternalStore(noop, greeting, () => "Hola");

  const messages = chat.active?.messages ?? [];
  const empty = messages.length === 0 && !chat.busy;
  const lastSuggestions =
    [...messages].reverse().find((m) => m.suggestions?.length)?.suggestions ?? settings.starters.filter(Boolean);

  const sendText = (text: string) => chat.send(text, { via: "text", speakAloud: sound });

  // "Hola Musk": only while nothing else is using the mic or the speakers
  const wakeActive = settings.wakeWord && !voiceOpen && chat.botState === "idle";
  useWakeWord(wakeActive, settings.name, () => {
    chat.stop();
    setGreet(true);
    setVoiceOpen(true);
  });

  return (
    <div className="relative z-10 flex h-dvh gap-3 p-0 lg:p-3">
      <Sidebar
        conversations={chat.conversations}
        activeId={chat.activeId}
        open={menuOpen}
        collapsed={collapsed}
        onToggleCollapsed={toggleCollapsed}
        onClose={() => setMenuOpen(false)}
        onSelect={(id) => {
          chat.stop();
          chat.setActiveId(id);
          setMenuOpen(false);
        }}
        onNew={() => {
          chat.startNew();
          setMenuOpen(false);
        }}
        onDelete={(id) => {
          if (id === chat.activeId) chat.startNew();
          chat.removeConversation(id);
        }}
      />

      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden lg:rounded-3xl lg:border lg:border-line lg:bg-[color-mix(in_oklab,var(--glass-solid)_50%,transparent)]">
        <header className="relative z-20 flex items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => setMenuOpen(true)}
              className="glass glass-hover grid size-10 place-items-center rounded-full text-muted hover:text-fg lg:hidden"
              aria-label="Abrir historial"
              data-tour="history"
            >
              <IconMenu />
            </button>
            {!empty && (
              <div className="fade-up flex min-w-0 items-center gap-2.5">
                <Character
                  state={poke?.talking ? "speaking" : chat.botState}
                  mood={poke?.mood ?? "neutral"}
                  size={40}
                  interactive={false}
                  onClick={doPoke}
                  label={`${settings.name}. Tócalo y verás`}
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{chat.active?.title ?? settings.name}</p>
                  <p className="text-xs text-subtle">
                    {chat.botState === "thinking" ? "Pensando…" : chat.botState === "speaking" ? (sound ? "Hablando…" : "Escribiendo…") : "En línea"}
                  </p>
                </div>
              </div>
            )}
          </div>
          <div className="reveal flex items-center gap-2" style={{ animationDelay: "1.3s" }}>
            {wakeActive && (
              <span
                className="glass hidden items-center gap-2 rounded-full px-3 py-2 text-xs text-muted md:flex"
                data-tip="Solo escucha para oír su nombre" data-tip-pos="bottom"
              >
                <span className="wake-dot" /> Di “Hola {settings.name}”
              </span>
            )}
            {!empty && (
              <button
                onClick={chat.startNew}
                className="glass glass-hover hidden items-center gap-1.5 rounded-full px-3.5 py-2 text-sm text-muted hover:text-fg sm:flex"
              >
                <IconPlus size={15} /> Nuevo
              </button>
            )}
            <button
              onClick={toggleSound}
              className="glass glass-hover grid size-10 place-items-center rounded-full text-muted hover:text-fg"
              aria-label={sound ? `Silenciar la voz de ${settings.name}` : `Activar la voz de ${settings.name}`}
              aria-pressed={sound}
              data-tour="sound"
              data-tip={sound ? "Voz activada: Musk lee sus respuestas" : "Voz silenciada"} data-tip-pos="bottom"
            >
              {sound ? <IconVolume /> : <IconVolumeOff />}
            </button>
            <Link
              href="/personalizar"
              data-tour="personalize"
              className="glass glass-hover grid size-10 place-items-center rounded-full text-muted hover:text-fg"
              aria-label={`Personalizar a ${settings.name}`}
              data-tip="Personaliza nombre, voz y estilo" data-tip-pos="bottom"
            >
              <IconSliders />
            </Link>
            <ThemeToggle />
            {session && (
              <>
                <Notifications className="glass glass-hover" />
                <Link
                  href={homeFor(session.role)}
                  data-tour="panel"
                  className="glass glass-hover grid size-10 place-items-center rounded-full text-muted hover:text-fg"
                  aria-label={session.role === "super" ? "Ir a Administración" : "Ir a mi panel"}
                  data-tip={session.role === "super" ? "Administración: empresas, keys y actividad" : "Mi panel: keys, IA y reglas"} data-tip-pos="bottom" data-tip-align="end"
                >
                  {session.role === "super" ? <IconShield /> : <IconGrid />}
                </Link>
                <button
                  onClick={logout}
                  className="glass glass-hover grid size-10 place-items-center rounded-full text-muted hover:text-fg"
                  aria-label="Cerrar sesión"
                  data-tip="Cerrar sesión" data-tip-pos="bottom" data-tip-align="end"
                >
                  <IconLogout />
                </button>
              </>
            )}
          </div>
        </header>

        <div className="scrollbar-thin relative z-10 flex-1 overflow-y-auto">
          {empty ? (
            <section className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center px-4 pt-16 pb-4 text-center sm:px-6">
              <div className="intro-pop relative">
                {poke && (
                  <span key={poke.id} className={`poke-bubble${poke.hello ? " poke-bubble--hello" : ""} glass rounded-full px-3.5 py-1.5 text-sm font-medium`} role="status" data-leaving={poke.leaving || undefined}>
                    {poke.line}
                  </span>
                )}
                <Character
                  intro
                  state={heroState}
                  mood={poke?.mood ?? "neutral"}
                  size={116}
                  onClick={doPoke}
                  label={`${settings.name}. Tócalo y verás`}
                />
              </div>
              <h1 className="mt-9 text-2xl font-semibold tracking-tight text-balance sm:text-[2rem] sm:leading-tight">
                <span className="reveal block text-muted" style={{ animationDelay: "450ms" }}>
                  {settings.userName ? `${hello}, ${settings.userName}. Soy ${settings.name}.` : `${hello}, soy ${settings.name}.`}
                </span>
                <span className="reveal block" style={{ animationDelay: "620ms" }}>
                  ¿En qué te{" "}
                  <RotatingWords
                    className="text-gradient"
                    words={["ayudo hoy?", "inspiro hoy?", "echo una mano?", "acompaño hoy?"]}
                  />
                </span>
              </h1>
              <p className="reveal mt-2 max-w-md text-sm text-muted [@media(max-height:700px)]:hidden" style={{ animationDelay: "780ms" }}>
                {settings.subtitle}
              </p>

              <div className="mt-7 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4" data-tour="starters">
                {settings.starters.filter(Boolean).map((q, i) => {
                  const Icon = STARTER_ICONS[i % STARTER_ICONS.length];
                  return (
                    <button
                      key={q + i}
                      onClick={() => sendText(q)}
                      className="glass glass-hover rise group flex flex-col gap-2.5 rounded-2xl p-3.5 text-left hover:-translate-y-0.5"
                      style={{ animationDelay: `${900 + i * 90}ms` }}
                    >
                      <span className="grid size-8 place-items-center rounded-xl bg-[color-mix(in_oklab,var(--accent)_18%,transparent)] text-[var(--accent)] transition group-hover:scale-110">
                        <Icon size={16} />
                      </span>
                      <span className="line-clamp-2 text-sm font-medium">{q}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : (
            <Messages
              messages={messages}
              streaming={chat.streaming}
              thinking={chat.botState === "thinking"}
              busy={chat.busy}
              onSuggestion={sendText}
            />
          )}
        </div>

        <LightBars mood={chat.botState} />
        <div data-tour="composer" style={{ animationDelay: "1.1s" }} className="rise relative z-10 mx-auto w-full max-w-3xl px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
          <Composer
            busy={chat.busy}
            onSend={sendText}
            onStop={chat.stop}
            onVoice={() => setVoiceOpen(true)}
            autoFocus
          />
        </div>
      </main>

      {session && (
        <Tour
          id={`chat.${session.email}`}
          delay={1800}
          steps={tourSteps}
        />
      )}
      
      {voiceOpen && (
        <VoiceMode
          send={(t) => chat.send(t, { via: "voice", speakAloud: false })}
          onClose={() => {
            setVoiceOpen(false);
            setGreet(false);
            chat.setBotState("idle");
          }}
          suggestions={lastSuggestions}
          greet={greet}
        />
      )}
    </div>
  );
}
