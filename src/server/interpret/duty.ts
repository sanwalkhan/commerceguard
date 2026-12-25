import { countryName, dutyCurrency } from "@/lib/countries";
import { formatMoney, humanize } from "@/lib/format";
import type { InvestigationInput } from "@/lib/input";
import type { DutyFinding } from "@/lib/views";
import type { DutyResponse } from "../pricemend/schemas";
import { evidence, leftoverFacts } from "./shared";

const HANDLED = [
  "duty", "import_tax", "total_with_tax", "commodity_code", "currency", "choices", "complete", "needs", "not_included", "disclaimer", "data_built",
  "destination", "market", "market_name", "path", "matched_on", "origin_name", "customs_value", "customs_value_usd",
  "hts_code", "description", "origin", "destination", "value", "regular_duty", "additional", "total_duty", "effective_rate_pct", "fees", "total_with_fees", "hts_revision", "source",
];

/** Shows only amounts Pricemend returned. Nothing is added up or filled in here. */
export function interpretDuty(r: DutyResponse, input: InvestigationInput): DutyFinding {
  const currency = r.currency && /^[A-Z]{3}$/.test(r.currency) ? r.currency : dutyCurrency(input.destination);
  const totalDuty = r.total_duty ?? null;
  const calculated = totalDuty !== null;
  // Pricemend can return a total and still say it lacks something that would change it.
  const provisional = calculated && (r.complete === false || Boolean(r.needs?.length));
  const base = r.regular_duty ?? r.duty;
  // A trade agreement rate holds only with proof of origin, so it is never shown as the normal rate.
  const partner = /^preferential(?:: *(.+))?$/i.exec(r.duty?.kind ?? "");
  const text = (key: string) => (typeof r[key] === "string" ? (r[key] as string) : null);

  const missing = [
    partner && `This is the trade agreement rate. Without proof of origin, the normal rate applies.${r.matched_on ? ` Pricemend's note: “${r.matched_on}”` : ""}`,
    input.claimPreference && r.duty && !partner && "You claimed a trade agreement, but Pricemend didn't say it used an agreement rate.",
    ...(r.needs ?? []),
    base && base.amount == null && !input.quantity && "The regular rate may be charged by quantity. Add a quantity and unit, then calculate again.",
    !calculated && "Pricemend did not return a total for these details.",
    !input.claimPreference && "No trade agreement was claimed. A lower rate may apply if the goods qualify.",
  ].filter((v): v is string => typeof v === "string" && v !== "");

  return {
    outcome: provisional ? "PROVISIONAL" : calculated ? "CALCULATED" : "INCOMPLETE",
    tone: calculated && !provisional ? "neutral" : "caution",
    headline: calculated ? `${provisional ? "Provisional" : "Estimated"} duty ${formatMoney(totalDuty, currency)}${partner ? ", with a trade agreement" : ""}` : "Duty could not be totalled",
    explanation: `${provisional ? "Pricemend needs more detail before this is firm. " : ""}Estimate for goods worth ${formatMoney(input.customsValue ?? 0, currency)}, made in ${countryName(input.origin)} and imported into ${countryName(input.destination)}. Customs decides the final amount and classification.`,
    confidence: text("confidence"),
    evidence: r.hts_revision || text("source")
      ? [evidence({ claim: "Tariff rates and duty rules", sourceName: r.hts_revision ? `US tariff schedule, ${r.hts_revision}` : text("source") && !/^https?:/.test(text("source")!) ? text("source") : null, url: text("source"), readOn: r.data_built ?? null })]
      : [],
    htsCode: r.hts_code ?? r.commodity_code ?? input.htsCode ?? null,
    description: text("description"),
    origin: input.origin ?? "",
    destination: input.destination,
    currency,
    value: input.customsValue ?? 0,
    regular: base ? { label: partner ? `Trade agreement duty${partner[1] ? ` (${partner[1]})` : ""}` : "Regular duty", rateText: base.rate_text ?? null, amount: base.amount ?? null } : null,
    additional: (r.additional ?? []).map((a) => ({ heading: a.heading ?? null, program: a.program ?? null, ratePct: a.rate_pct ?? null, amount: a.amount ?? null })),
    fees: Object.entries(r.fees ?? {}).flatMap(([k, v]) => (typeof v === "number" ? [{ label: humanize(k), amount: v }] : [])),
    totalDuty,
    effectiveRatePct: r.effective_rate_pct ?? null,
    totalWithFees: r.total_with_fees ?? null,
    tax: r.import_tax ? { name: r.import_tax.name ?? "Import tax", ratePct: r.import_tax.rate_pct ?? null, amount: r.import_tax.amount ?? null, note: r.import_tax.note ?? null } : null,
    totalWithTax: r.total_with_tax ?? null,
    choices: (r.choices ?? []).flatMap((c) => (c.code ? [{ code: c.code, description: c.description ?? null }] : [])),
    notIncluded: r.not_included ?? [],
    disclaimer: r.disclaimer ?? null,
    revision: r.hts_revision ?? null,
    missing,
    other: leftoverFacts(r, HANDLED),
  };
}
