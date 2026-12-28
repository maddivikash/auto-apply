"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children, icon, badge, warn, status, isNew }: { href: string; children: React.ReactNode; icon?: React.ReactNode; badge?: number; warn?: boolean; status?: string; isNew?: boolean }) {
  const path = usePathname();
  const active = href === "/profile" ? path === href : path?.startsWith(href);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} aria-label={status ? `Runner disconnected. ${status}` : undefined} title={status} className={`group relative flex h-9 items-center gap-2.5 rounded-[var(--radius-ctl)] px-2.5 text-[13.5px] transition-colors ${active ? "bg-surface font-medium text-fg shadow-[var(--ring)]" : "text-muted hover:bg-surface/70 hover:text-fg"}`}>
      <span className={active ? "text-accent" : "text-faint group-hover:text-muted"}>{icon}</span>
      <span className="flex-1">{children}</span>
      {isNew && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent">New</span>}
      {status ? <span className="h-2 w-2 rounded-full bg-danger" aria-hidden /> : badge && !active ? <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-on-accent">{badge}</span> : warn ? <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-label="Needs attention" /> : null}
    </Link>
  );
}
