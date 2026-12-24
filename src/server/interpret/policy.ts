import { formatDate, humanize, plural, safeUrl } from "@/lib/format";
import type { Evidence, PolicyFinding } from "@/lib/views";
import type { RetailerResponse } from "../pricemend/schemas";
import { evidence, fact } from "./shared";

const yesNo = (v: boolean | null | undefined) => (v === true ? "Yes" : v === false ? "No" : null);

export function interpretPolicy(r: RetailerResponse): PolicyFinding {
  const name = r.name ?? r.id;
  const confidence = r.confidence ?? null;
  const windowText = r.no_deadline ? "No time limit stated" : r.window_days != null ? plural(r.window_days, "day") : null;
  const holiday = r.holiday_extension;
  // Without a plan that covers the store, Pricemend returns its name and little else.
  const full = windowText !== null || Boolean(r.summary || r.sources?.length);

  const sources: Evidence[] = (r.sources ?? []).map((url, i) =>
    evidence({ claim: "Return window and conditions", quote: i === 0 ? r.quote : null, url, confidence, readOn: r.reviewed ?? null }),
  );
  if (r.price_adjustment_quote) {
    sources.push(evidence({ claim: "Price adjustment", quote: r.price_adjustment_quote, url: r.price_adjustment_url, readOn: r.price_adjustment_read_on ?? null }));
  }
  if (holiday?.source_url) {
    sources.push(evidence({ claim: "Holiday extension", url: holiday.source_url, readOn: holiday.read_on ?? null }));
  }

  return {
    outcome: full ? "FOUND" : "PARTIAL",
    tone: "neutral",
    headline: windowText ? `${name}: ${windowText.toLowerCase()} to return` : full ? `${name}: no single return window` : `${name}: details not available`,
    explanation: full
      ? (r.summary ?? "Pricemend holds this policy but no summary of it.")
      : "Pricemend returned only this store's name. Your plan or trial may not include it.",
    confidence,
    evidence: sources,
    retailerId: r.id,
    retailer: name,
    summary: r.summary ?? null,
    window: [
      fact("Standard window", windowText),
      fact("Counted from", r.window_anchor ? humanize(r.window_anchor) : null),
      fact("Member window", r.member_window_days != null ? plural(r.member_window_days, "day") : null),
      fact("Membership", r.member_tier),
      ...(holiday?.status
        ? [fact("Holiday extension", holiday.extended_deadline ? `To ${formatDate(holiday.extended_deadline)}, for purchases ${formatDate(holiday.purchase_from) ?? "?"} to ${formatDate(holiday.purchase_to) ?? "?"}` : humanize(holiday.status))]
        : []),
    ],
    fees: [fact("Restocking fee", r.restocking_fee), fact("Return shipping fee", r.return_shipping_fee), fact("Fee details", r.fee_notes)],
    rules: [
      fact("Receipt", r.receipt_rule),
      fact("Item condition", r.opened_condition),
      fact("Online and in store", r.online_vs_instore),
      fact("Final sale items excluded", yesNo(r.excludes_final_sale)),
    ],
    adjustment: [
      fact("After a price drop", r.remedy === "adjust" ? "Refunds the difference" : r.remedy === "return" ? "Return and buy again" : null),
      fact("Adjustment window", r.price_adjustment_days != null ? plural(r.price_adjustment_days, "day") : null),
      fact("Rules", r.price_adjustment_rules),
    ],
    exclusions: r.exclusions ?? [],
    adjustmentExclusions: (r.price_adjustment_excludes ?? []).map((e) => ({ name: e.name ?? null, quote: e.quote ?? null })),
    notes: r.notes ?? null,
    sourceChecks: (r.source_watch?.pages ?? []).map((p) => ({
      covers: humanize(p.covers ?? "page"),
      status: p.status ?? "unknown",
      lastChecked: p.last_checked ?? null,
      url: safeUrl(p.url),
    })),
  };
}
