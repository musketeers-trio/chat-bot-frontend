"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { logout, useSession } from "@/lib/auth";
import { setTheme, useTheme } from "../ThemeToggle";
import { IconLogout, IconMoon, IconSliders, IconSun, IconVolume, IconVolumeOff } from "../icons";

/**
 * One button for everything that is about "me" rather than about the chat: Maker's voice, personalizing him,
 * the theme and signing out. It replaces four loose icons in the header. The popover lives in <body>
 * (glass ancestors would trap it) and is placed under the button.
 */
export function AccountMenu({ name, sound, onToggleSound }: { name: string; sound: boolean; onToggleSound: () => void }) {
  const session = useSession();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = btn.current?.getBoundingClientRect();
      if (!r) return;
      const vw = window.innerWidth;
      const width = Math.min(272, vw - 24);
      setPos({ top: r.bottom + 10, left: Math.min(Math.max(r.right - width, 12), vw - width - 12), width });
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !pop.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      btn.current?.focus();
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    // keyboard: land on the first option
    pop.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const email = session?.email ?? "";
  const initial = (email[0] ?? "?").toUpperCase();

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="acct__btn"
        aria-label="Mi cuenta: voz, personalizar, tema y cerrar sesión"
        aria-haspopup="menu"
        aria-expanded={open}
        data-tour="account"
        data-tip={open ? undefined : "Mi cuenta: voz, personalizar, tema y salir"}
        data-tip-pos="bottom"
        data-tip-align="end"
      >
        {initial}
      </button>
      {open &&
        pos &&
        createPortal(
          <div ref={pop} className="acct" role="menu" aria-label="Mi cuenta" style={{ top: pos.top, left: pos.left, width: pos.width }}>
            {email && (
              <p className="acct__who" title={email}>
                {email}
              </p>
            )}
            <button
              role="menuitem"
              className="acct__item"
              onClick={() => onToggleSound()}
              aria-label={sound ? `Silenciar la voz de ${name}` : `Activar la voz de ${name}`}
            >
              {sound ? <IconVolume size={18} /> : <IconVolumeOff size={18} />}
              <span>Voz de {name}</span>
              <small data-on={sound}>{sound ? "Activada" : "Silenciada"}</small>
            </button>
            <Link role="menuitem" href="/personalizar" className="acct__item" onClick={() => setOpen(false)}>
              <IconSliders size={18} />
              <span>Personalizar a {name}</span>
            </Link>
            <button role="menuitem" className="acct__item" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
              <span>Tema</span>
              <small>{theme === "dark" ? "Oscuro" : "Claro"}</small>
            </button>
            {session && (
              <>
                <hr className="acct__sep" />
                <button role="menuitem" className="acct__item acct__item--out" onClick={() => void logout()}>
                  <IconLogout size={18} />
                  <span>Cerrar sesión</span>
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
