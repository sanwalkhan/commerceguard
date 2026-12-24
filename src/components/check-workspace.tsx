"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Check } from "@/lib/input";
import type { InvestigationView } from "@/lib/views";
import { ResultPanel } from "./findings";
import { InvestigationForm } from "./investigation-form";
import { EmptyState, Panel } from "./primitives";

type Props = { check: Check; submitLabel: string; busyLabel: string; emptyTitle: string; emptyText: string };

/** One check: form on the left, its result on the right. */
export function CheckWorkspace({ check, submitLabel, busyLabel, emptyTitle, emptyText }: Props) {
  const [view, setView] = useState<InvestigationView | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const output = useRef<HTMLDivElement>(null);
  const result = view?.results[0];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[21rem_minmax(0,1fr)]">
      <Panel className="p-5" aria-label="Details">
        <InvestigationForm
          initialChecks={[check]}
          submitLabel={submitLabel}
          busyLabel={busyLabel}
          onStart={() => setBusy(true)}
          onSettled={() => setBusy(false)}
          onDone={(v) => {
            // An identical request is still running; its record page updates itself.
            if (!v.results.length) return router.push(`/investigations/${v.id}`);
            setView(v);
            // On a phone the result is below the form.
            requestAnimationFrame(() => output.current?.scrollIntoView({ block: "nearest" }));
          }}
        />
      </Panel>
      <div ref={output} aria-live="polite" className="min-w-0 scroll-mt-20">
        {result && view ? (
          <div className={busy ? "opacity-60" : undefined}>
            <ResultPanel result={result} showLabel={false} />
            <p className="mt-3 text-sm text-ink-3">
              Saved to history. <Link href={`/investigations/${view.id}`} className="text-link underline underline-offset-2">Open the record</Link>
            </p>
          </div>
        ) : (
          <Panel className="border-dashed bg-transparent"><EmptyState title={emptyTitle}>{emptyText}</EmptyState></Panel>
        )}
      </div>
    </div>
  );
}
