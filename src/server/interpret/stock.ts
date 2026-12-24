import type { StockOutcome } from "@/lib/stock";
import type { RecallMatch } from "@/lib/views";
import { recallCheckSchema, type RecallCheckResponse } from "../pricemend/schemas";
import { interpretRecall } from "./recall";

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

export function stockFinding(raw: unknown): { outcome: StockOutcome; match: RecallMatch | null } {
  const parsed = recallCheckSchema.safeParse(raw);
  if (!parsed.success) return { outcome: "FAILED", match: null };
  const f = interpretRecall(parsed.data);
  return { outcome: f.outcome, match: f.matches[0] ?? null };
}
