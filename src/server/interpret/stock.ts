import type { StockOutcome } from "@/lib/stock";
import { namesOthersOnly, officiallyListed } from "@/lib/recall";
import type { RecallMatch } from "@/lib/views";
import { recallCheckSchema, type RecallCheckResponse } from "../pricemend/schemas";
import { interpretRecall, listsModel } from "./recall";

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);

/** One product's answer, whether bare or wrapped as { index, result: {…} }. */
function readOne(entry: unknown): RecallCheckResponse | null {
  if (!isDict(entry)) return null;
  for (const candidate of [entry, ...Object.values(entry).filter(isDict)]) {
    const parsed = recallCheckSchema.safeParse(candidate);
    if (parsed.success) return parsed.data;
  }
  return null;
}

const indexOf = (entry: unknown) => (isDict(entry) ? [entry.index, entry.position, entry.i].find((v): v is number => Number.isInteger(v)) : undefined);

/**
 * Lines up a batch answer with the products sent. Pricemend does not document
 * the answer, so the list is found by its contents. If it does not hold exactly
 * one entry per product the whole batch is refused: a result shown against the
 * wrong product is worse than none.
 */
export function readBatch(response: unknown, sent: number): (RecallCheckResponse | null)[] | null {
  const lists = Array.isArray(response) ? [response] : isDict(response) ? Object.values(response).filter(Array.isArray) : [];
  const list = lists.find((l) => l.length === sent && l.some((e) => readOne(e)));
  if (!list) return null;
  const indexes = list.map(indexOf);
  if (indexes.every((i) => i !== undefined)) {
    const base = Math.min(...(indexes as number[]));
    const ordered: (RecallCheckResponse | null)[] = Array(sent).fill(null);
    if (new Set(indexes).size !== sent || base > 1) return null;
    list.forEach((e, i) => (ordered[indexes[i]! - base] = readOne(e)));
    return ordered;
  }
  return list.map(readOne);
}

export function stockFinding(raw: unknown, model?: string | null): { outcome: StockOutcome; match: RecallMatch | null; others: RecallMatch[]; modelListed: boolean; official: "LISTED" | "EXCLUDED" | "OTHER_MODELS" | null } {
  const parsed = recallCheckSchema.safeParse(raw);
  if (!parsed.success) return { outcome: "FAILED", match: null, others: [], modelListed: false, official: null };
  const f = interpretRecall(parsed.data, model);
  return { outcome: f.outcome, match: f.matches[0] ?? null, others: f.matches.slice(1), modelListed: f.outcome === "POSSIBLE" && f.matches.some(listsModel), official: f.matches.some(officiallyListed) ? "LISTED" : f.outcome === "POSSIBLE" && f.matches.some((m) => m.official?.status === "EXCLUDED") ? "EXCLUDED" : f.outcome === "POSSIBLE" && namesOthersOnly(f.matches) ? "OTHER_MODELS" : null };
}

/**
 * True when no notice names the product's brand. That makes the match weaker, but
 * it is never dropped: some recalls are published under the maker's name only.
 */
export function namesOtherBrand(brand: string | null, matches: RecallMatch[]): boolean {
  const plain = (v: string) => ` ${v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  if (!brand || plain(brand).trim() === "" || !matches.length) return false;
  return !matches.some((m) => m.reasons.some((r) => /\bbrand matches\b/i.test(r)) || [m.title, m.product, ...m.firms].some((v) => v && plain(v).includes(plain(brand))));
}
