import Link from "next/link";
import { formatDate, formatMoney, plural } from "@/lib/format";
import { groupOf, stockValue } from "@/lib/stock";
import { latestStockList } from "@/server/services/stock";
import { NewRecalls } from "./new-recalls";
import { Badge, Panel } from "./primitives";
import { Button } from "./ui/button";

/** The most useful answer the app has: what not to sell, from the latest list. */
export async function StockFirst({ userId }: { userId: string }) {
  const list = await latestStockList(userId);
  if (!list) return null;
  const inGroup = (g: string) => list.items.filter((i) => groupOf(i) === g);
  const bad = inGroup("Don't sell");
  const maybe = inGroup("Check first");
  const { value } = stockValue(bad);
  const headline = list.cleared ? "Your results need refreshing" : bad.length ? `${plural(bad.length, "product")} you shouldn't sell` : maybe.length ? `${plural(maybe.length, "product")} to check before you sell` : "Nothing in your latest list matches a recall";
  const rows = (bad.length ? bad : maybe).slice(0, 3);
  return (
    <Panel aria-labelledby="stock-first" className="mb-6 overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 px-5 py-5 sm:px-6">
        <div className="min-w-0">
          <h2 id="stock-first" className="text-2xl leading-tight font-semibold tracking-[-0.015em]">{headline}</h2>
          <p className="mt-1.5 break-words text-ink-2">
            {list.cleared ? "Pricemend's terms allow its data to be kept for 30 days. Check the list again for current answers." : (
              <>From {list.name}, checked {formatDate(list.checkedAt)}.{value > 0 && ` They cost you ${formatMoney(value, list.currency)}.`}{bad.length > 0 && maybe.length > 0 && ` ${plural(maybe.length, "more", "more")} to check first.`}</>
            )}
          </p>
        </div>
        <Button asChild variant={bad.length ? "primary" : "secondary"}><Link href={`/stock/${list.id}`}>{list.cleared ? "Open the list" : `See all ${plural(list.items.length, "product")}`}</Link></Button>
      </div>
      {!list.cleared && rows.length > 0 && (
        <ul className="divide-y border-t">
          {rows.map((i) => (
            <li key={i.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1.5 px-5 py-3 sm:px-6">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-medium break-words">{i.title}</p>
                {i.match && <p className="line-clamp-2 text-sm text-ink-3">{i.match.hazards.join(" ") || i.match.title}</p>}
              </div>
              <Badge tone={bad.length ? "critical" : "caution"}>{bad.length ? "Don't sell" : "Check first"}</Badge>
            </li>
          ))}
        </ul>
      )}
      <div className="border-t px-5 py-4 sm:px-6"><NewRecalls userId={userId} /></div>
    </Panel>
  );
}
