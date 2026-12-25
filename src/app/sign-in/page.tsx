import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/sign-in-form";
import { accessMode } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const mode = accessMode(process.env);
  if (mode === "open") redirect("/");
  const { next } = await searchParams;
  // Same-site paths only; "//host" and "/\host" would leave the site.
  const target = typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/";
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <h1 className="text-xl font-semibold">CommerceGuard</h1>
      {mode === "password" ? <SignInForm next={target} /> : (
        <p className="mt-2 text-ink-2">Sign-in isn&apos;t set up yet. Set APP_PASSWORD (12 or more characters) and SESSION_SECRET (32 or more) on the server, then restart it. Without them, anyone with this address could spend your API quota.</p>
      )}
      <p className="mt-6 text-sm text-ink-3">New here? <Link href="/guide" className="rounded-sm text-link underline underline-offset-2">Read the user guide</Link></p>
    </main>
  );
}
