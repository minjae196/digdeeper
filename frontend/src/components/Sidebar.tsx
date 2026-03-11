"use client";

import type { LucideIcon } from "lucide-react";
import {
  Compass,
  Disc3,
  Import,
  Radio,
  Route,
  Settings2,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type MenuItem = {
  id: string;
  label: string;
  mobileLabel: string;
  href: string;
  icon: LucideIcon;
};

const menus: MenuItem[] = [
  {
    id: "01",
    label: "Discover",
    mobileLabel: "Home",
    href: "/",
    icon: Compass,
  },
  {
    id: "02",
    label: "Live Session",
    mobileLabel: "Session",
    href: "/sessions",
    icon: Radio,
  },
  {
    id: "03",
    label: "Trail Lab",
    mobileLabel: "Trail",
    href: "/trail",
    icon: Route,
  },
  {
    id: "04",
    label: "Import",
    mobileLabel: "Import",
    href: "/import",
    icon: Import,
  },
  {
    id: "05",
    label: "My Taste",
    mobileLabel: "Taste",
    href: "/my-taste",
    icon: Disc3,
  },
  {
    id: "06",
    label: "Settings",
    mobileLabel: "Settings",
    href: "/settings",
    icon: Settings2,
  },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname.startsWith(href);
}

export default function Sidebar() {
  const pathname = usePathname();

  return (
    <>
      <aside className="fixed top-0 left-0 z-40 hidden h-screen w-[292px] p-4 lg:block">
        <div className="glass-panel grid-overlay flex h-full flex-col justify-between overflow-hidden p-5">
          <div className="space-y-8">
            <div className="rounded-2xl border border-[rgba(255,255,255,0.6)] bg-[linear-gradient(135deg,rgba(45,91,255,0.88),rgba(255,91,61,0.92))] p-4 text-white shadow-[0_15px_36px_rgba(43,63,129,0.38)]">
              <p className="text-[0.66rem] font-semibold tracking-[0.16em] text-white/80">
                MUSIC EXPLORATION
              </p>
              <h1 className="mt-2 font-display text-3xl leading-none">Dig Deeper</h1>
              <p className="mt-3 text-xs text-white/85">
                Find your next obsession with controllable discovery paths.
              </p>
            </div>

            <nav className="space-y-1">
              {menus.map((menu) => {
                const active = isActive(pathname, menu.href);
                const Icon = menu.icon;
                return (
                  <Link
                    key={menu.href}
                    href={menu.href}
                    className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all ${
                      active
                        ? "bg-[var(--surface)] shadow-[var(--shadow-card)]"
                        : "text-[var(--text-sub)] hover:bg-[var(--surface-soft)]"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                        active
                          ? "border-transparent bg-[var(--accent)] text-white"
                          : "border-[var(--line)] bg-[var(--surface)] text-[var(--text-sub)] group-hover:text-[var(--text-main)]"
                      }`}
                    >
                      <Icon size={14} />
                    </div>
                    <div className="flex flex-1 items-center justify-between">
                      <span
                        className={`text-sm font-semibold ${
                          active ? "text-[var(--text-main)]" : "group-hover:text-[var(--text-main)]"
                        }`}
                      >
                        {menu.label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {menu.id}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="space-y-4">
            <div className="soft-panel bg-[var(--surface-soft)] p-4">
              <p className="text-[0.62rem] font-semibold tracking-[0.14em] text-[var(--accent-cool)]">
                TODAY GUIDE
              </p>
              <p className="mt-2 text-sm font-semibold text-[var(--text-main)]">
                Start with one seed.
                <br />
                Save three tracks.
                <br />
                Export one playlist.
              </p>
            </div>

            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <p className="text-xs text-[var(--text-sub)]">Local profile</p>
              <p className="mt-0.5 text-sm font-semibold text-[var(--text-main)]">
                New Listener
              </p>
            </div>
          </div>
        </div>
      </aside>

      <nav className="fixed right-2 bottom-3 left-2 z-[60] rounded-2xl border border-[var(--line)] bg-[rgba(255,255,255,0.86)] p-1.5 shadow-[var(--shadow-soft)] backdrop-blur lg:hidden">
        <ul className="grid grid-cols-6 gap-1">
          {menus.map((menu) => {
            const active = isActive(pathname, menu.href);
            const Icon = menu.icon;
            return (
              <li key={menu.href}>
                <Link
                  href={menu.href}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-semibold transition-all ${
                    active
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--text-sub)] hover:bg-[var(--surface-soft)]"
                  }`}
                >
                  <Icon size={13} />
                  <span>{menu.mobileLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
