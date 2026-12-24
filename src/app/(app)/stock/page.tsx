import type { Metadata } from "next";
import Link from "next/link";
import { StockUpload } from "@/components/stock-upload";
import { PageHeader, Panel, Status } from "@/components/primitives";
import { formatDate, plural } from "@/lib/format";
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
      <div className="max-w-4xl space-y-6">
        <StockUpload />
        {lists.length > 0 && (
          <Panel aria-labelledby="lists">
            <h2 id="lists" className="border-b px-5 py-3.5 font-semibold">Your lists</h2>
            <ul className="divide-y">
              {lists.map((l) => {
                const count = (o: string) => l.items.filter((i) => i.outcome === o).length;
                const [bad, maybe] = [count("CONFIRMED"), count("POSSIBLE")];
                return (
                  <li key={l.id} className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3.5 hover:bg-raised/50">
                    <div className="min-w-0">
                      <Link href={`/stock/${l.id}`} className="block truncate rounded-sm font-medium after:absolute after:inset-0">{l.name}</Link>
                      <p className="text-sm text-ink-3">{plural(l.items.length, "product")}{l.checkedAt && `, checked ${formatDate(l.checkedAt)}`}</p>
                    </div>
                    <div className="flex flex-wrap gap-x-5 gap-y-1">
                      {l.cleared ? <Status tone="neutral">Results cleared</Status> : l.status === "RUNNING" ? <Status tone="neutral">Checking</Status> : l.status === "FAILED" ? <Status tone="critical">Check failed</Status> : (
                        <>
                          {bad > 0 && <Status tone="critical">{bad} don&apos;t sell</Status>}
                          {maybe > 0 && <Status tone="caution">{maybe} check first</Status>}
                          {bad + maybe === 0 && <Status tone="neutral">No recall found</Status>}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}
