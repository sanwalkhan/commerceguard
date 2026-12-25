"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "./ui/button";

/** Text to paste elsewhere in the app, with a button that copies it. */
export function CopyBlock({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }
  return (
    <div className="mt-3 rounded-md border bg-canvas">
      <pre tabIndex={0} aria-label={label} className="overflow-x-auto px-4 py-3 text-[0.8125rem] leading-relaxed text-ink-2">{text}</pre>
      <div className="flex items-center gap-3 border-t px-3 py-2">
        <Button size="sm" variant="secondary" onClick={copy}>{state === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}{state === "copied" ? "Copied" : "Copy"}</Button>
        <span role="status" className="text-sm text-ink-3">{state === "failed" ? "Copying was blocked. Select the text instead." : ""}</span>
      </div>
    </div>
  );
}
