import { formatDate, humanize, safeUrl } from "@/lib/format";
import { mainNotices, namesOthersOnly, officiallyListed } from "@/lib/recall";
import type { RecallFinding, RecallMatch } from "@/lib/views";
import { recallEntrySchema, type RecallCheckResponse } from "../pricemend/schemas";
import { OFFICIAL_KEY, type OfficialReads } from "./official";
import { evidence, fact, strings } from "./shared";

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const looksLikeRecall = (v: unknown): v is Dict =>
  isDict(v) && ("recall_date" in v || "hazards" in v || ("number" in v && "source" in v) || isDict(v.recall));

const plainModel = (v: unknown) => (typeof v === "string" ? v.toLowerCase().replace(/[^a-z0-9]/g, "") : "");

/**
 * Pricemend also looks for model numbers in the product's name, so "10000 mAh"
 * can match a notice for model 10000. Only the model that was entered counts.
 */
const sameModel = (entered: string | null | undefined, listed: unknown[]) => plainModel(entered) !== "" && listed.some((v) => plainModel(v) === plainModel(entered));

/**
 * The list is called `recalls` today, but Pricemend does not document that, so
 * fall back to finding it by its contents.
 */
export function findMatches(response: Dict, model?: string | null): RecallMatch[] {
  const lists = ["recalls", "matches", "results", ...Object.keys(response)];
  const key = lists.find((k) => Array.isArray(response[k]) && (response[k] as unknown[]).some(looksLikeRecall));
  if (!key) return [];
  const official = response[OFFICIAL_KEY] as OfficialReads | undefined;
  return (response[key] as unknown[]).filter(looksLikeRecall).flatMap((outer) => {
    const merged = isDict(outer.recall) ? { ...outer, ...outer.recall } : outer;
    const parsed = recallEntrySchema.safeParse(merged);
    if (!parsed.success) return [];
    const r = parsed.data;
    const level = [outer.confidence, outer.match, outer.match_level, outer.grade].find((v) => typeof v === "string");
    const reasons = [outer.reasons, outer.matched_on, outer.match_reasons, outer.why].map(strings).find((l) => l.length) ?? [];
    return [
      {
        id: r.id ?? null,
        title: r.title ?? null,
        product: r.product ?? null,
        firms: r.firms ?? [],
        agency: r.source_name ?? r.source ?? null,
        number: r.number ?? null,
        recallDate: r.recall_date ?? null,
        match: (level as string | undefined) ?? null,
        reasons,
        modelListed: sameModel(model, [isDict(outer.matched) ? outer.matched.model : null, ...reasons.map((v) => /\blists (?:the |this )?model ([^\s,;]+)/i.exec(v)?.[1])]),
        official: (official && plainModel(official.model) === plainModel(model) && official.notices[r.number ?? ""]) || null,
        hazards: r.hazards ?? [],
        remedies: r.remedies ?? [],
        models: r.models ?? [],
        soldAt: r.sold_at ?? [],
        contact: r.consumer_contact ?? null,
        url: safeUrl(r.url) ?? safeUrl(r.page),
      },
    ];
  });
}

const leavesOut = (m: RecallMatch) => m.official?.status === "EXCLUDED";
export const listsModel = (m: RecallMatch) => !leavesOut(m) && (m.modelListed || m.official?.status === "LISTED");

/**
 * Puts the best evidence first. Pricemend can list a notice that only shares
 * words with the product above one that lists its exact model number.
 */
const rank = (m: RecallMatch) => (officiallyListed(m) ? -1 : leavesOut(m) ? 3 : m.match === "exact" || m.match === "strong" ? 0 : listsModel(m) ? 1 : 2);

/**
 * Takes the most serious signal when signals disagree, and never reads a missing
 * signal as good news.
 */
export function recallOutcome(r: RecallCheckResponse): RecallFinding["outcome"] {
  const verdict = r.resale?.verdict;
  const match = r.best_match;
  if (verdict === "do_not_sell" || match === "exact" || match === "strong") return "CONFIRMED";
  if (verdict === "verify" || match === "possible" || r.recalled === true) return "POSSIBLE";
  if (verdict === "no_recall_found" || (r.recalled === false && !match)) return "NONE_FOUND";
  return "UNCLEAR";
}

const COPY = {
  CONFIRMED: {
    tone: "critical",
    headline: "This product matches a recall",
    explanation: "A barcode, or the brand and model together, match a recall notice.",
    nextStep: "Stop selling or using it. Open the official notice, confirm the affected units, and follow the remedy.",
  },
  POSSIBLE: {
    tone: "caution",
    headline: "Possible recall match, not confirmed",
    explanation: "Some of the details match a recall, but not enough to say it is this product.",
    nextStep: "Compare the label, model and date codes with the official notice before you list, sell or use it.",
  },
  NONE_FOUND: {
    tone: "neutral",
    headline: "No matching recall found",
    explanation: "Nothing matched in the recall data Pricemend holds. That does not prove the product is safe: a recall may be new, listed under another name, or issued by an agency Pricemend doesn't cover.",
    nextStep: "Check again before listing. The firmest answer comes from a barcode, or the brand and model together.",
  },
  UNCLEAR: {
    tone: "neutral",
    headline: "Recall status is unclear",
    explanation: "Pricemend answered without a clear verdict.",
    nextStep: "Treat the product as unchecked, and search the agency's site directly.",
  },
} as const;

const MODEL_ONLY = {
  headline: "A recall notice lists this model number",
  explanation: "The model number is in the notice, but Pricemend could not confirm the brand. Some recalls are published under the maker's name and cover other brands too.",
  nextStep: "Hold the product back. Open the notice, look for your brand and model, and check any serial numbers or dates it gives.",
};

/** Pricemend had a possible match, and the agency's own notice settles it. */
const LISTED = {
  explanation: "The official notice lists this brand and model. Pricemend had it as a possible match only.",
  nextStep: "Stop selling or using it. Open the official notice and check the serial number or date code, because some recalls cover only part of a model.",
};
const EXCLUDED = {
  headline: "The official notice leaves this model out",
  explanation: "A recall covers similar products, but the notice says this model number isn't included. That isn't proof it's safe.",
  nextStep: "Read the full model number on the label, and check it against the notice before you list it.",
};
const OTHER_MODELS = {
  headline: "The recall names other models",
  explanation: "A recall covers similar products, but its official notice lists other model numbers. That isn't proof yours is safe.",
  nextStep: "Check that you entered the full model number from the label. If it's right, this is probably a different product.",
};

export function interpretRecall(r: RecallCheckResponse, model?: string | null): RecallFinding {
  const reported = recallOutcome(r);
  const matches = findMatches(r, model).sort((a, b) => rank(a) - rank(b));
  const firm = matches.filter((m) => m.match === "exact" || m.match === "strong");
  const listed = reported === "POSSIBLE" && matches.some(officiallyListed);
  // Only when nothing else ties the product to a recall. A matching barcode always stands.
  const excluded = !matches.some(officiallyListed) && matches.some(leavesOut) && (reported === "POSSIBLE" || (reported === "CONFIRMED" && firm.length > 0 && firm.every((m) => m.match === "strong" && leavesOut(m))));
  const outcome = listed ? "CONFIRMED" : excluded ? "POSSIBLE" : reported;
  const modelOnly = outcome === "POSSIBLE" && !excluded && matches.some(listsModel);
  const store = r.store_return;
  const remedy = isDict(r.remedy) ? r.remedy : null;
  const text = (v: unknown) => strings(v).join("; ") || null;
  return {
    outcome,
    ...COPY[outcome],
    ...(modelOnly ? MODEL_ONLY : listed ? LISTED : excluded ? EXCLUDED : outcome === "POSSIBLE" && namesOthersOnly(matches) ? OTHER_MODELS : {}),
    confidence: r.best_match ?? null,
    verdict: r.resale?.verdict ?? null,
    matches,
    verdictReason: [fact("Why", r.resale?.why), fact("Law", r.resale?.law)].filter((f) => f.value !== null),
    remedy: (remedy
      ? [fact("Offered", text(remedy.offers)), fact("Contact", text(remedy.contact)), fact("Notice", text(remedy.notice))]
      : [fact("Offered", text(r.remedy))]
    ).filter((f) => f.value !== null),
    notCovered: r.coverage?.not_covered ?? null,
    storeReturn: store
      ? [fact("Store return deadline", formatDate(store.deadline)), fact("Days left", store.days_left)].filter((f) => f.value !== null)
      : [],
    evidence: mainNotices(outcome, matches).map((m) =>
      evidence({
        claim: m.title ?? m.product ?? "Recall notice",
        url: m.url,
        sourceName: m.agency,
        confidence: m.match ? `${humanize(m.match)} match` : null,
        readOn: null,
      }),
    ),
  };
}
