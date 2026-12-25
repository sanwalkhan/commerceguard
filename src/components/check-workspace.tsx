"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Check } from "@/lib/input";
import type { InvestigationView } from "@/lib/views";
import { ResultPanel } from "./findings";
import { InvestigationForm } from "./investigation-form";
import { Panel } from "./primitives";

type Props = { check: Check; submitLabel: string; needs: string[]; gets: string[]; next: string };

/** One check: form on the left, its result on the right. */
export function CheckWorkspace({ check, submitLabel, needs, gets, next }: Props) {
  const [view, setView] = useState<InvestigationView | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const output = useRef<HTMLDivElement>(null);
  const result = view?.results[0];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[23rem_minmax(0,1fr)]">
      <Panel className="p-5" aria-label="Details">
        <InvestigationForm
          initialChecks={[check]}
          submitLabel={submitLabel}
          busyLabel="Checking with Pricemend"
          onStart={() => setBusy(true)}
          onSettled={() => setBusy(false)}
          onDone={(v) => {
            // An identical request is still running; its record page updates itself.
            if (!v.results.length) return router.push(`/investigations/${v.id}`);
            setView(v);
            // On a phone the result is below the form.
            requestAnimationFrame(() => output.current?.scrollIntoView({ block: window.innerWidth < 1024 ? "start" : "nearest" }));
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
          <Panel className="border-dashed border-line-strong bg-transparent px-6 py-6 shadow-none sm:px-8">
            <h2 className="text-lg font-semibold">Your answer will appear here</h2>
            <div className="mt-4 grid gap-x-8 gap-y-5 md:grid-cols-2">
              {([["What you need", needs], ["What you'll get", gets]] as const).map(([title, items]) => (
                <div key={title}><h3 className="text-sm font-semibold">{title}</h3><ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2 marker:text-ink-3">{items.map((i) => <li key={i}>{i}</li>)}</ul></div>
              ))}
            </div>
            <p className="mt-5 max-w-[65ch] border-t border-line-strong pt-4 text-sm text-ink-2">{next}</p>
          </Panel>
        )}
      </div>
    </div>
  );
}
