import type { Metadata } from "next";
import { ConnectionCheck } from "@/components/actions";
import { CallChart } from "@/components/call-chart";
import { EmptyState, PageHeader, Panel, Status } from "@/components/primitives";
import { formatDateTime, formatDuration, humanize } from "@/lib/format";
import { usageSummary } from "@/server/services/usage";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "API usage" };

const CHANNEL = { REST: "Pricemend API", MCP: "Pricemend MCP", OPENAI: "OpenAI" } as const;

export default async function UsagePage() {
  const user = await requireUser();
  const usage = await usageSummary(user.id);
  return (
    <>
      <PageHeader title="API usage and health">Requests this app has made in the last {usage.days} days. {usage.pricemendCalls.toLocaleString("en-US")} Pricemend calls used by them. A list check uses one per product. Pricemend&apos;s own count appears when you test connections.</PageHeader>
      <div className="space-y-6">
        <Panel className="p-5"><ConnectionCheck /></Panel>
        {usage.total === 0 ? (
          <Panel><EmptyState title="No calls yet">Run a check, or test the connections above, and each call is counted here.</EmptyState></Panel>
        ) : (
          <>
            <Panel className="p-5"><CallChart data={usage.daily} /></Panel>
            <Panel className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <caption className="border-b px-5 py-3.5 text-left text-[0.9375rem] font-semibold">By operation</caption>
                <thead className="text-ink-3"><tr>{["Operation", "Service", "Calls", "Failed", "Median time"].map((h, i) => <th key={h} className={`px-5 py-2.5 font-normal ${i > 1 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
                <tbody>
                  {usage.operations.map((o) => (
                    <tr key={`${o.channel}${o.operation}`} className="border-t">
                      <td className="px-5 py-2.5">{o.operation}</td><td className="px-5 py-2.5 text-ink-2">{CHANNEL[o.channel]}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{o.calls.toLocaleString("en-US")}</td><td className="px-5 py-2.5 text-right tabular-nums">{o.failed.toLocaleString("en-US")}</td><td className="px-5 py-2.5 text-right tabular-nums">{formatDuration(o.medianMs)}</td>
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
                      <span className="text-sm text-ink-2">{humanize((e.errorCode ?? "unknown").toLowerCase())}{e.statusCode ? `, HTTP ${e.statusCode}` : ""}</span>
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
