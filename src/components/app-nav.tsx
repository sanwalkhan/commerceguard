"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Activity, BookOpen, Boxes, ChevronsLeft, ChevronsRight, FileText, History, LayoutDashboard, LogOut, Menu, MessageSquareText, PackageSearch, Plus, RotateCcw, ScanSearch, Settings, ShieldAlert, Ship, X, type LucideIcon } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ThemeSwitch, useNavCollapsed } from "./theme-switch";
import { Button } from "./ui/button";

type Item = { href: string; label: string; icon: LucideIcon };
const GROUPS: { label: string; items: Item[] }[] = [
  { label: "Overview", items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "Investigations",
    items: [
      { href: "/stock", label: "Stock check", icon: PackageSearch },
      { href: "/investigations/new", label: "Product investigation", icon: ScanSearch },
      { href: "/returns", label: "Returns and refunds", icon: RotateCcw },
      { href: "/recalls", label: "Product recalls", icon: ShieldAlert },
      { href: "/duty", label: "Tariffs and imports", icon: Ship },
      { href: "/retailers", label: "Retailer policies", icon: FileText },
    ],
  },
  { label: "AI tools", items: [{ href: "/assistant", label: "Commerce assistant", icon: MessageSquareText }] },
  {
    label: "Workspace",
    items: [
      { href: "/investigations", label: "Investigation history", icon: History },
      { href: "/products", label: "Saved products", icon: Boxes },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/usage", label: "API usage", icon: Activity },
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/guide", label: "User guide", icon: BookOpen },
    ],
  },
];

const isActive = (href: string, pathname: string) =>
  href === "/" ? pathname === "/" : href === "/investigations" ? pathname.startsWith(href) && pathname !== "/investigations/new" : pathname === href || pathname.startsWith(`${href}/`);

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 text-[1.0625rem] font-semibold tracking-[-0.01em]">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="7" fill="var(--color-accent)" />
        <path d="M7 10h15M7 16h8M7 22h5" stroke="var(--color-on-accent)" strokeOpacity="0.55" strokeWidth="2.4" strokeLinecap="round" />
        <path d="m15.5 20.5 3.6 3.6 6.4-8" fill="none" stroke="var(--color-on-accent)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={cn(compact && "nav-collapsed:sr-only")}>CommerceGuard</span>
    </span>
  );
}

/** `rail` links shrink to icons when the sidebar is collapsed. The drawer's never do. */
function Links({ rail = false, onNavigate }: { rail?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-5">
      {GROUPS.map((group) => (
        <div key={group.label}>
          <p className={cn("mb-1 px-2.5 text-[0.8125rem] text-ink-3", rail && "nav-collapsed:sr-only")}>{group.label}</p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map(({ href, label, icon: Icon }) => {
              const active = isActive(href, pathname);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    title={rail ? label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm text-ink-2 transition-colors hover:bg-raised hover:text-ink pointer-coarse:h-11",
                      rail && "nav-collapsed:justify-center nav-collapsed:px-0",
                      active && "bg-accent-soft font-medium text-ink hover:bg-accent-soft",
                    )}
                  >
                    <Icon aria-hidden className={cn("size-[1.125rem] shrink-0 text-ink-3", active && "text-accent")} />
                    <span className={cn("truncate", rail && "nav-collapsed:sr-only")}>{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar() {
  const [collapsed, setCollapsed] = useNavCollapsed();
  return (
    <aside className="sticky top-0 hidden h-dvh w-62 shrink-0 flex-col border-r bg-rail nav-collapsed:w-17 lg:flex">
      <div className="flex h-16 shrink-0 items-center px-4 nav-collapsed:justify-center nav-collapsed:px-0"><Link href="/" aria-label="CommerceGuard, go to dashboard" className="rounded-md"><Brand compact /></Link></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2"><Links rail /></div>
      <div className="border-t p-3">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Expand menu" : undefined}
          className="flex h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-sm text-ink-3 hover:bg-raised hover:text-ink nav-collapsed:justify-center nav-collapsed:px-0"
        >
          {collapsed ? <ChevronsRight aria-hidden className="size-[1.125rem]" /> : <ChevronsLeft aria-hidden className="size-[1.125rem]" />}
          <span className="nav-collapsed:sr-only">{collapsed ? "Expand menu" : "Collapse menu"}</span>
        </button>
      </div>
    </aside>
  );
}

async function signOut() {
  await api("/api/auth/sign-out", { method: "POST" });
  window.location.assign("/sign-in");
}

function Where() {
  const pathname = usePathname();
  const group = GROUPS.find((g) => g.items.some((i) => isActive(i.href, pathname)));
  const item = group?.items.find((i) => isActive(i.href, pathname));
  if (!group || !item) return null;
  return <p className="min-w-0 truncate text-sm text-ink-3">{item.href !== "/" && <>{group.label} <span aria-hidden className="mx-1.5 text-line-strong">/</span> </>}<span className="font-medium text-ink">{item.label}</span></p>;
}

/** Phone: brand and menu. Larger screens: where you are, the theme and sign-out. */
export function TopBar({ canSignOut }: { canSignOut: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b bg-rail px-4 sm:px-6 lg:h-16 lg:px-8">
      <Link href="/" aria-label="CommerceGuard, go to dashboard" className="rounded-md lg:hidden"><Brand /></Link>
      <div className="hidden min-w-0 lg:block"><Where /></div>
      <div className="flex items-center gap-2">
        <ThemeSwitch className="hidden sm:flex" />
        <Button asChild size="sm" className="hidden h-9 lg:inline-flex"><Link href="/investigations/new"><Plus aria-hidden />New investigation</Link></Button>
        {canSignOut && <Button variant="ghost" size="icon" aria-label="Sign out" title="Sign out" className="hidden lg:inline-flex" onClick={signOut}><LogOut aria-hidden /></Button>}
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild><Button variant="ghost" size="icon" aria-label="Open menu" className="lg:hidden"><Menu /></Button></Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-30 bg-overlay" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-40 flex w-80 max-w-[88vw] flex-col border-r bg-rail shadow-float">
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <div className="flex h-14 shrink-0 items-center justify-between border-b pr-2 pl-4">
                <Brand />
                <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close menu"><X /></Button></Dialog.Close>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
                <Button asChild className="mb-5 w-full"><Link href="/investigations/new" onClick={() => setOpen(false)}><Plus aria-hidden />New investigation</Link></Button>
                <Links onNavigate={() => setOpen(false)} />
              </div>
              <div className="flex items-center justify-between gap-3 border-t p-3">
                <ThemeSwitch />
                {canSignOut && <Button variant="ghost" onClick={signOut}><LogOut aria-hidden />Sign out</Button>}
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    </header>
  );
}
