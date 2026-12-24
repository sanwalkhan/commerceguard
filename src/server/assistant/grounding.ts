// Deterministic checks on the assistant's wording. The model explains; it is
// never the source of a date, an amount, a percentage or a number of days.
import { safeUrl } from "@/lib/format";
import type { AssistantSource } from "@/lib/assistant";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const monthNumber = (name: string) => String(MONTHS.findIndex((m) => m.startsWith(name.toLowerCase().slice(0, 3))) + 1).padStart(2, "0");
const pad = (day: string) => day.padStart(2, "0");

/** Dates as YYYY-MM-DD, or --MM-DD when no year was written. */
export function extractDates(text: string): string[] {
  const dates: string[] = [];
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})/g)) dates.push(`${m[1]}-${m[2]}-${m[3]}`);
  for (const m of text.matchAll(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, "gi"))) {
    dates.push(`${m[3] ?? "-"}-${monthNumber(m[1]!)}-${pad(m[2]!)}`);
  }
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+(\\d{4}))?`, "gi"))) {
    dates.push(`${m[3] ?? "-"}-${monthNumber(m[2]!)}-${pad(m[1]!)}`);
  }
  return dates;
}

const toNumber = (text: string) => Number(text.replace(/,/g, ""));
const NUMBER = "\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?";

const ONES = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
/** "one" to "ninety-nine", longest first so "twenty-one" is not read as "one". */
const WORD_NUMBERS: Record<string, number> = Object.fromEntries(
  [
    ...TENS.flatMap((t, i) => ONES.slice(0, 9).map((o, j) => [`${t}-${o}`, (i + 2) * 10 + j + 1] as const)),
    ...TENS.map((t, i) => [t, (i + 2) * 10] as const),
    ...ONES.map((o, i) => [o, i + 1] as const),
  ],
);

type Kind = "money" | "percent" | "days" | "weeks" | "months" | "years" | "code";
export type Figure = { text: string; kind: Kind; value: number };

const DURATION = "(?:\\s|-)(?:calendar |business |more )?(day|week|month|year)s?\\b";

/** Amounts, percentages, lengths of time and tariff codes: the figures a reader would act on. */
export function extractFigures(text: string): Figure[] {
  const found: Figure[] = [];
  const add = (pattern: string, make: (m: RegExpMatchArray) => { kind: Kind; value: number }) => {
    for (const m of text.matchAll(new RegExp(pattern, "gi"))) found.push({ text: m[0].trim(), ...make(m) });
  };
  add(`(?:US\\$|[$£€])\\s?(${NUMBER})`, (m) => ({ kind: "money", value: toNumber(m[1]!) }));
  add(`(${NUMBER})\\s?(?:USD|GBP|EUR|dollars|pounds|euros)\\b`, (m) => ({ kind: "money", value: toNumber(m[1]!) }));
  add(`(${NUMBER})\\s?(?:%|percent\\b|per cent\\b)`, (m) => ({ kind: "percent", value: toNumber(m[1]!) }));
  add(`(${NUMBER})${DURATION}`, (m) => ({ kind: `${m[2]!.toLowerCase()}s` as Kind, value: toNumber(m[1]!) }));
  add(`(?<![\\w-])(${Object.keys(WORD_NUMBERS).join("|")})${DURATION}`, (m) => ({ kind: `${m[2]!.toLowerCase()}s` as Kind, value: WORD_NUMBERS[m[1]!.toLowerCase()]! }));
  add(`\\b(\\d{4}\\.\\d{2}(?:\\.\\d{2}){0,2}|\\d{10})\\b`, (m) => ({ kind: "code", value: Number(m[1]!.replace(/\\D/g, "").padEnd(10, "0")) }));
  return found;
}

const keyOf = (f: { kind: Kind; value: number }) => `${f.kind}:${f.value}`;

/** What a bare number means, judged by the name Pricemend gave it. */
function kindOfField(key: string): Kind | null {
  if (/days/.test(key)) return "days";
  if (/pct|percent/.test(key)) return "percent";
  if (/duty|fee|amount|value|total|saves|price|cost|tax/.test(key)) return "money";
  return null;
}

function supported(evidence: unknown[]): { figures: Set<string>; dates: Set<string> } {
  const figures = new Set<string>();
  const dates = new Set<string>();
  const walk = (value: unknown, key: string) => {
    if (typeof value === "number") {
      const kind = kindOfField(key);
      if (kind) figures.add(keyOf({ kind, value }));
    } else if (typeof value === "string") {
      // Links are full of digits that mean nothing.
      const text = value.replace(/https?:\/\/\S+/g, " ");
      for (const d of extractDates(text)) dates.add(d);
      for (const f of extractFigures(text)) figures.add(keyOf(f));
    } else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
    else if (value && typeof value === "object") Object.entries(value).forEach(([k, v]) => walk(v, k));
  };
  evidence.forEach((e) => walk(e, ""));
  return { figures, dates };
}

/**
 * Figures in `answer` that the lookups do not contain as the same kind of thing.
 * A 20 inside a date does not support "20 days". From the question, only dates,
 * amounts and codes count: a wrong "45 days" typed by the user is not evidence.
 */
export function unsupportedFigures(answer: string, lookups: unknown[], question = ""): string[] {
  const { figures, dates } = supported(lookups);
  for (const d of extractDates(question)) dates.add(d);
  for (const f of extractFigures(question)) if (f.kind === "money" || f.kind === "code") figures.add(keyOf(f));
  const monthDays = new Set([...dates].map((d) => d.slice(-5)));

  const badDates = extractDates(answer).filter((d) => (d.startsWith("--") ? !monthDays.has(d.slice(-5)) : !dates.has(d) && !dates.has(`--${d.slice(-5)}`)));
  const badFigures = extractFigures(answer).filter((f) => !figures.has(keyOf(f))).map((f) => f.text);
  return [...new Set([...badDates, ...badFigures])];
}

const NEGATED = /\b(?:not|cannot|never|no guarantee|whether|does(?:n't| not)|isn't|can't)\b/i;

/** Wording that contradicts the lookups even though it holds no figure. */
export function contradictions(answer: string, recall: "confirmed" | "possible" | "none_found" | "not_applicable", lookups: unknown[]): string[] {
  const problems: string[] = [];
  const sentences = answer.split(/(?<=[.!?])\s+/);
  if (sentences.some((s) => /\bsafe\b/i.test(s) && !NEGATED.test(s))) problems.push("Do not call a product safe. No match is not proof of safety.");
  const deniesRecall = /\b(?:no|not|isn't|hasn't|without)\s+(?:(?:any|a|an|been|under|matching|active|known|subject to)\s+)*recall|nothing to worry/i.test(answer);
  if (recall === "confirmed" && deniesRecall) problems.push("The lookup found a confirmed recall match. Say so.");
  if (recall === "possible" && (deniesRecall || !/\b(?:possible|possibly|may|might|could|not confirmed)\b/i.test(answer))) problems.push("The lookup found only a possible recall match. Say that it is possible and not confirmed.");

  const text = JSON.stringify(lookups);
  const restocking = [...text.matchAll(/"restocking_fee":("(?:[^"\\]|\\.)*"|null)/g)].map((m) => m[1]!);
  if (/\bno restocking fee|without a restocking fee/i.test(answer) && !restocking.some((v) => /\b(?:no|none|free)\b/i.test(v))) problems.push("The lookup does not say there is no restocking fee. Report the fee, or say it is not stated.");
  if (/free return shipping|return shipping is free|returns? (?:is|are) free/i.test(answer) && !/\bfree\b|prepaid/i.test(text)) problems.push("The lookup does not say return shipping is free. Say it is not stated.");
  return problems;
}

type Dict = Record<string, unknown>;
const firstString = (o: Dict, keys: string[]) => keys.map((k) => o[k]).find((v): v is string => typeof v === "string" && v !== "") ?? null;

/** Every link in the tool results, with the review date, confidence and quote that sit beside it. */
export function collectSources(data: unknown): AssistantSource[] {
  const found = new Map<string, AssistantSource>();
  const walk = (value: unknown, depth: number) => {
    if (depth > 8 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) return value.forEach((v) => walk(v, depth + 1));
    const o = value as Dict;
    const add = (raw: unknown, quoteKeys: string[], dateKeys: string[]) => {
      const url = safeUrl(raw);
      if (!url || found.has(url)) return;
      found.set(url, { url, confidence: firstString(o, ["confidence"]), readOn: firstString(o, dateKeys), quote: firstString(o, quoteKeys) });
    };
    for (const url of Array.isArray(o.sources) ? o.sources : []) add(url, ["quote"], ["reviewed", "read_on"]);
    add(o.price_adjustment_url, ["price_adjustment_quote"], ["price_adjustment_read_on"]);
    for (const key of ["source_url", "source", "url"]) add(o[key], ["quote"], ["reviewed", "read_on", "recall_date", "last_checked"]);
    Object.values(o).forEach((v) => walk(v, depth + 1));
  };
  walk(data, 0);
  return [...found.values()];
}
