"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { LoaderCircle } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { formatDateTime, formatDuration } from "@/lib/format";
import type { Probe } from "@/server/services/health";
import type { Fact } from "@/lib/views";
import { Facts } from "./findings";
import { Notice, Status } from "./primitives";
import { toast } from "./toast";
import { Button } from "./ui/button";

/** A destructive action asks once, and says what will happen. */
export function ConfirmButton({ path, label, confirmLabel, question, detail, done, then }: { path: string; label: string; confirmLabel: string; question: string; detail: string; done: string; then?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setProblem(null);
    try {
      await api(path, { method: "DELETE" });
      setOpen(false);
      toast(done);
      if (then) router.push(then);
      router.refresh();
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!busy) { setOpen(next); setProblem(null); } }}>
      <Dialog.Trigger asChild><Button variant="danger">{label}</Button></Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
        <Dialog.Content role="alertdialog" className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border bg-panel p-6 shadow-float">
          <Dialog.Title className="text-lg font-semibold">{question}</Dialog.Title>
          <Dialog.Description className="mt-2 text-ink-2">{detail}</Dialog.Description>
          {problem && <div className="mt-4"><Notice tone="critical">{problem}</Notice></div>}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close asChild><Button variant="secondary" disabled={busy}>Cancel</Button></Dialog.Close>
            <Button variant="danger" onClick={run} disabled={busy}>{busy && <LoaderCircle aria-hidden className="animate-spin" />}{confirmLabel}</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConnectionCheck() {
  const [state, setState] = useState<{ checkedAt: string; probes: Probe[]; plan: Fact[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setProblem(null);
    try {
      setState(await api("/api/health", { method: "POST" }));
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-semibold">Connections</h2>
          <p className="mt-0.5 text-sm text-ink-3">Tests each service now. Uses up to 3 Pricemend API calls, plus the MCP server.</p>
        </div>
        <Button variant="secondary" onClick={run} disabled={busy}>{busy && <LoaderCircle aria-hidden className="animate-spin" />}{busy ? "Testing" : "Test connections"}</Button>
      </div>
      <div aria-live="polite">
        {problem && <div className="mt-4"><Notice tone="critical">{problem}</Notice></div>}
        {state && (
          <>
            <ul className="mt-4 divide-y border-t">
              {state.probes.map((p) => (
                <li key={p.name} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[13rem_minmax(0,1fr)_auto]">
                  <Status tone={p.ok ? "good" : "critical"}>{p.name}</Status>
                  <span className="text-ink-2">{p.detail}</span>
                  <span className="text-sm text-ink-3 tabular-nums">{formatDuration(p.durationMs)}</span>
                </li>
              ))}
            </ul>
            {state.plan.length > 0 && <div className="mt-2 border-t pt-4"><h3 className="text-sm font-semibold">Your Pricemend plan, as Pricemend reports it</h3><Facts items={state.plan} /></div>}
            <p className="mt-2 text-sm text-ink-3">Tested {formatDateTime(state.checkedAt)}</p>
          </>
        )}
      </div>
    </div>
  );
}

export function SignOutButton() {
  return <Button variant="secondary" onClick={async () => { await api("/api/auth/sign-out", { method: "POST" }); window.location.assign("/sign-in"); }}>Sign out</Button>;
}
