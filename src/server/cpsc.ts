import "server-only";
import { z } from "zod";
import { safeUrl } from "@/lib/format";
import { getEnv } from "./env";
import { canJudge, OFFICIAL_KEY, readNotice, type NoticeText, type OfficialReads } from "./interpret/official";
import { findMatches } from "./interpret/recall";
import { log } from "./logger";

/**
 * The US Consumer Product Safety Commission publishes every notice in full, with
 * no key. Only a recall number or a date is sent, never anything about the user's products.
 * If it can't be reached, results stay exactly as Pricemend gave them.
 */
const schema = z.array(z.looseObject({
  RecallNumber: z.string(),
  RecallDate: z.string().nullish(),
  URL: z.string().nullish(),
  Hazards: z.array(z.looseObject({ Name: z.string().nullish() })).nullish(),
  Title: z.string().nullish(),
  Description: z.string().nullish(),
  Products: z.array(z.looseObject({ Name: z.string().nullish(), Model: z.string().nullish() })).nullish(),
}));

const TIMEOUT_MS = 5_000;
const TOTAL_MS = 8_000;
const KEEP_MS = 24 * 3_600_000;
const RETRY_MS = 5 * 60_000;
const cache = new Map<string, { notice: NoticeText | null; until: number }>();

type Entry = z.infer<typeof schema>[number];
const textOf = (r: Entry): NoticeText => ({ title: r.Title ?? "", description: r.Description ?? "", products: (r.Products ?? []).flatMap((p) => [p.Name, p.Model].filter((v): v is string => Boolean(v))) });

export type RecentNotice = { number: string; date: string; title: string; url: string | null; hazard: string | null; text: NoticeText };

/** Every notice dated on or after a day. Null when the service can't be reached. Shared for six hours. */
export async function recentNotices(since: string): Promise<RecentNotice[] | null> {
  try {
    const url = new URL("/RestWebServices/Recall", getEnv().CPSC_BASE_URL);
    url.search = new URLSearchParams({ format: "json", RecallDateStart: since }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(TOTAL_MS), headers: { Accept: "application/json" }, next: { revalidate: 6 * 3600 } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return schema.parse(await response.json()).map((r) => ({
      number: r.RecallNumber.replace(/\D/g, ""), date: (r.RecallDate ?? "").slice(0, 10), title: r.Title ?? "Recall notice", url: safeUrl(r.URL), hazard: r.Hazards?.[0]?.Name ?? null, text: textOf(r),
    })).filter((r) => r.date >= since);
  } catch (error) {
    log.warn("cpsc.unavailable", { since, error });
    return null;
  }
}

async function load(number: string): Promise<NoticeText | null> {
  const kept = cache.get(number);
  if (kept && kept.until > Date.now()) return kept.notice;
  let notice: NoticeText | null = null;
  try {
    const url = new URL("/RestWebServices/Recall", getEnv().CPSC_BASE_URL);
    url.search = new URLSearchParams({ format: "json", RecallNumber: number }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: "application/json" }, cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const record = schema.parse(await response.json()).find((r) => r.RecallNumber.replace(/\D/g, "") === number);
    if (record) notice = textOf(record);
  } catch (error) {
    log.warn("cpsc.unavailable", { number, error });
  }
  if (cache.size > 500) cache.clear();
  cache.set(number, { notice, until: Date.now() + (notice ? KEEP_MS : RETRY_MS) });
  return notice;
}

type Dict = Record<string, unknown>;
type Lookup = { raw: unknown; model?: string | null; brand?: string | null };

/** CPSC notices in one answer, as "25-395" to "25395". */
function numbersIn({ raw, model }: Lookup): [shown: string, plain: string][] {
  if (typeof raw !== "object" || raw === null || OFFICIAL_KEY in raw || !canJudge(model)) return [];
  return findMatches(raw as Dict, model)
    .filter((m) => m.number && /^\d{2}-?\d{3}$/.test(m.number) && (m.id?.startsWith("cpsc") || /consumer product safety/i.test(m.agency ?? "")))
    .slice(0, 5)
    .map((m) => [m.number!, m.number!.replace(/\D/g, "")]);
}

/** Adds what the official notices say about each product's own model number. */
export async function checkOfficial(lookups: Lookup[]): Promise<unknown[]> {
  const wanted = [...new Set(lookups.flatMap((l) => numbersIn(l).map(([, n]) => n)))];
  const notices = new Map<string, NoticeText>();
  const queue = [...wanted];
  const worker = async () => {
    for (let n = queue.shift(); n; n = queue.shift()) {
      const notice = await load(n);
      if (notice) notices.set(n, notice);
    }
  };
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([Promise.all(Array.from({ length: 6 }, worker)), new Promise((resolve) => { timer = setTimeout(resolve, TOTAL_MS); })]);
  clearTimeout(timer);
  return lookups.map((l) => {
    const read = numbersIn(l).flatMap(([shown, n]) => {
      const notice = notices.get(n);
      return notice ? [[shown, readNotice(notice, l.model!, l.brand)] as const] : [];
    });
    return read.length ? { ...(l.raw as Dict), [OFFICIAL_KEY]: { model: l.model!, notices: Object.fromEntries(read) } satisfies OfficialReads } : l.raw;
  });
}
