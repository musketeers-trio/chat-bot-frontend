"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useSession } from "@/lib/auth";
import { clearPlatformError, usePlatformError } from "@/lib/platform";
import { useApplyLook } from "@/lib/settings";
import { BotAvatar, Character } from "../character/Character";
import { IconChat, IconChevron, IconHelp } from "../icons";
import { usePref } from "@/lib/prefs";
import { startTour, Tour, type TourStep } from "../Tour";
import { Notifications } from "../Notifications";
import { AccountMenu } from "../chat/AccountMenu";
import { usePref as useSoundPref } from "@/lib/prefs";
import { useSettings } from "@/lib/settings";
import { ChangePassword } from "./ChangePassword";
import "@/app/console.css";
import { Ambient } from "../Ambient";
import { useLiquidGlass } from "@/lib/liquid-glass";
import { openCopilot } from "@/lib/copilot";
import { useRouter } from "next/navigation";

export type NavItem<T extends string = string> = {
  id: T;
  label: string;
  icon: React.ReactNode;
  /** Little counter (something needs attention when `hot`) */
  badge?: string | number;
  hot?: boolean;
  /** One line explaining the section (tooltip) */
  tip?: string;
  /** Shorter label for the phone's bottom bar */
  short?: string;
};

/**
 * Frame for both panels.
 * Desktop: a floating glass sidebar (brand, sections with a sliding highlight, Musk and the way back to the
 * chat) that can fold into an icon rail, and a small cluster of account tools at the top right.
 * Mobile: slim top bar + bottom navigation (thumb reach).
 */
export function Shell<T extends string>({
  title,
  subtitle,
  nav,
  active,
  onNav,
  tour,
  hideTitle,
  children,
}: {
  title: string;
  subtitle: string;
  nav?: NavItem<T>[];
  active?: T;
  onNav?: (id: T) => void;
  /** First-run walkthrough of this panel (id = where it is shown once) */
  tour?: { id: string; steps: TourStep[] };
  /** The page opens with its own big heading (Musk's greeting): keep the title for screen readers only */
  hideTitle?: boolean;
  children: React.ReactNode;
}) {
  useApplyLook();
  const session = useSession();
  const platformError = usePlatformError();
  const [settings] = useSettings();
  const [sound, toggleSoundPref] = useSoundPref("cb.sound", true);
  const toggleSound = () => {
    window.speechSynthesis?.cancel();
    toggleSoundPref();
  };
  const router = useRouter();
  // "Pregúntale a Musk": the panel's copilot if it has one, else the chat
  const ask = () => {
    if (!openCopilot()) router.push("/");
  };
  const askRef = useRef(ask);
  useLayoutEffect(() => {
    askRef.current = ask;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        askRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [rail, toggleRail] = usePref("cb.console-rail", false);
  const folded = !!nav && rail;
  const navRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);
  useLiquidGlass(railRef, { bezel: 22, depth: 30, extra: "blur(14px) saturate(1.9)" });
  useLiquidGlass(toolsRef, { bezel: 14, depth: 18, extra: "blur(10px) saturate(1.9) brightness(1.04)" });
  useEffect(() => {
    document.title = `${title} · Musk`;
  }, [title]);

  // The highlight slides to the open section: measured on the real item, so it follows any label or width.
  useLayoutEffect(() => {
    const place = () => {
      const box = navRef.current;
      const el = box?.querySelector<HTMLElement>('[data-active="true"]');
      if (!box) return;
      if (!el) return void box.style.setProperty("--go", "0");
      box.style.setProperty("--gy", `${el.offsetTop}px`);
      box.style.setProperty("--gh", `${el.offsetHeight}px`);
      box.style.setProperty("--gx", `${el.offsetLeft}px`);
      box.style.setProperty("--gw", `${el.offsetWidth}px`);
      box.style.setProperty("--go", "1");
      // the list scrolls: bring the open section into view (inside the list only, never the page)
      const top = el.offsetTop - 4;
      const bottom = el.offsetTop + el.offsetHeight + 14; // keeps the air under the item (see .rnav::after)
      if (top < box.scrollTop) box.scrollTop = Math.max(0, top);
      else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [active, folded, nav?.length]);

  const brand = (
    <Link href="/" className="brand flex min-w-0 items-center gap-3" aria-label="Musk, volver al chat" data-tip="Volver al chat" data-tip-pos="bottom">
      <BotAvatar size={36} />
      <div className="brand__text min-w-0 leading-tight">
        <p className="truncate text-[15px] font-semibold tracking-tight">Musk</p>
        <p className="truncate text-xs text-subtle">{subtitle}</p>
      </div>
    </Link>
  );

  return (
    <>
      <Ambient />
      <div className="console liquid-enter" data-nav={nav ? "true" : "false"} data-rail={folded ? "true" : "false"}>
        {nav && (
          <aside ref={railRef} className="rail glass" aria-label="Panel">
            <div className="rail__top">
              <div className="rail__brand">{brand}</div>
            <button
              type="button"
              className="rail__toggle"
              onClick={toggleRail}
              aria-pressed={folded}
              aria-label={folded ? "Expandir el menú" : "Contraer el menú"}
              data-tip={folded ? "Expandir el menú" : "Contraer el menú"}
              data-tip-pos="right"
            >
              <IconChevron size={16} style={{ transform: folded ? "none" : "rotate(180deg)" }} />
            </button>
            </div>

            <button type="button" className={folded ? "rail__ask rail__ask--icon" : "rail__ask"} onClick={ask} aria-label="Pregúntale a Musk" aria-keyshortcuts="Meta+K Control+K" data-tip={folded ? "Pregúntale a Musk · ⌘K" : undefined} data-tip-pos="right" data-tour="copilot">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <span>Pregúntale a Musk</span>
              <kbd>⌘K</kbd>
            </button>

            <nav className="rnav" ref={navRef} aria-label="Secciones" data-tour="nav">
              <span className="rnav__glider" aria-hidden />
              {nav.map((n) => (
                <button
                  key={n.id}
                  className="rnav__item"
                  data-active={active === n.id}
                  aria-current={active === n.id ? "page" : undefined}
                  aria-label={n.label}
                  data-tip={folded ? [n.label, n.tip].filter(Boolean).join(" · ") : n.tip}
                  data-tip-pos="right"
                  onClick={() => onNav?.(n.id)}
                >
                  <span className="rnav__icon">{n.icon}</span>
                  <span className="rnav__label">{n.label}</span>
                  {n.badge !== undefined && n.badge !== "" && (
                    <i className="snav__badge" data-hot={n.hot} data-word={(typeof n.badge === "string" && !/^\d+$/.test(n.badge)) || undefined}>
                      {n.badge}
                    </i>
                  )}
                </button>
              ))}
            </nav>

            <div className="rail__card">
              <span className="rail__musk" aria-hidden>
                <Character state="idle" mood="happy" size={52} interactive={false} />
              </span>
              <p className="rail__say">¿Volvemos al chat?</p>
              <Link href="/" className="chatbtn chatbtn--block" data-tip="Volver al chat con Musk" data-tip-pos="right" data-tour="tools" aria-label="Ir al chat">
                <IconChat size={18} />
                <span>
                  Ir al <b>chat</b>
                </span>
              </Link>
            </div>

          </aside>
        )}

        <div className="console__col">
          <header className="console__head">
            <div className="mbar">
              {brand}
              <Link href="/" className="chatbtn chatbtn--mobile" data-tip="Volver al chat con Musk" data-tip-pos="bottom" data-tour="tools">
                <IconChat size={18} />
                <span>
                  Ir al <b>chat</b>
                </span>
              </Link>
            </div>

            <h1 className={hideTitle ? "sr-only" : "console__title rise"}>{title}</h1>

            <div ref={toolsRef} className="console__tools glass">
              {!nav && (
                <Link href="/" className="chatbtn chatbtn--desk" data-tip="Volver al chat con Musk" data-tip-pos="bottom">
                  <IconChat size={18} />
                  <span>
                    Ir al <b>chat</b>
                  </span>
                </Link>
              )}
              {tour && (
                <button
                  onClick={() => {
                    if (nav?.length) onNav?.(nav[0].id);
                    startTour();
                  }}
                  className="tool"
                  aria-label="Ver el recorrido del panel"
                  data-tip="¿Perdido? Ver el recorrido"
                  data-tip-pos="bottom"
                  data-tour="help"
                >
                  <IconHelp />
                </button>
              )}
              <Notifications className="tool" />
              {session?.role !== "company" && <ChangePassword />}
              {/* same account menu as the chat: voice, personalize, theme, sign out */}
              <AccountMenu name={settings.name} sound={sound} onToggleSound={toggleSound} />
            </div>
          </header>

          {/* each section pours in on its own (key = section) */}
          <main key={active ?? "main"} className="console__main liquid-section">
            {platformError && (
              <div role="alert" className="rise flex items-start justify-between gap-3 rounded-2xl border border-[var(--danger,#e5484d)] bg-[var(--glass-solid)] p-3 text-sm">
                <p>{platformError}</p>
                <button className="cbtn !h-8" onClick={clearPlatformError}>
                  Entendido
                </button>
              </div>
            )}
            {children}
          </main>
        </div>

        {nav && (
          <nav className="bnav md:hidden" aria-label="Secciones" data-tour="nav">
            {nav.map((n) => (
              <button key={n.id} className="bnav__item" data-active={active === n.id} aria-current={active === n.id ? "page" : undefined} onClick={() => onNav?.(n.id)}>
                <span className="bnav__icon">
                  {n.icon}
                  {n.badge !== undefined && n.badge !== "" && (
                    <i className="snav__badge" data-hot={n.hot}>
                      {n.badge}
                    </i>
                  )}
                </span>
                <span>{n.short ?? n.label}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
      {tour && <Tour id={tour.id} steps={tour.steps} />}
    </>
  );
}
