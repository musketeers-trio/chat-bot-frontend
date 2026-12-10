"use client";

import Link from "next/link";
import { logout, useSession } from "@/lib/auth";
import { useApplyLook } from "@/lib/settings";
import { BotAvatar } from "../character/Character";
import { ThemeToggle } from "../ThemeToggle";
import "@/app/console.css";

/** Frame for both consoles: brand, who is signed in, links, theme, sign-out. */
export function Shell({ title, subtitle, links, children }: { title: string; subtitle: string; links?: { href: string; label: string }[]; children: React.ReactNode }) {
  useApplyLook();
  const session = useSession();
  return (
    <>
      <div className="ambient" aria-hidden />
      <div className="console">
        <header className="console__bar glass">
          <div className="flex min-w-0 items-center gap-3">
            <BotAvatar size={34} />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-[15px] font-semibold tracking-tight">Musk</p>
              <p className="truncate text-xs text-subtle">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3">
            {links?.map((l) => (
              <Link key={l.href} href={l.href} className="rounded-full px-3 py-2 text-sm text-muted transition hover:text-fg">
                {l.label}
              </Link>
            ))}
            <span className="hidden max-w-[200px] truncate text-sm text-subtle md:block">{session?.email}</span>
            <button onClick={logout} className="rounded-full px-3 py-2 text-sm font-medium text-muted transition hover:text-fg">
              Salir
            </button>
            <ThemeToggle />
          </div>
        </header>
        <main className="console__main">
          <h1 className="rise text-[28px] leading-tight font-semibold tracking-tight sm:text-[34px]">{title}</h1>
          {children}
        </main>
      </div>
    </>
  );
}
