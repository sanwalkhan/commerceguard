"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Activity, BookOpen, FileText, History, LayoutList, Menu, MessageSquareText, PackageSearch, Plus, RotateCcw, Settings, ShieldAlert, Ship, X } from "lucide-react";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";

const GROUPS = [
  { items: [{ href: "/", label: "Overview", icon: LayoutList }, { href: "/stock", label: "Stock check", icon: PackageSearch }, { href: "/assistant", label: "Assistant", icon: MessageSquareText }] },
  {
    label: "Single checks",
    items: [
      { href: "/returns", label: "Return eligibility", icon: RotateCcw },
      { href: "/recalls", label: "Recalls", icon: ShieldAlert },
      { href: "/duty", label: "Import duty", icon: Ship },
      { href: "/retailers", label: "Retailer policies", icon: FileText },
    ],
  },
  {
    label: "Records",
    items: [
      { href: "/investigations", label: "History", icon: History },
      { href: "/usage", label: "API usage", icon: Activity },
      { href: "/settings", label: "Settings", icon: Settings },
      { href: "/guide", label: "User guide", icon: BookOpen },
    ],
  },
];

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-sm font-semibold tracking-[-0.01em]">
      <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
        <path d="M4 7h20M4 15h12M4 23h7" stroke="var(--color-ink-3)" strokeWidth="2.8" strokeLinecap="round" />
        <path d="m16 22 4 4 8-10" fill="none" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      CommerceGuard
    </Link>
  );
}

function Links({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-6">
      <Button asChild size="sm" variant="secondary" className="h-9 justify-start">
        <Link href="/investigations/new" onClick={onNavigate}>
          <Plus aria-hidden /> New investigation
        </Link>
      </Button>
      {GROUPS.map((group, i) => (
        <div key={i}>
          {group.label && <p className="mb-1.5 px-2.5 text-[0.8125rem] text-ink-3">{group.label}</p>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map(({ href, label, icon: Icon }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href) && pathname !== "/investigations/new";
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn("flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm text-ink-2 hover:bg-panel hover:text-ink", active && "bg-raised font-medium text-ink hover:bg-raised")}
                  >
                    <Icon aria-hidden className={cn("size-4 text-ink-3", active && "text-ink")} />
                    {label}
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

export function AppNav() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-7 overflow-y-auto border-r bg-rail px-3 py-5 lg:flex">
        <div className="px-2.5"><Brand /></div>
        <Links />
      </aside>
      <div className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-rail px-4 lg:hidden">
        <Brand />
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger asChild>
            <Button variant="ghost" size="icon" aria-label="Open menu"><Menu /></Button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-30 bg-black/60" />
            <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col gap-6 overflow-y-auto border-r bg-rail px-3 py-4">
              <Dialog.Title className="sr-only">Menu</Dialog.Title>
              <div className="flex items-center justify-between pl-2.5">
                <Brand />
                <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close menu"><X /></Button></Dialog.Close>
              </div>
              <Links onNavigate={() => setOpen(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    </>
  );
}
