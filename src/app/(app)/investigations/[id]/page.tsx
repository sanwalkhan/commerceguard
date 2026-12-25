import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { Facts, ResultPanel } from "@/components/findings";
import { Notice, PageHeader, Panel, ToneIcon } from "@/components/primitives";
import { Button } from "@/components/ui/button";
import { countryName, dutyCurrency } from "@/lib/countries";
import { formatDate, formatDateTime, formatDuration, formatMoney, humanize } from "@/lib/format";
import { CHECK_LABELS } from "@/lib/input";
import type { CheckResult, InvestigationView, Tone } from "@/lib/views";
import { getInvestigation, investigationTitle } from "@/server/services/investigations";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Investigation" };

const STATUS: Record<InvestigationView["status"], string> = { RUNNING: "Running", COMPLETED: "All checks completed", PARTIAL: "Some checks did not complete", FAILED: "No check completed" };
const toneOf = (r: CheckResult): Tone => (r.status === "SUCCEEDED" ? r.finding.tone : r.status === "FAILED" ? "critical" : "neutral");
const headlineOf = (r: CheckResult) => r.status === "SUCCEEDED" ? r.finding.headline : r.status === "FAILED" ? "Failed" : r.status === "CLEARED" ? "Cleared" : "Not checked";

export default async function InvestigationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const view = await getInvestigation(user.id, (await params).id);
  if (!view) notFound();
  const { input } = view;
  // A recall match outranks everything else on the page.
  const urgent = (r: CheckResult) => (r.status === "SUCCEEDED" && r.check === "RECALL" && (r.finding.outcome === "CONFIRMED" || r.finding.outcome === "POSSIBLE") ? 0 : 1);
  const results = view.results.toSorted((a, b) => urgent(a) - urgent(b));
  const details = [
    { label: "Product", value: input.productName ?? null },
    { label: "Brand", value: input.brand ?? null },
    { label: "Model number", value: input.model ?? null },
    { label: "Lot code", value: input.lot ?? null },
    { label: "Barcode", value: input.upc ?? null },
    { label: "Category", value: input.category ?? null },
    { label: "Condition", value: input.condition ? humanize(input.condition) : null },
    { label: "Store", value: input.retailerName ?? input.retailerId ?? null },
    { label: "Purchased", value: input.purchaseDate ? `${formatDate(input.purchaseDate)}, ${input.channel === "online" ? "online" : "in store"}` : null },
    { label: "Membership", value: input.member ? "Paid member" : null },
    ...(view.checks.includes("DUTY")
      ? [
          { label: "Tariff code", value: input.htsCode ?? null },
          { label: "Route", value: input.origin ? `${countryName(input.origin)} to ${countryName(input.destination)}` : null },
          { label: "Trade agreement", value: input.claimPreference ? "Claimed" : null },
          { label: "Customs value", value: formatMoney(input.customsValue, dutyCurrency(input.destination)) },
        ]
      : []),
  ].filter((d) => d.value !== null);

  return (
    <>
      <PageHeader title={investigationTitle(input)} actions={<Button asChild variant="secondary"><Link href={`/investigations/new?from=${view.id}`}>Check again</Link></Button>}>
        {STATUS[view.status]}. Run {formatDateTime(view.createdAt)}{view.durationMs !== null && ` in ${formatDuration(view.durationMs)}`}.
      </PageHeader>
      {view.status === "RUNNING" && <div className="mb-6"><Notice tone="neutral">Checks are still running. This page updates by itself.</Notice><AutoRefresh /></div>}
      {view.status === "FAILED" && view.results.length === 0 && <div className="mb-6"><Notice tone="critical">This investigation stopped before any check finished. Use “Check again” to rerun it.</Notice></div>}
      {/* On a phone the answers come before what was typed. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="space-y-6 max-lg:contents lg:sticky lg:top-24">
          {view.results.length > 1 && (
            <Panel aria-label="Findings">
              <ul className="divide-y">
                {results.map((r) => (
                  <li key={r.check}>
                    <a href={`#${r.check.toLowerCase()}`} className="flex gap-2.5 px-4 py-3 hover:bg-raised">
                      <ToneIcon tone={toneOf(r)} className="mt-0.5" />
                      <span className="min-w-0"><span className="block text-sm text-ink-3">{CHECK_LABELS[r.check]}</span><span className="block text-sm break-words">{headlineOf(r)}</span></span>
                    </a>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel className="px-4 py-3 max-lg:order-last">
            <h2 className="text-sm font-semibold">What you entered</h2>
            <Facts items={details} className="text-sm [&>div]:grid-cols-1!" />
          </Panel>
        </div>
        <div className="min-w-0 space-y-6">
          {results.map((r) => <ResultPanel key={r.check} result={r} />)}
          <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-ink-3">
            <p>{view.cleared ? "Pricemend data has been cleared from this record." : `Pricemend data in this record is cleared by ${formatDate(view.clearsOn)}.`}</p>
            <ConfirmButton path={`/api/investigations/${view.id}`} label="Delete record" confirmLabel="Delete" question="Delete this record for good?" detail="The findings, the sources and what you typed are all removed. This can't be undone." done="Record deleted" then="/investigations" />
          </div>
        </div>
      </div>
    </>
  );
}
