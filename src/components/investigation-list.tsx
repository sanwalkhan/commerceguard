import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatDate, formatMoney } from "@/lib/format";
import { CHECK_LABELS } from "@/lib/input";
import type { Tone } from "@/lib/views";
import type { InvestigationSummary } from "@/server/services/investigations";
import { Badge } from "./primitives";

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

export function Outcomes({ item }: { item: InvestigationSummary }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {item.checks.length ? item.checks.map((c) => { const o = outcomeOf(c, item); return <Badge key={c.check} tone={o.tone}>{o.text}</Badge>; }) : <Badge tone="neutral">{item.status === "RUNNING" ? "Running" : "Did not finish"}</Badge>}
    </div>
  );
}

export function InvestigationList({ items }: { items: InvestigationSummary[] }) {
  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id} className="relative flex items-center gap-4 px-5 py-3.5 hover:bg-raised">
          <div className="min-w-0 flex-1">
            <Link href={`/investigations/${item.id}`} className="rounded-sm font-medium break-words after:absolute after:inset-0">{item.title}</Link>
            <p className="mt-0.5 text-sm text-ink-3">{item.retailer && item.title !== `${item.retailer} purchase` && `${item.retailer}, `}<time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time></p>
            <div className="mt-2"><Outcomes item={item} /></div>
          </div>
          <span aria-hidden className="hidden shrink-0 items-center gap-1 text-sm text-link sm:flex">View details<ChevronRight className="size-4" /></span>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3 sm:hidden" />
        </li>
      ))}
    </ul>
  );
}
