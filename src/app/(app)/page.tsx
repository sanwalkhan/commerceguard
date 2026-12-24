import Link from "next/link";
import { EmptyState, PageHeader, Panel, Status } from "@/components/primitives";
import { InvestigationList } from "@/components/investigation-list";
import { Button } from "@/components/ui/button";
import { formatDate, formatDuration, plural } from "@/lib/format";
import { overview } from "@/server/services/investigations";
import { usageSummary } from "@/server/services/usage";
import { requireUser } from "@/server/user";

const KIND = {
  RECALL_CONFIRMED: { tone: "critical", text: "Matches a recall" },
  RECALL_POSSIBLE: { tone: "caution", text: "Possible recall to check" },
} as const;

export default async function OverviewPage() {
  const user = await requireUser();
  const [{ total, lists, recent, attention }, usage] = await Promise.all([overview(user.id), usageSummary(user.id)]);

  return (
    <>
      <PageHeader title="Overview" actions={total > 0 && <Button asChild className="lg:hidden"><Link href="/investigations/new">New investigation</Link></Button>} />
      {total + lists === 0 ? (
        <Panel>
          <EmptyState title="Start with your products" action={<div className="flex flex-wrap gap-2"><Button asChild><Link href="/stock">Check a product list</Link></Button><Button asChild variant="secondary"><Link href="/investigations/new">Check one product</Link></Button><Button asChild variant="ghost"><Link href="/settings">Check connections</Link></Button></div>}>
            Upload your stock list to see what may be recalled, or enter one item for its recalls, return date and import duty. Every answer shows the source behind it.
          </EmptyState>
        </Panel>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="space-y-6">
            <Panel aria-labelledby="attention">
              <h2 id="attention" className="border-b px-5 py-3.5 font-semibold">Needs attention</h2>
              {attention.length === 0 ? (
                <p className="px-5 py-5 text-ink-2">Nothing right now. Recall matches and return deadlines in the next 14 days appear here.</p>
              ) : (
                <ul className="divide-y">
                  {attention.map((a) => (
                    <li key={`${a.id}-${a.kind}`} className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3.5 hover:bg-raised/50">
                      <Link href={a.kind === "STOCK" ? `/stock/${a.id}` : `/investigations/${a.id}`} className="min-w-0 truncate rounded-sm font-medium after:absolute after:inset-0">{a.title}</Link>
                      {a.kind === "STOCK" ? <Status tone="critical">{plural(a.count ?? 0, "product")} not to sell</Status> : a.kind === "DEADLINE" ? <Status tone="caution">Act by {formatDate(a.deadline)}</Status> : <Status tone={KIND[a.kind].tone}>{KIND[a.kind].text}</Status>}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel aria-labelledby="recent">
              <div className="flex items-baseline justify-between border-b px-5 py-3.5">
                <h2 id="recent" className="font-semibold">Recent investigations</h2>
                {total > 0 && <Link href="/investigations" className="rounded-sm text-sm text-link hover:underline">See all {total.toLocaleString("en-US")}</Link>}
              </div>
              {recent.length ? <InvestigationList items={recent} /> : <p className="px-5 py-5 text-ink-2">Single product checks appear here.</p>}
            </Panel>
          </div>
          <Panel aria-labelledby="calls" className="p-5">
            <h2 id="calls" className="font-semibold">API calls</h2>
            <p className="text-sm text-ink-3">Last {usage.days} days, from this app&apos;s log</p>
            <dl className="mt-3 divide-y">
              {[
                ["Requests", usage.total.toLocaleString("en-US")],
                ["Pricemend calls used", usage.pricemendCalls.toLocaleString("en-US")],
                ["Succeeded", usage.successRate === null ? "–" : `${(usage.successRate * 100).toFixed(usage.failed ? 1 : 0)}%`],
                ["Failed", usage.failed.toLocaleString("en-US")],
                ["Median time", formatDuration(usage.medianMs)],
              ].map(([k, v]) => <div key={k} className="flex justify-between py-2"><dt className="text-ink-2">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>)}
            </dl>
            <Link href="/usage" className="mt-2 inline-block rounded-sm text-sm text-link hover:underline">View usage</Link>
          </Panel>
        </div>
      )}
      <p className="sr-only">{plural(attention.length, "item")} need attention</p>
    </>
  );
}
