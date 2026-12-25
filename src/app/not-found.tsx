import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-24">
      <h1 className="text-xl font-semibold">There&apos;s nothing at this address</h1>
      <p className="mt-2 mb-6 text-ink-2">The record may have been deleted, or the link may be mistyped.</p>
      <Button asChild><Link href="/">Go to dashboard</Link></Button>
    </main>
  );
}
