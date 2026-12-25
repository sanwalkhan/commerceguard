import { Circle, LoaderCircle } from "lucide-react";
import { CHECK_LABELS, type Check } from "@/lib/input";
import type { InvestigationEvent, Tone } from "@/lib/views";
import { ToneIcon } from "./primitives";

type Step = { key: string; label: string; note: string; state: "waiting" | "running" | Tone };

/** Built only from what the server has reported. A step is never marked done early. */
export function progressSteps(checks: Check[], events: InvestigationEvent[]): Step[] {
  const accepted = events.some((e) => e.type === "accepted");
  const saving = events.some((e) => e.type === "saving");
  return [
    { key: "accepted", label: "Checking your details", note: accepted ? "Accepted" : "Sending", state: accepted ? "good" : "running" },
    ...checks.map((check): Step => {
      const last = events.findLast((e) => e.type === "check" && e.check === check);
      const state = last?.type === "check" ? last.state : null;
      return {
        key: check,
        label: CHECK_LABELS[check],
        ...(state === null ? { note: "Waiting", state: "waiting" as const }
          : state === "asking" ? { note: "Asking Pricemend", state: "running" as const }
          : state === "SUCCEEDED" ? { note: "Answered", state: "good" as const }
          : state === "FAILED" ? { note: "Failed. The report says why", state: "critical" as const }
          : { note: "Skipped, needs more detail", state: "neutral" as const }),
      };
    }),
    { key: "saving", label: "Preparing your report", note: saving ? "Saving" : "Waiting", state: saving ? "running" : "waiting" },
  ];
}

export function RunProgress({ checks, events }: { checks: Check[]; events: InvestigationEvent[] }) {
  return (
    <ol aria-label="Progress" aria-live="polite" className="space-y-3">
      {progressSteps(checks, events).map((s) => (
        <li key={s.key} className="flex items-start gap-2.5 text-sm">
          {s.state === "running" ? <LoaderCircle aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin text-accent" /> : s.state === "waiting" ? <Circle aria-hidden className="mt-0.5 size-4 shrink-0 text-line-strong" /> : <ToneIcon tone={s.state} className="mt-0.5" />}
          <span className="min-w-0"><span className="block font-medium">{s.label}</span><span className="block text-ink-3">{s.note}</span></span>
        </li>
      ))}
    </ol>
  );
}
