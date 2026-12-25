import "server-only";
import { recentNotices } from "../cpsc";
import { db } from "../db";
import { canJudge, readNotice } from "../interpret/official";
import { findMatches } from "../interpret/recall";

const DAY = 86_400_000;
/** Older lists are still watched, but only this far back. */
const WINDOW_DAYS = 180;
/** Also read from before the check, for notices Pricemend had not picked up by then. */
const BEFORE_DAYS = 30;

export type NewRecall = { listId: string; listName: string; product: string; title: string; date: string; url: string | null; hazard: string | null };
export type Watch = { since: string; watched: number; notices: number | null; found: NewRecall[] };

const plain = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Recent official notices that name a product but were not in its last answer.
 * Uses no Pricemend calls. Only a brand and full model together count, because a
 * warning that is usually wrong soon gets ignored.
 */
export async function watchStock(userId: string, listId?: string): Promise<Watch | null> {
  const lists = await db().stockList.findMany({
    where: { userId, checkedAt: { not: null }, ...(listId && { id: listId }) },
    select: { id: true, name: true, checkedAt: true, items: { select: { name: true, brand: true, model: true, raw: true } } },
    orderBy: { checkedAt: "desc" },
    take: 50,
  });
  if (!lists.length) return null;
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const floor = Date.now() - WINDOW_DAYS * DAY;
  const since = day(new Date(Math.max(floor, lists.at(-1)!.checkedAt!.getTime() - BEFORE_DAYS * DAY)));
  const recent = await recentNotices(since);
  const watched = new Set<string>();
  const found = new Map<string, NewRecall>();
  const notices = (recent ?? []).map((n) => ({ ...n, all: plain([n.title, n.text.description, ...n.text.products].join(" ")) }));
  for (const list of lists) {
    for (const item of list.items) {
      if (!item.brand || !canJudge(item.model)) continue;
      const key = `${plain(item.brand)}|${plain(item.model)}`;
      watched.add(key);
      // Notices already in that check's answer aren't news.
      const known = new Set(typeof item.raw === "object" && item.raw ? findMatches(item.raw as Record<string, unknown>).map((m) => m.number?.replace(/\D/g, "")) : []);
      for (const n of notices) {
        if (n.date < day(new Date(list.checkedAt!.getTime() - BEFORE_DAYS * DAY)) || found.has(`${key}|${n.number}`) || !n.all.includes(plain(item.model))) continue;
        if (known.has(n.number)) continue;
        const read = readNotice(n.text, item.model, item.brand);
        if (read.status !== "LISTED" || !read.brand) continue;
        found.set(`${key}|${n.number}`, { listId: list.id, listName: list.name, product: [item.brand, item.name ?? item.model].join(" "), title: n.title, date: n.date, url: n.url, hazard: n.hazard });
      }
    }
  }
  return { since, watched: watched.size, notices: recent?.length ?? null, found: [...found.values()].sort((a, b) => b.date.localeCompare(a.date)) };
}
