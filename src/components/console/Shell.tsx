"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef } from "react";
import { logout, useSession } from "@/lib/auth";
import { clearPlatformError, usePlatformError } from "@/lib/platform";
import { useApplyLook } from "@/lib/settings";
import { BotAvatar, Character } from "../character/Character";
import { IconChat, IconChevron, IconHelp, IconLogout } from "../icons";
import { usePref } from "@/lib/prefs";
import { startTour, Tour, type TourStep } from "../Tour";
import { Notifications } from "../Notifications";
import { ThemeToggle } from "../ThemeToggle";
import { ChangePassword } from "./ChangePassword";
import "@/app/console.css";

export type NavItem<T extends string = string> = {
  id: T;
  label: string;
  icon: React.ReactNode;
  /** Little counter (something needs attention when `hot`) */
  badge?: string | number;
  hot?: boolean;
  /** One line explaining the section (tooltip) */
  tip?: string;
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
  children,
}: {
  title: string;
  subtitle: string;
  nav?: NavItem<T>[];
  active?: T;
  onNav?: (id: T) => void;
  /** First-run walkthrough of this panel (id = where it is shown once) */
  tour?: { id: string; steps: TourStep[] };
  children: React.ReactNode;
}) {
  useApplyLook();
  const session = useSession();
  const platformError = usePlatformError();
  const [rail, toggleRail] = usePref("cb.console-rail", false);
  const folded = !!nav && rail;
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    document.title = `${title} · Musk`;
  }, [title]);
  const initial = (session?.company || session?.email || "?").trim().charAt(0).toUpperCase();

  // The highlight slides to the open section: measured on the real item, so it follows any label or width.
  useLayoutEffect(() => {
    const place = () => {
      const box = navRef.current;
      const el = box?.querySelector<HTMLElement>('[data-active="true"]');
      if (!box) return;
      if (!el) return void box.style.setProperty("--go", "0");
      box.style.setProperty("--gy", `${el.offsetTop}px`);
      box.style.setProperty("--gh", `${el.offsetHeight}px`);
      box.style.setProperty("--go", "1");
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
      <div className="ambient" aria-hidden />
      <div className="console" data-nav={nav ? "true" : "false"} data-rail={folded ? "true" : "false"}>
        {nav && (
          <aside className="rail glass" aria-label="Panel">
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
                    <i className="snav__badge" data-hot={n.hot}>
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

            <h1 className="console__title rise">{title}</h1>

            <div className="console__tools glass">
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
              <ThemeToggle />
              {session?.role !== "company" && <ChangePassword />}
              <span className="avatar" data-tip={session?.email ? `Sesión: ${session.email}` : undefined} data-tip-pos="bottom" data-tip-align="end" aria-label={session?.email}>
                {initial}
              </span>
              <button onClick={logout} className="tool" aria-label="Cerrar sesión" data-tip="Cerrar sesión" data-tip-pos="bottom" data-tip-align="end">
                <IconLogout />
              </button>
            </div>
          </header>

          <main className="console__main">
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
                <span>{n.label}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
      {tour && <Tour id={tour.id} steps={tour.steps} />}
    </>
  );
}
