import Link from "next/link";
import { formatDate, formatMoney } from "@/lib/format";
import { CHECK_LABELS } from "@/lib/input";
import type { Tone } from "@/lib/views";
import type { InvestigationSummary } from "@/server/services/investigations";
import { Status } from "./primitives";

export const OUTCOMES: Record<string, { text: string; tone: Tone }> = {
  RETURN_OPEN: { text: "Return open", tone: "good" },
  ADJUSTMENT_ONLY: { text: "Adjustment only", tone: "caution" },
  WINDOW_CLOSED: { text: "Window closed", tone: "critical" },
  NOT_ELIGIBLE: { text: "Not eligible", tone: "critical" },
  UNKNOWN: { text: "Eligibility unknown", tone: "neutral" },
  CONFIRMED: { text: "Recall match", tone: "critical" },
  POSSIBLE: { text: "Possible recall", tone: "caution" },
  NONE_FOUND: { text: "No recall found", tone: "neutral" },
  UNCLEAR: { text: "Recall unclear", tone: "neutral" },
  CALCULATED: { text: "Duty estimated", tone: "neutral" },
  PROVISIONAL: { text: "Duty provisional", tone: "caution" },
  INCOMPLETE: { text: "Duty incomplete", tone: "caution" },
  FOUND: { text: "Policy found", tone: "neutral" },
  PARTIAL: { text: "Policy limited", tone: "caution" },
};

function outcomeOf(c: InvestigationSummary["checks"][number], item: InvestigationSummary) {
  if (c.status === "FAILED") return { text: `${CHECK_LABELS[c.check]} failed`, tone: "critical" as const };
  if (c.status === "INSUFFICIENT_INPUT") return { text: `${CHECK_LABELS[c.check]} not checked`, tone: "neutral" as const };
  if (!c.outcome) return { text: `${CHECK_LABELS[c.check]} cleared`, tone: "neutral" as const };
  if (c.outcome === "CALCULATED" && item.duty) return { text: `Duty ${formatMoney(item.duty.amount, item.duty.currency)}`, tone: "neutral" as const };
  return OUTCOMES[c.outcome] ?? { text: c.outcome, tone: "neutral" as const };
}

export function InvestigationList({ items }: { items: InvestigationSummary[] }) {
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id} className="relative px-5 py-3.5 hover:bg-raised/50">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6">
            <Link href={`/investigations/${item.id}`} className="min-w-0 truncate rounded-sm font-medium after:absolute after:inset-0">{item.title}</Link>
            <time dateTime={item.createdAt} className="text-sm text-ink-3">{formatDate(item.createdAt)}</time>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1">
            {item.checks.length ? item.checks.map((c) => { const o = outcomeOf(c, item); return <Status key={c.check} tone={o.tone}>{o.text}</Status>; }) : <Status tone="neutral">{item.status === "RUNNING" ? "Running" : "Did not finish"}</Status>}
          </div>
        </li>
      ))}
    </ul>
  );
}
