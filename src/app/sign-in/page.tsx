import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Brand } from "@/components/app-nav";
import { Badge, Notice } from "@/components/primitives";
import { SignInForm } from "@/components/sign-in-form";
import { ThemeSwitch } from "@/components/theme-switch";
import { accessMode } from "@/lib/session";
import type { Tone } from "@/lib/views";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

const EXAMPLE: [string, string, Tone, string][] = [
  ["Rechargeable hand warmer", "Matches a recall for fire risk", "critical", "Don't sell"],
  ["Window air conditioner", "Its model number is in a notice", "caution", "Check first"],
  ["Plain wooden pencil", "Nothing matched", "neutral", "No recall found"],
];

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const mode = accessMode(process.env);
  if (mode === "open") redirect("/");
  const { next } = await searchParams;
  // Same-site paths only; "//host" and "/\host" would leave the site.
  const target = typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/";
  return (
    <div className="grid min-h-dvh grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-5 py-5 sm:px-10">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3"><Brand /><ThemeSwitch /></header>
        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.015em]">Sign in to your workspace</h1>
          <p className="mt-2 text-ink-2">Check recalls, returns, store policies and import duty before you buy, list or ship.</p>
          {mode === "password" ? <SignInForm next={target} /> : (
            <div className="mt-6"><Notice tone="caution" title="Sign-in isn't set up yet">Set APP_PASSWORD (12 or more characters) and SESSION_SECRET (32 or more) on the server, then restart it. Without them, anyone with this address could spend your API quota.</Notice></div>
          )}
          <p className="mt-7 text-sm text-ink-3">New here? <Link href="/guide" className="rounded-sm text-link underline underline-offset-2">Read the user guide</Link>. It doesn&apos;t need a password.</p>
        </main>
      </div>
      <aside aria-label="What CommerceGuard does" className="hidden items-center justify-center border-l bg-accent-soft px-12 lg:flex">
        <div className="w-full max-w-lg">
          <p className="text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] text-balance">Find out what you shouldn&apos;t be selling, before a customer does.</p>
          <div className="mt-8 overflow-hidden rounded-lg border bg-panel shadow-float">
            <p className="border-b px-5 py-3 text-sm text-ink-3">Example of a checked stock list</p>
            <ul className="divide-y">
              {EXAMPLE.map(([name, why, tone, verdict]) => (
                <li key={name} className="flex items-center justify-between gap-4 px-5 py-3.5"><span className="min-w-0"><span className="block font-medium">{name}</span><span className="block text-sm text-ink-3">{why}</span></span><Badge tone={tone}><span className="whitespace-nowrap">{verdict}</span></Badge></li>
              ))}
            </ul>
          </div>
          <p className="mt-6 max-w-[46ch] text-ink-2">Every answer comes from Pricemend&apos;s data and links to the official page, so you can check it yourself.</p>
        </div>
      </aside>
    </div>
  );
}
