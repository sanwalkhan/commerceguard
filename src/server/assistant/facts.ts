// Turns the assistant's lookups into the same findings the other pages show, so
// recall status, deadlines and duty never depend on the model's wording.
import { formatDate, formatMoney } from "@/lib/format";
import type { AssistantAnswer, FactCard } from "@/lib/assistant";
import { investigationInputSchema } from "@/lib/input";
import type { Answer } from "@/lib/views";
import { interpretEligibility } from "../interpret/eligibility";
import { interpretRecall } from "../interpret/recall";
import { dutySchema, eligibilitySchema, recallCheckSchema, retailerSchema, type RetailerResponse } from "../pricemend/schemas";
import type { ToolRun } from "./run";

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const say = (a: Answer) => ({ yes: "Yes", no: "No", unknown: "Not known" })[a];

function policies(runs: ToolRun[]): Map<string, RetailerResponse> {
  const found = new Map<string, RetailerResponse>();
  for (const run of runs) {
    if (!run.ok || !isDict(run.data) || !("window_days" in run.data)) continue;
    const parsed = retailerSchema.safeParse(run.data);
    if (parsed.success) found.set(parsed.data.id, parsed.data);
  }
  return found;
}

export function factCards(runs: ToolRun[], today: string): FactCard[] {
  const stores = policies(runs);
  const cards: FactCard[] = [];
  for (const run of runs) {
    if (!run.ok || !isDict(run.data)) continue;

    if (run.name === "eligibility") {
      const parsed = eligibilitySchema.safeParse(run.data);
      if (!parsed.success) continue;
      const f = interpretEligibility(parsed.data, investigationInputSchema.parse({ member: Boolean(parsed.data.member_tier), category: run.category?.slice(0, 80) }), { policy: stores.get(parsed.data.store) ?? null, asOf: today });
      cards.push({
        kind: "return",
        title: f.retailer,
        tone: f.tone,
        headline: f.headline,
        facts: [
          { label: "Return", value: f.categoryRule.length ? "Depends" : say(f.canReturn) },
          ...(f.categoryRule.length ? [] : [{ label: "Last day to return", value: f.deadline && f.orLater ? `At least ${formatDate(f.deadline)}` : formatDate(f.deadline) }]),
          ...(f.categoryRule.length ? [{ label: "The store's rule", value: f.categoryRule.join(" ") }, { label: "What that means here", value: f.explanation }] : []),
          { label: "Price adjustment", value: say(f.canAdjust) },
          ...(f.adjustDeadline ? [{ label: "Last day to ask for it", value: formatDate(f.adjustDeadline) }] : []),
          ...f.fees.slice(0, 2),
          ...(f.basis ? [{ label: "How the date was worked out", value: f.basis }] : []),
        ],
      });
    }

    const recall = run.name === "check_recall" ? run.data : run.name === "import_check" && isDict(run.data.recall) ? run.data.recall : null;
    if (recall) {
      const parsed = recallCheckSchema.safeParse(recall);
      if (parsed.success) {
        const f = interpretRecall(parsed.data, typeof run.args.model === "string" ? run.args.model : null);
        const [first] = f.matches;
        cards.push({
          kind: "recall",
          title: first?.title ?? "Recall check",
          tone: f.tone,
          headline: f.headline,
          facts: first ? [{ label: "Agency", value: first.agency }, { label: "Recall date", value: formatDate(first.recallDate) }, { label: "Remedy", value: first.remedies.join(" ") || null }] : [],
          recall: f.outcome,
        });
      }
    }

    const duty = run.name === "import_duty" ? run.data : run.name === "import_check" && isDict(run.data.duty) ? run.data.duty : null;
    if (duty) {
      const parsed = dutySchema.safeParse(duty);
      if (parsed.success && parsed.data.total_duty != null) {
        const d = parsed.data;
        const currency = d.currency ?? "USD";
        const firm = d.complete !== false && !d.needs?.length;
        cards.push({
          kind: "duty",
          title: d.hts_code ?? d.commodity_code ?? "Import duty",
          tone: firm ? "neutral" : "caution",
          headline: `${firm ? "Estimated" : "Provisional"} duty ${formatMoney(d.total_duty, currency)}`,
          facts: [
            { label: "Effective rate", value: d.effective_rate_pct != null ? `${d.effective_rate_pct}%` : null },
            ...(d.total_with_fees != null ? [{ label: "Total with fees", value: formatMoney(d.total_with_fees, currency) }] : []),
            ...(d.total_with_tax != null ? [{ label: "Total with tax", value: formatMoney(d.total_with_tax, currency) }] : []),
            ...(d.needs?.length ? [{ label: "Still needed", value: d.needs.join(" ") }] : []),
          ],
        });
      }
    }
  }
  return cards.slice(-6);
}

const SEVERITY = ["CONFIRMED", "POSSIBLE", "NONE_FOUND"] as const;
const LABEL = { CONFIRMED: "confirmed", POSSIBLE: "possible", NONE_FOUND: "none_found" } as const;

/** Read from the lookup. The model has no say in it. */
export function recallLabel(cards: FactCard[]): AssistantAnswer["recallMatch"] {
  const worst = SEVERITY.find((s) => cards.some((c) => c.recall === s));
  return worst ? LABEL[worst] : "not_applicable";
}
