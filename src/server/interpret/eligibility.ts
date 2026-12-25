import { formatDate, plural } from "@/lib/format";
import type { InvestigationInput } from "@/lib/input";
import type { Answer, EligibilityFinding, Evidence } from "@/lib/views";
import type { EligibilityResponse, RetailerResponse } from "../pricemend/schemas";
import { evidence, fact } from "./shared";

export type EligibilityContext = {
  /** The store's own record. Needed to tell a return window from a price-match window. */
  policy?: RetailerResponse | null;
  /** The day the check was made, YYYY-MM-DD. */
  asOf?: string;
};

const DAY = 86_400_000;
const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

type Window = { answer: Answer; deadline: string | null; daysLeft: number | null; days: number | null; kind: string | null; basis: string | null };

/**
 * Pricemend's `deadline` belongs to the remedy it recommends. When that is a
 * price adjustment with its own window, the date says nothing about returns.
 */
export function deadlineIsForPriceMatch(r: EligibilityResponse, policy: RetailerResponse | null, member: boolean): boolean {
  const match = r.price_adjustment?.window_days ?? policy?.price_adjustment_days ?? null;
  if (match === null || r.window_days !== match || r.window_source === "season") return false;
  if (!policy) return true;
  return policy.no_deadline === true || returnDays(policy, member) !== match;
}

const returnDays = (policy: RetailerResponse, member: boolean) => (member ? policy.member_window_days : null) ?? policy.window_days ?? null;

function returnWindow(r: EligibilityResponse, policy: RetailerResponse | null, member: boolean, asOf: string): Window {
  const none: Window = { answer: "unknown", deadline: null, daysLeft: null, days: null, kind: null, basis: null };
  if (r.applies === false) return none;
  const listed = r.remedies ? r.remedies.includes("return") : null;
  if (listed === false) return { ...none, answer: "no" };
  const usesMember = member && policy?.member_window_days != null;
  const usual = usesMember ? "Member window" : "Standard window";

  if (!deadlineIsForPriceMatch(r, policy, member)) {
    // "season" can be reported even when a longer member window sets the date.
    const seasonal = r.window_source === "season" && !(r.deadline && r.season?.claim_by && r.deadline > r.season.claim_by);
    const answer: Answer =
      r.expired === true || r.eligible === false ? "no" : r.eligible !== true ? "unknown" : listed || r.remedy === "return" ? "yes" : "unknown";
    return { answer, deadline: r.deadline ?? null, daysLeft: r.days_left ?? null, days: r.window_days ?? null, kind: seasonal ? "Seasonal extension" : r.window_days != null || r.window_source ? usual : null, basis: null };
  }

  if (!policy) return { ...none, basis: "Pricemend gave only the price-match deadline, and the store's return window could not be read." };
  if (policy.no_deadline) return { ...none, answer: "yes", basis: "The store states no time limit for returns." };
  const days = returnDays(policy, member);
  if (days === null || !r.purchased) return { ...none, basis: "Pricemend gave only the price-match deadline, and holds no single return window for this store." };

  let deadline = addDays(r.purchased, days);
  let kind = usual;
  const from = policy.window_anchor ? "" : " Some stores count from delivery, which would be later.";
  let basis = `Worked out by CommerceGuard: the store's ${days}-day window, counted from the purchase date.${from}`;
  const holiday = policy.holiday_extension;
  const inHoliday = holiday?.status === "extended" && Boolean(holiday.purchase_from && holiday.purchase_to) && r.purchased >= holiday.purchase_from! && r.purchased <= holiday.purchase_to!;
  if (inHoliday && holiday?.extended_deadline && holiday.extended_deadline > deadline) {
    deadline = holiday.extended_deadline;
    kind = "Seasonal extension";
    basis = "The store's holiday extension.";
  }
  const openEnded = inHoliday && !holiday?.extended_deadline;
  if (openEnded) basis += " The store also extends holiday purchases, but Pricemend has no date for that.";
  const open = asOf <= deadline;
  return { answer: open ? "yes" : openEnded ? "unknown" : "no", deadline, daysLeft: daysBetween(asOf, deadline), days, kind, basis };
}

/**
 * Pricemend holds one holiday date per store, but a store can give paid members
 * a later one (Best Buy, 2026: Jan 31 against Jan 15). So for a member the
 * holiday date is safe to act on while open, and proves nothing once passed.
 */
const isMemberHoliday = (w: Window, policy: RetailerResponse | null, member: boolean) =>
  member && w.kind === "Seasonal extension" && !(policy && policy.member_window_days == null);

const sentences = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z0-9])/).map((s) => s.trim());

/** The store's own sentence on what members get during the holidays, quoted and not interpreted. */
const memberTerms = (texts: string[]) =>
  texts.flatMap(sentences).find((s) => /\bmembers?\b/i.test(s) && /\bholiday|\bextended/i.test(s) && /\b20\d\d\b/.test(s)) ?? null;

const SETS_A_WINDOW = /\b\d+[ -](?:day|week|month|year)|\bnon-?returnable|\bnot (?:be )?return|\b(?:can't|cannot|can not) be return|\bonly be exchanged|\bfinal sale\b/i;

/**
 * What the store says about the category the person typed, when it sets another
 * window or rules a return out. "Most items" would be the wrong answer then.
 */
export function rulesForCategory(category: string | undefined, texts: string[]): string[] {
  // The last word carries the meaning: "mobile phones" is about phones.
  const nouns = (category ?? "").toLowerCase().split(/[,&/]|\band\b/).map((part) => part.match(/[\p{L}\p{N}]+/gu)?.at(-1) ?? "").filter((w) => w.length > 2);
  if (!nouns.length) return [];
  const forms = nouns.map((w) => (/(?:ies|[^aeiou]y)$/.test(w) ? `${w.replace(/(?:ies|y)$/, "")}(?:y|ies)` : `${w.replace(/(?<=ch|sh|x|ss)es$|(?<!s)s$/, "")}(?:s|es)?`));
  const named = new RegExp(`(?<![\\p{L}\\p{N}])(?:${forms.join("|")})(?![\\p{L}\\p{N}])`, "iu");
  return texts.flatMap(sentences).filter((s) => named.test(s) && SETS_A_WINDOW.test(s));
}

export function adjustmentAnswer(r: EligibilityResponse): Answer {
  if (r.price_adjustment?.adjusts === false) return "no";
  if (r.applies === false) return "unknown";
  if (r.eligible === false || r.expired === true) return "no";
  if (r.eligible !== true) return "unknown";
  if (r.remedies) return r.remedies.includes("price_adjustment") ? "yes" : "no";
  return r.price_adjustment?.adjusts === true || r.remedy === "adjust" ? "yes" : "unknown";
}

function describe(r: EligibilityResponse, w: Window, canAdjust: Answer, adjustDeadline: string | null, exceptions: boolean, orLater: boolean) {
  const until = w.deadline ? ` until ${orLater ? "at least " : ""}${formatDate(w.deadline)}` : "";
  if (r.applies === false) {
    return { outcome: "UNKNOWN", tone: "neutral", headline: "This policy doesn't cover the purchase as described", explanation: r.note ?? "Pricemend says the policy it holds does not apply. Check how it was bought, or ask the store." } as const;
  }
  if (w.answer === "yes") {
    const adjust = canAdjust === "yes" ? " A price adjustment is also open if the price has dropped." : "";
    return { outcome: "RETURN_OPEN", tone: "good", headline: `${exceptions ? "Most items can" : "Can"} be returned${until}`, explanation: `The return window is open.${exceptions ? " Some products have a shorter window or can't go back, so check the exceptions below." : " Conditions are below."}${adjust}` } as const;
  }
  if (canAdjust === "yes") {
    return {
      outcome: "ADJUSTMENT_ONLY",
      tone: "caution",
      headline: `Price adjustment only${adjustDeadline ? ` until ${formatDate(adjustDeadline)}` : ""}`,
      explanation: w.answer === "no" ? "A return isn't open. The store may refund the difference if its price has dropped." : "A price adjustment is open. Whether the item can still be returned isn't known, so ask the store.",
    } as const;
  }
  if (w.answer === "no" && w.deadline) {
    return { outcome: "WINDOW_CLOSED", tone: "critical", headline: `Return window closed ${formatDate(w.deadline)}`, explanation: "The last day to return this purchase has passed." } as const;
  }
  if (w.answer === "no") {
    return { outcome: r.expired ? "WINDOW_CLOSED" : "NOT_ELIGIBLE", tone: "critical", headline: r.expired ? "The return window has closed" : "Not eligible for return", explanation: r.note ?? "Pricemend reports no open remedy for this purchase." } as const;
  }
  return { outcome: "UNKNOWN", tone: "neutral", headline: "Whether it can be returned isn't known", explanation: r.note ?? w.basis ?? "Pricemend did not return a decision for this purchase. Check with the store." } as const;
}

/** The latest date the category's rule could mean, from the longest number of days it names. */
function categoryEnd(rules: string[], purchased: string | null | undefined, asOf: string): string {
  const days = Math.max(0, ...rules.flatMap((s) => [...s.matchAll(/\b(\d{1,3})[ -]days?\b/gi)].map((m) => Number(m[1]))));
  if (!days || !purchased) return "";
  const end = addDays(purchased, days);
  return end < asOf
    ? `It has probably closed: the longest period in the rule, ${plural(days, "day")}, ended ${formatDate(end)}. `
    : `The longest period in the rule, ${plural(days, "day")}, ends ${formatDate(end)}. `;
}

export function interpretEligibility(r: EligibilityResponse, input: InvestigationInput, context: EligibilityContext = {}): EligibilityFinding {
  const policy = context.policy ?? null;
  const asOf = context.asOf ?? new Date().toISOString().slice(0, 10);
  const base = returnWindow(r, policy, input.member, asOf);
  const canAdjust = adjustmentAnswer(r);
  const pa = r.price_adjustment;
  const adjustDeadline = pa?.adjusts === false ? null : pa?.adjusts || r.remedy === "adjust" ? (r.deadline ?? null) : null;
  const confidence = r.source?.confidence ?? null;
  const holiday = r.holiday_extension;
  const exceptions = [...(policy?.exclusions ?? []), ...(policy?.notes ? [policy.notes] : [])];

  const orLater = isMemberHoliday(base, policy, input.member);
  const terms = orLater ? memberTerms(exceptions) : null;
  const categoryRule = r.item_category || base.answer !== "yes" ? [] : rulesForCategory(input.category, exceptions);
  const window: Window = categoryRule.length
    ? { ...base, answer: "unknown", deadline: null, daysLeft: null, basis: null }
    : orLater
      ? { ...base, answer: base.answer === "no" ? "unknown" : base.answer, basis: `This is the store's general holiday date. Paid members may have longer, so check the store's own terms.${terms ? ` Pricemend's note on them: “${terms}”` : ""}` }
      : base;

  const sources: Evidence[] = (r.source?.sources ?? []).map((url, i) =>
    evidence({ claim: "Return window, fees and conditions", quote: i === 0 ? (policy?.quote ?? null) : null, url, confidence, readOn: r.source?.reviewed ?? null }),
  );
  if (r.season?.quote || r.season?.source) sources.push(evidence({ claim: "Seasonal extension", quote: r.season.quote ?? null, url: r.season.source }));
  if (policy?.price_adjustment_quote) {
    sources.push(evidence({ claim: "Price adjustment", quote: policy.price_adjustment_quote, url: policy.price_adjustment_url, readOn: policy.price_adjustment_read_on ?? null }));
  }
  if (holiday?.source_url) sources.push(evidence({ claim: "Holiday dates and fees", url: holiday.source_url, readOn: holiday.read_on ?? null }));

  const hasCategories = Boolean(policy?.categories_available?.length);
  const assumptions = [
    hasCategories && !r.item_category && "This store has a window per category. Add the category for a firmer answer.",
    input.category && !r.item_category && !categoryRule.length && `The category “${input.category}” was not used: Pricemend holds no separate window for it at this store. Check the exceptions.`,
    !input.condition && "No condition was given. Opened or used items may be refused or charged a fee.",
    !input.member && policy?.member_window_days != null && `Paid members get ${plural(policy.member_window_days, "day")}${policy.member_tier ? ` (${policy.member_tier.replace(/\s*\(\d+ days\)$/i, "")})` : ""}. This answer assumes you aren't one.`,
    input.member && policy && policy.member_window_days == null && "Pricemend holds no member window for this store, so the standard one was used.",
  ].filter((v): v is string => typeof v === "string");

  return {
    ...(categoryRule.length
      ? {
          outcome: "UNKNOWN" as const,
          tone: "caution" as const,
          headline: `This store has its own rule for ${input.category!.toLowerCase()}`,
          explanation: `${categoryEnd(categoryRule, r.purchased, asOf)}${base.deadline ? `Most items can be returned until ${formatDate(base.deadline)}, but` : "Most items can be returned, but"} that date may not apply here. Read the rule below before you act.`,
        }
      : describe(r, window, canAdjust, adjustDeadline, exceptions.length > 0, orLater)),
    confidence,
    evidence: sources,
    retailer: r.name ?? r.store,
    currency: r.currency ?? null,
    canReturn: window.answer,
    canAdjust,
    deadline: window.deadline,
    daysLeft: window.daysLeft,
    windowDays: window.days,
    windowKind: window.kind,
    basis: window.basis,
    orLater,
    categoryRule,
    adjustDeadline,
    exceptions,
    // The advice belongs to the recommended remedy, so it lapses with it.
    recommended: (r.remedy === "adjust" ? canAdjust : window.answer) === "yes" ? (r.action ?? null) : null,
    fees: [
      fact("Restocking fee", r.fees?.restocking_fee),
      fact("Return shipping fee", r.fees?.return_shipping_fee),
      fact("Fee details", r.fees?.fee_notes),
    ],
    rules: [
      fact("Receipt", r.receipt_rule),
      fact("Opened items", r.opened_condition),
      fact("Online and in store", r.online_vs_instore),
      ...(holiday?.status ? [fact("Holiday purchases", holiday.purchase_from && holiday.purchase_to ? `Bought ${formatDate(holiday.purchase_from)} to ${formatDate(holiday.purchase_to)}: ${holiday.status} to ${formatDate(holiday.extended_deadline) ?? "a date not stated"}` : holiday.status)] : []),
    ],
    adjustment: [
      fact("Adjusts after a price drop", pa?.adjusts === true ? "Yes" : pa?.adjusts === false ? "No" : null),
      fact("Adjustment window", pa?.window_days != null ? plural(pa.window_days, "day") : null),
      fact("Matching rules", pa?.matching_rules),
    ],
    exclusions: (pa?.exclusions ?? []).map((e) => ({ name: e.name ?? null, quote: e.quote ?? null })),
    assumptions,
    note: r.note ?? null,
  };
}
