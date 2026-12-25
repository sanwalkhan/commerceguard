"use client";

import { useEffect, useState } from "react";
import { CircleCheck } from "lucide-react";

/** Confirms something that worked. Problems stay on the page, next to their cause. */
export const toast = (message: string) => window.dispatchEvent(new CustomEvent("cg-toast", { detail: message }));

export function Toaster() {
  const [shown, setShown] = useState<{ id: number; message: string } | null>(null);
  useEffect(() => {
    const show = (e: Event) => setShown({ id: Date.now(), message: (e as CustomEvent<string>).detail });
    window.addEventListener("cg-toast", show);
    return () => window.removeEventListener("cg-toast", show);
  }, []);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(null), 4000);
    return () => clearTimeout(timer);
  }, [shown]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-5 z-50 flex justify-center">
      {shown && <p key={shown.id} className="flex max-w-full items-center gap-2.5 rounded-lg bg-ink px-4 py-3 text-sm text-canvas shadow-float"><CircleCheck aria-hidden className="size-4 shrink-0" />{shown.message}</p>}
    </div>
  );
}
