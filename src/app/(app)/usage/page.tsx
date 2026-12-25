import type { Metadata } from "next";
import { ConnectionCheck } from "@/components/actions";
import { CallChart } from "@/components/call-chart";
import { EmptyState, PageHeader, Panel, Status } from "@/components/primitives";
import { formatDateTime, formatDuration, humanize } from "@/lib/format";
import { usageSummary } from "@/server/services/usage";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "API usage" };

/** A cell on wide screens, and a labelled figure on phones. */
const Num = ({ label, children }: { label: string; children: React.ReactNode }) => <td className="tabular-nums md:px-5 md:py-2.5 md:text-right">{children}<span className="text-ink-3 md:hidden"> {label}</span></td>;

const CATEGORY: Record<string, string> = {
  PRICEMEND_AUTH: "Authentication",
  PRICEMEND_PLAN: "Plan ended",
  PRICEMEND_REJECTED: "Request refused",
  PRICEMEND_NOT_FOUND: "Not found",
  PRICEMEND_RATE_LIMITED: "Rate limit",
  PRICEMEND_TIMEOUT: "Network, timed out",
  PRICEMEND_UNREACHABLE: "Network",
  PRICEMEND_UNAVAILABLE: "Provider error",
  PRICEMEND_BAD_RESPONSE: "Unreadable answer",
  ASSISTANT_UNAVAILABLE: "OpenAI error",
};

const CHANNEL = { REST: "Pricemend API", MCP: "Pricemend MCP", OPENAI: "OpenAI" } as const;

export default async function UsagePage() {
  const user = await requireUser();
  const usage = await usageSummary(user.id);
  return (
    <>
      <PageHeader title="API usage">What this app has asked Pricemend and OpenAI for in the last {usage.days} days, from its own log. Test connections to see Pricemend&apos;s own count of your plan.</PageHeader>
      <div className="space-y-6">
        <Panel className="p-5"><ConnectionCheck /></Panel>
        {usage.total === 0 ? (
          <Panel><EmptyState title="No calls yet">Run a check, or test the connections above, and each call is counted here.</EmptyState></Panel>
        ) : (
          <>
            <Panel aria-label="Totals" className="overflow-hidden">
              <dl className="grid grid-cols-2 gap-px bg-line md:grid-cols-5">
                {([
                  ["Requests", usage.total.toLocaleString("en-US")],
                  ["Pricemend calls used", usage.pricemendCalls.toLocaleString("en-US")],
                  ["Succeeded", usage.successRate === null ? "–" : `${(usage.successRate * 100).toFixed(usage.failed ? 1 : 0)}%`],
                  ["Failed", usage.failed.toLocaleString("en-US")],
                  ["Median time", formatDuration(usage.medianMs)],
                ] as const).map(([k, v]) => <div key={k} className="flex flex-col-reverse justify-end bg-panel px-5 py-4 last:col-span-2 md:last:col-span-1"><dt className="mt-0.5 text-sm text-ink-3">{k}</dt><dd className="text-2xl leading-tight font-semibold tracking-[-0.015em] tabular-nums">{v}</dd></div>)}
              </dl>
            </Panel>
            <Panel className="p-5"><CallChart data={usage.daily} /></Panel>
            <Panel>
              <table className="w-full text-left text-sm">
                <caption className="border-b px-5 py-3.5 text-left text-[0.9375rem] font-semibold">By operation</caption>
                <thead className="text-ink-3 max-md:hidden"><tr>{["Operation", "Service", "Calls", "Failed", "Median time"].map((h, i) => <th key={h} className={`px-5 py-2.5 font-normal ${i > 1 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
                <tbody>
                  {usage.operations.map((o) => (
                    <tr key={`${o.channel}${o.operation}`} className="border-t max-md:grid max-md:grid-cols-2 max-md:gap-x-4 max-md:px-5 max-md:py-3">
                      <td className="min-w-0 font-medium [overflow-wrap:anywhere] max-md:col-span-2 md:px-5 md:py-2.5 md:font-normal">{o.operation}</td><td className="text-ink-2 max-md:col-span-2 md:px-5 md:py-2.5">{CHANNEL[o.channel]}</td>
                      <Num label="calls">{o.calls.toLocaleString("en-US")}</Num><Num label="failed">{o.failed.toLocaleString("en-US")}</Num><Num label="median">{formatDuration(o.medianMs)}</Num>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            <Panel>
              <h2 className="border-b px-5 py-3.5 font-semibold">Recent failures</h2>
              {usage.recentErrors.length === 0 ? <p className="px-5 py-5 text-ink-2">No failed calls on record.</p> : (
                <ul className="divide-y">
                  {usage.recentErrors.map((e) => (
                    <li key={e.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-5 py-3">
                      <Status tone="critical">{e.operation}</Status>
                      <span className="text-sm text-ink-2">{CATEGORY[e.errorCode ?? ""] ?? humanize((e.errorCode ?? "unknown").toLowerCase())}{e.statusCode ? `, HTTP ${e.statusCode}` : ""}</span>
                      <time dateTime={e.createdAt} className="text-sm text-ink-3">{formatDateTime(e.createdAt)}</time>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </>
        )}
      </div>
    </>
  );
}
