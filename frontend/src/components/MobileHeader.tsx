"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGE_LABELS: Record<string, string> = {
  "/": "Discover",
  "/sessions": "Live Session",
  "/trail": "Trail Lab",
  "/import": "Import",
  "/my-taste": "My Taste",
  "/genre": "Genre Universe",
  "/settings": "Settings",
};

function resolveLabel(pathname: string): string {
  if (pathname === "/") return PAGE_LABELS["/"];
  const key = Object.keys(PAGE_LABELS).find((path) => path !== "/" && pathname.startsWith(path));
  return key ? PAGE_LABELS[key] : "Dig Deeper";
}

export default function MobileHeader() {
  const pathname = usePathname();
  const pageLabel = resolveLabel(pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[rgba(255,255,255,0.82)] px-4 py-2.5 backdrop-blur lg:hidden">
      <div className="mx-auto flex max-w-screen-sm items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold tracking-[0.12em] text-[var(--accent-cool)]">
            DIG DEEPER
          </p>
          <p className="truncate text-sm font-semibold text-[var(--text-main)]">{pageLabel}</p>
        </div>
        {pathname !== "/" ? (
          <Link href="/" className="btn-ghost rounded-lg px-2.5 py-1.5 text-[11px]">
            Home
          </Link>
        ) : (
          <Link href="/sessions" className="btn-ghost rounded-lg px-2.5 py-1.5 text-[11px]">
            Session
          </Link>
        )}
      </div>
    </header>
  );
}
