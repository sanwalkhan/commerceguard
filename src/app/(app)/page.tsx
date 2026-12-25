import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight, MessageSquareText, PackageSearch, Plus, RotateCcw, ShieldAlert, Ship } from "lucide-react";
import { ConnectionCard } from "@/components/connection-card";
import { InvestigationList } from "@/components/investigation-list";
import { StockFirst } from "@/components/stock-first";
import { Badge, EmptyState, PageHeader, Panel, PanelHeading } from "@/components/primitives";
import { Button } from "@/components/ui/button";
import { formatDate, plural } from "@/lib/format";
import { lastConnection } from "@/server/services/health";
import { overview, totals, type AttentionItem } from "@/server/services/investigations";
import { usageSummary } from "@/server/services/usage";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Dashboard" };

const KIND = {
  RECALL_CONFIRMED: { tone: "critical", text: "Matches a recall" },
  RECALL_POSSIBLE: { tone: "caution", text: "Possible recall to check" },
} as const;

const ACTIONS = [
  { href: "/stock", icon: PackageSearch, title: "Check a stock list", text: "Up to 100 products for recalls at once" },
  { href: "/returns", icon: RotateCcw, title: "Check return eligibility", text: "Can it go back, by when, and at what cost" },
  { href: "/recalls", icon: ShieldAlert, title: "Look for a recall", text: "Does this product match a safety notice" },
  { href: "/duty", icon: Ship, title: "Research import duty", text: "What you'd pay to bring goods in" },
  { href: "/assistant", icon: MessageSquareText, title: "Ask the assistant", text: "Put a question in your own words" },
];

function Attention({ items }: { items: AttentionItem[] }) {
  return (
    <ul className="divide-y">
      {items.map((a) => (
        <li key={`${a.id}-${a.kind}`} className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 px-5 py-3.5 hover:bg-raised">
          <Link href={a.kind === "STOCK" ? `/stock/${a.id}` : `/investigations/${a.id}`} className="min-w-0 rounded-sm font-medium break-words after:absolute after:inset-0">{a.title}</Link>
          {a.kind === "STOCK" ? <Badge tone="critical">{plural(a.count ?? 0, "product")} not to sell</Badge> : a.kind === "DEADLINE" ? <Badge tone="caution">Act by {formatDate(a.deadline)}</Badge> : <Badge tone={KIND[a.kind].tone}>{KIND[a.kind].text}</Badge>}
        </li>
      ))}
    </ul>
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  const [{ total, lists, recent, attention }, counts, usage, connection] = await Promise.all([overview(user.id), totals(user.id), usageSummary(user.id), lastConnection(user.id)]);
  const number = (n: number) => n.toLocaleString("en-US");
  const metrics = [
    { label: "Investigations", value: number(counts.investigations), href: "/investigations" },
    { label: "Return checks", value: number(counts.returns), href: "/investigations?check=ELIGIBILITY" },
    { label: "Products with recall matches", value: number(counts.recallMatches), // Matches inside stock lists aren't in the history, so the link would show fewer than the number.
      href: counts.listedMatches ? null : "/investigations?result=attention" },
    { label: "Tariff checks", value: number(counts.tariffs), href: "/investigations?check=DUTY" },
    { label: `API requests, ${usage.days} days`, value: number(usage.total), href: "/usage" },
  ];
  const started = total + lists > 0;

  return (
    <>
      <PageHeader title="Dashboard" actions={<><Button asChild className="h-11 px-5"><Link href="/stock"><Plus aria-hidden />Check a product list</Link></Button><Button asChild variant="secondary" className="h-11 px-5"><Link href="/investigations/new">Check one product</Link></Button></>}>
        Find out what you shouldn&apos;t be selling, before a customer does.
      </PageHeader>

      {lists > 0 && <Suspense fallback={<div role="status" className="mb-6 h-56 animate-pulse rounded-lg bg-raised"><span className="sr-only">Reading your latest list</span></div>}><StockFirst userId={user.id} /></Suspense>}

      {started && (
        <Panel aria-label="Totals" className="mb-6 overflow-hidden">
          {/* Gaps over a line-coloured background draw the rules at any column count. */}
          <dl className="grid grid-cols-2 gap-px bg-line md:grid-cols-5">
            {metrics.map((m) => (
              <div key={m.label} className="relative flex flex-col-reverse justify-end bg-panel px-5 py-4 last:col-span-2 has-[a]:hover:bg-raised md:last:col-span-1">
                <dt className="mt-0.5 text-sm text-ink-3">{m.href ? <Link href={m.href} className="rounded-sm after:absolute after:inset-0">{m.label}</Link> : m.label}</dt>
                <dd className="text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] tabular-nums">{m.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-6">
          {!started ? (
            <Panel>
              <EmptyState icon={PackageSearch} title="Start with your products" action={<div className="flex flex-wrap gap-2"><Button asChild><Link href="/stock">Check a product list</Link></Button><Button asChild variant="secondary"><Link href="/investigations/new">Check one product</Link></Button><Button asChild variant="ghost"><Link href="/guide">Read the user guide</Link></Button></div>}>
                Upload your stock list to see what may be recalled, or enter one item for its recalls, return date and import duty. Your totals and recent checks will appear here.
              </EmptyState>
            </Panel>
          ) : (
            <>
              <Panel aria-labelledby="attention">
                <PanelHeading id="attention" title="Needs attention">{attention.length > 0 && <span className="text-sm text-ink-3">{plural(attention.length, "item")}</span>}</PanelHeading>
                {attention.length === 0 ? (
                  <p className="px-5 py-5 text-ink-2">Nothing right now. Recall matches and return deadlines in the next 14 days appear here.</p>
                ) : (
                  <>
                    <Attention items={attention.slice(0, 6)} />
                    {attention.length > 6 && (
                      <details className="border-t">
                        <summary className="cursor-pointer px-5 py-3 text-sm text-link hover:bg-raised">Show {attention.length - 6} more</summary>
                        <div className="border-t"><Attention items={attention.slice(6)} /></div>
                      </details>
                    )}
                  </>
                )}
              </Panel>
              <Panel aria-labelledby="recent">
                <PanelHeading id="recent" title="Recent investigations">{total > 0 && <Link href="/investigations" className="rounded-sm text-sm text-link hover:underline">See all {number(total)}</Link>}</PanelHeading>
                {recent.length ? <InvestigationList items={recent} /> : <p className="px-5 py-5 text-ink-2">Single product checks appear here.</p>}
              </Panel>
            </>
          )}
        </div>
        <div className="grid min-w-0 items-start gap-6 md:grid-cols-2 xl:grid-cols-1">
          <Panel aria-labelledby="actions">
            <PanelHeading id="actions" title="Quick actions" />
            <ul className="divide-y">
              {ACTIONS.map(({ href, icon: Icon, title, text }) => (
                <li key={href} className="relative flex items-center gap-3.5 px-5 py-3 hover:bg-raised">
                  <Icon aria-hidden className="size-[1.125rem] shrink-0 text-accent" />
                  <span className="min-w-0 flex-1"><Link href={href} className="block rounded-sm font-medium after:absolute after:inset-0">{title}</Link><span className="block text-sm text-ink-3">{text}</span></span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />
                </li>
              ))}
            </ul>
          </Panel>
          <ConnectionCard initial={connection} />
        </div>
      </div>
    </>
  );
}
