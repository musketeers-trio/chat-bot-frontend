"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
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
import { IconBulb, IconList, IconMail, IconMenu, IconPlus, IconSliders, IconSparkle, IconVolume, IconVolumeOff } from "../icons";
import { usePref } from "@/lib/prefs";
import { Composer } from "./Composer";
import { Messages } from "./Messages";
import { Sidebar } from "./Sidebar";
import { VoiceMode } from "../voice/VoiceMode";

const STARTER_ICONS = [IconSparkle, IconBulb, IconMail, IconList];

const noop = () => () => {};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

export function ChatApp() {
  const chat = useChat();
  const [menuOpen, setMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [sound, toggleSoundPref] = usePref("cb.sound", true);
  const [settings] = useSettings();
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
      setPoke((p) => p ?? { id: Date.now(), line: helloLine(tone, userName, name), mood: "happy", talking: false, hello: true });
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
                title="Solo escucha para oír su nombre"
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
              title={sound ? "Voz activada" : "Voz silenciada"}
            >
              {sound ? <IconVolume /> : <IconVolumeOff />}
            </button>
            <Link
              href="/personalizar"
              className="glass glass-hover grid size-10 place-items-center rounded-full text-muted hover:text-fg"
              aria-label={`Personalizar a ${settings.name}`}
              title="Personalizar"
            >
              <IconSliders />
            </Link>
            <ThemeToggle />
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

              <div className="mt-7 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4">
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
        <div style={{ animationDelay: "1.1s" }} className="rise relative z-10 mx-auto w-full max-w-3xl px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
          <Composer
            busy={chat.busy}
            onSend={sendText}
            onStop={chat.stop}
            onVoice={() => setVoiceOpen(true)}
            autoFocus
          />
        </div>
      </main>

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
