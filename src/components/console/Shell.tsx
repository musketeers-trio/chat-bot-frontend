"use client";

import Link from "next/link";
import { logout, useSession } from "@/lib/auth";
import { clearPlatformError, usePlatformError } from "@/lib/platform";
import { useApplyLook } from "@/lib/settings";
import { BotAvatar } from "../character/Character";
import { IconChat, IconHelp, IconLogout } from "../icons";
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
 * Desktop: top bar with the brand, icon navigation and the account tools.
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
  const initial = (session?.company || session?.email || "?").trim().charAt(0).toUpperCase();

  return (
    <>
      <div className="ambient" aria-hidden />
      <div className="console" data-nav={nav ? "true" : "false"}>
        <header className="console__bar glass">
          <Link href="/" className="brand flex min-w-0 items-center gap-3" aria-label="Musk, volver al chat" data-tip="Volver al chat" data-tip-pos="bottom">
            <BotAvatar size={34} />
            <div className="brand__text min-w-0 leading-tight">
              <p className="truncate text-[15px] font-semibold tracking-tight">Musk</p>
              <p className="truncate text-xs text-subtle">{subtitle}</p>
            </div>
          </Link>

          {nav && (
            <nav className="snav hidden md:flex" aria-label="Secciones" data-tour="nav">
              {nav.map((n) => (
                <button key={n.id} data-tip={n.tip} data-tip-pos="bottom" className="snav__item" data-active={active === n.id} aria-current={active === n.id ? "page" : undefined} onClick={() => onNav?.(n.id)}>
                  {n.icon}
                  <span>{n.label}</span>
                  {n.badge !== undefined && n.badge !== "" && (
                    <i className="snav__badge" data-hot={n.hot}>
                      {n.badge}
                    </i>
                  )}
                </button>
              ))}
            </nav>
          )}

          <div className="flex items-center gap-2">
            <Link href="/" className="chatbtn" data-tip="Volver al chat con Musk" data-tip-pos="bottom" data-tour="tools">
              <IconChat size={18} />
              <span>
                Ir al <b>chat</b>
              </span>
            </Link>
            {tour && (
              <button
                onClick={() => {
                  if (nav?.length) onNav?.(nav[0].id);
                  startTour();
                }}
                className="tool" aria-label="Ver el recorrido del panel" data-tip="¿Perdido? Ver el recorrido" data-tip-pos="bottom" data-tour="help">
                <IconHelp />
              </button>
            )}
            <Notifications className="tool" />
            <span className="flex items-center gap-2">
            <ThemeToggle />
            {session?.role !== "company" && <ChangePassword />}
            <span className="avatar" data-tip={session?.email ? `Sesión: ${session.email}` : undefined} data-tip-pos="bottom" data-tip-align="end" aria-label={session?.email}>
              {initial}
            </span>
            <button onClick={logout} className="tool" aria-label="Cerrar sesión" data-tip="Cerrar sesión" data-tip-pos="bottom" data-tip-align="end">
              <IconLogout />
            </button>
            </span>
          </div>
        </header>

        <main className="console__main">
          <h1 className="rise text-[28px] leading-tight font-semibold tracking-tight sm:text-[34px]">{title}</h1>
          {platformError && (
            <div role="alert" className="rise mt-3 flex items-start justify-between gap-3 rounded-2xl border border-[var(--danger,#e5484d)] bg-[var(--glass-solid)] p-3 text-sm">
              <p>{platformError}</p>
              <button className="cbtn !h-8" onClick={clearPlatformError}>
                Entendido
              </button>
            </div>
          )}
          {children}
        </main>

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
