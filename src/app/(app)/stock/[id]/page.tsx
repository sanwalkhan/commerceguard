import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { Facts } from "@/components/findings";
import { NewRecalls } from "@/components/new-recalls";
import { Notice, PageHeader, Panel, Status, ToneIcon } from "@/components/primitives";
import { RecheckButton } from "@/components/recheck-button";
import { formatDate, formatDateTime, formatMoney, plural } from "@/lib/format";
import { groupOf, STOCK_GROUPS, STOCK_LABELS, STOCK_OUTCOMES, stockValue, type StockGroup, type StockItemView } from "@/lib/stock";
import { getStockList } from "@/server/services/stock";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Stock list" };
export const maxDuration = 60;

const toneOf = (g: StockGroup, items: StockItemView[]) => (g === "Likely a different model" ? "neutral" : STOCK_LABELS[items[0]!.outcome!].tone);
const HELP: Record<StockGroup, string> = {
  "Likely a different model": "A recall covers similar products, but its official notice names other models or leaves yours out. Less urgent, not proof they're safe. Make sure you entered the full model number.",
  "Don't sell": "These match a recall by barcode, or by brand and model, in Pricemend's data or the official notice. Set them aside and follow the notice.",
  "Check first": "Only some details match. Compare the label with the notice before you list these.",
  "Not checked": "These have no answer yet, so treat them as unchecked.",
  "No recall found": "Nothing matched in Pricemend's data. That isn't proof a product is safe: a recall can be new, or listed under another name.",
};

function Item({ item, currency }: { item: StockItemView; currency: string }) {
  const label = item.outcome ? STOCK_LABELS[item.outcome] : null;
  const margin = item.unitPrice !== null && item.unitCost !== null ? item.unitPrice - item.unitCost : null;
  const value = item.quantity !== null && item.unitCost !== null ? item.quantity * item.unitCost : null;
  const numbers = [
    item.quantity !== null ? `${item.quantity.toLocaleString("en-US")} in stock` : null,
    value !== null ? `cost ${formatMoney(value, currency)}` : null,
    margin !== null ? `${formatMoney(margin, currency)} margin each` : null,
  ].filter(Boolean);
  return (
    <li className="px-5 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div className="min-w-0">
          <p className="font-medium break-words">{item.title}</p>
          {item.detail && <p className="text-sm text-ink-3">{item.detail}</p>}
        </div>
        {numbers.length > 0 && <p className="text-sm text-ink-2 tabular-nums">{numbers.join(", ")}</p>}
      </div>
      {item.worse && <p className="mt-1.5"><Status tone="caution">More serious than the last check</Status></p>}
      {label && (item.outcome === "UNCLEAR" || item.outcome === "FAILED" || item.outcome === "INSUFFICIENT") && <p className="mt-1 text-sm text-ink-3">{label.text}</p>}
      {item.official === "LISTED" && <p className="mt-1.5"><Status tone="critical">The official notice lists this brand and model</Status></p>}
      {item.official === "EXCLUDED" && <><p className="mt-1.5"><Status tone="neutral">The official notice says this model isn&apos;t included</Status></p><p className="mt-0.5 text-sm text-ink-3">Check the full model number on the label before you list it.</p></>}
      {item.official === "OTHER_MODELS" && <p className="mt-1.5"><Status tone="neutral">The official notice names other models</Status></p>}
      {item.modelListed && <><p className="mt-1.5"><Status tone="caution">Model number is in the notice</Status></p><p className="mt-0.5 text-sm text-ink-3">The brand wasn&apos;t confirmed. Hold it back until you&apos;ve checked.</p></>}
      {item.otherBrand && <p className="mt-1 text-sm text-ink-3">Weaker match: the notice names another brand. Some recalls are published under the maker&apos;s name, so check the model.</p>}
      {item.match && (
        <details className="mt-2 text-sm">
          <summary className="w-fit rounded-sm text-ink-2 hover:text-ink">{item.match.title ?? "Recall notice"}{item.others.length > 0 && ` (and ${plural(item.others.length, "more notice")})`}</summary>
          <Facts
            className="mt-2"
            items={[
              { label: "Agency", value: item.match.agency },
              { label: "Recall date", value: formatDate(item.match.recallDate) },
              { label: "Hazard", value: item.match.hazards.join(" ") || null },
              { label: "Remedy", value: item.match.remedies.join(" ") || null },
              { label: "Why Pricemend matched it", value: item.match.reasons.join(" ") || null },
              ...(item.match.official?.quote ? [{ label: "In the official notice", value: `“${item.match.official.quote}”` }] : []),
            ]}
          />
          {item.match.url && <a href={item.match.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block rounded-sm text-link underline underline-offset-2">Open the official notice<span className="sr-only"> (opens in a new tab)</span></a>}
          {item.others.length > 0 && (
            <div className="mt-3">
              <p className="text-ink-3">Also check</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-ink-3">
                {item.others.map((o, n) => {
                  const text = `${o.title ?? "Recall notice"}${o.recallDate ? `, ${formatDate(o.recallDate)}` : ""}`;
                  return <li key={n}>{o.url ? <a href={o.url} target="_blank" rel="noopener noreferrer" className="rounded-sm text-link underline underline-offset-2">{text}<span className="sr-only"> (opens in a new tab)</span></a> : text}</li>;
                })}
              </ul>
            </div>
          )}
        </details>
      )}
    </li>
  );
}

export default async function StockListPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const list = await getStockList(user.id, (await params).id);
  if (!list) notFound();
  const groups = STOCK_GROUPS.map((name) => ({ name, items: STOCK_OUTCOMES.flatMap((o) => list.items.filter((i) => i.outcome === o && groupOf(i) === name)).sort((a, b) => Number(b.modelListed) - Number(a.modelListed) || Number(a.otherBrand) - Number(b.otherBrand)) })).filter((g) => g.items.length);
  const risk = stockValue(list.items.filter((i) => i.outcome === "CONFIRMED" || (i.outcome === "POSSIBLE" && groupOf(i) === "Check first")));

  return (
    <div className="max-w-4xl">
      <PageHeader title={list.name} actions={<RecheckButton id={list.id} calls={list.calls} />}>
        {plural(list.items.length, "product")}. {list.checkedAt ? `Recall data from Pricemend, ${formatDateTime(list.checkedAt)}.` : "Not checked yet."}
      </PageHeader>
      <div className="space-y-6">
        {!list.cleared && list.checkedAt && <Suspense fallback={null}><NewRecalls userId={user.id} listId={list.id} /></Suspense>}
        {list.status === "RUNNING" && <><Notice tone="neutral">This list is being checked. The page updates by itself.</Notice><AutoRefresh /></>}
        {list.error && <Notice tone="critical" title={list.checkedAt ? "The last check did not finish. Earlier results are shown." : "The check did not finish"}>{list.error}</Notice>}
        {list.cleared && <Notice tone="neutral" title="Results cleared">Pricemend&apos;s terms allow its data to be kept for 30 days. Check the list again for current answers.</Notice>}

        {!list.cleared && groups.length > 0 && (
          <Panel aria-label="Summary">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 px-5 py-4 md:flex md:flex-wrap md:gap-x-12">
              {groups.map((g) => (
                <div key={g.name}>
                  <dt className="text-sm text-ink-3">{g.name}</dt>
                  <dd className="mt-0.5 flex items-center gap-1.5 text-lg font-semibold tabular-nums"><ToneIcon tone={toneOf(g.name, g.items)} />{g.items.length}</dd>
                </div>
              ))}
              {risk.value > 0 && (
                <div>
                  <dt className="text-sm text-ink-3">Stock at risk, at cost</dt>
                  <dd className="mt-0.5 text-lg font-semibold tabular-nums">{formatMoney(risk.value, list.currency)}</dd>
                  {risk.missing > 0 && <dd className="text-sm text-ink-3">{plural(risk.missing, "product")} without a cost or quantity left out</dd>}
                </div>
              )}
            </dl>
          </Panel>
        )}

        {list.cleared || groups.length === 0 ? (
          <Panel aria-label="Products"><ul className="divide-y">{list.items.map((i) => <Item key={i.id} item={i} currency={list.currency} />)}</ul></Panel>
        ) : groups.map((g) => (
          <Panel key={g.name} aria-label={g.name} data-group={g.name}>
            <div className="border-b px-5 py-4">
              <h2 className="flex items-center gap-2 font-semibold"><ToneIcon tone={toneOf(g.name, g.items)} />{g.name}</h2>
              <p className="mt-1 max-w-[70ch] text-sm text-ink-2">{HELP[g.name]}</p>
            </div>
            <ul className="divide-y">{g.items.map((i) => <Item key={i.id} item={i} currency={list.currency} />)}</ul>
          </Panel>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-ink-3">
          <p>Margin is selling price minus cost, before duty, fees and shipping.</p>
          <ConfirmButton path={`/api/stock/${list.id}`} label="Delete list" confirmLabel="Delete" question="Delete this list for good?" detail="The products and their results are removed. This can't be undone." done="List deleted" then="/stock" />
        </div>
      </div>
    </div>
  );
}
