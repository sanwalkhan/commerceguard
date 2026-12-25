import type { Metadata } from "next";
import Link from "next/link";
import { StockUpload } from "@/components/stock-upload";
import { PageHeader, Panel, Status } from "@/components/primitives";
import { formatDate, plural } from "@/lib/format";
import { groupOf } from "@/lib/stock";
import { listStockLists } from "@/server/services/stock";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Stock check" };
export const maxDuration = 60;

export default async function StockPage() {
  const user = await requireUser();
  const lists = await listStockLists(user.id);
  return (
    <>
      <PageHeader title="Stock check">Check a whole product list against CPSC, FDA and NHTSA recalls before you list or ship it.</PageHeader>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <StockUpload />
        {lists.length > 0 && (
          <Panel aria-labelledby="lists">
            <h2 id="lists" className="border-b px-5 py-3.5 font-semibold">Your lists</h2>
            <ul className="divide-y">
              {lists.map((l) => {
                const count = (g: string) => l.items.filter((i) => groupOf(i) === g).length;
                const [bad, maybe] = [count("Don't sell"), count("Check first")];
                return (
                  <li key={l.id} className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3.5 hover:bg-raised">
                    <div className="min-w-0">
                      <Link href={`/stock/${l.id}`} className="block truncate rounded-sm font-medium after:absolute after:inset-0">{l.name}</Link>
                      <p className="text-sm text-ink-3">{plural(l.items.length, "product")}{l.checkedAt && `, checked ${formatDate(l.checkedAt)}`}</p>
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-1">
                      {l.cleared ? <Status tone="neutral">Results cleared</Status> : l.status === "RUNNING" ? <Status tone="neutral">Checking</Status> : l.status === "FAILED" ? <Status tone="critical">Check failed</Status> : (
                        <>
                          {bad > 0 && <Status tone="critical">{bad} don&apos;t sell</Status>}
                          {maybe > 0 && <Status tone="caution">{maybe} check first</Status>}
                          {bad + maybe === 0 && <Status tone="neutral">Nothing to hold back</Status>}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
        {lists.length === 0 && (
          <Panel className="p-5">
            <h2 className="font-semibold">How it works</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-ink-2 marker:text-ink-3">
              <li>Choose a CSV file, or paste rows from Excel or Google Sheets.</li>
              <li>Check the preview, then run it. Each different product uses one Pricemend call.</li>
              <li>See what not to sell, what to check first, and how much money is in it.</li>
            </ol>
            <p className="mt-4 text-sm text-ink-3">No list to hand? <Link href="/guide#try" className="text-link underline underline-offset-2">The user guide has one to copy</Link>.</p>
          </Panel>
        )}
      </div>
    </>
  );
}
