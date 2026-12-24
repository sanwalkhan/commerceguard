import type { Metadata } from "next";
import { ConfirmButton, ConnectionCheck, SignOutButton } from "@/components/actions";
import { PageHeader, Panel, Status } from "@/components/primitives";
import { configuration } from "@/server/services/health";
import { RETENTION_DAYS } from "@/server/services/retention";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireUser();
  const c = configuration();
  const rows: [string, boolean, string][] = [
    ["Pricemend key", c.pricemendKey, c.pricemendKey ? "Set" : "Not set. Add PRICEMEND_API_KEY to read stores beyond Pricemend's examples."],
    ["OpenAI key", c.openaiKey, c.openaiKey ? `Set, using ${c.openaiModel}` : "Not set. Add OPENAI_API_KEY to use the assistant."],
    ["Sign-in", c.password, c.password ? "Password required" : "Off. Set APP_PASSWORD and SESSION_SECRET before you deploy."],
    ["Daily clean-up", c.cron, c.cron ? "Protected by CRON_SECRET" : "Not set. Add CRON_SECRET so old Pricemend data is cleared automatically."],
  ];
  return (
    <>
      <PageHeader title="Settings">Keys are read from the server&apos;s environment. They can&apos;t be viewed or changed here.</PageHeader>
      <div className="max-w-3xl space-y-6">
        <Panel className="p-5">
          <h2 className="font-semibold">Configuration</h2>
          <ul className="mt-2 divide-y">
            {rows.map(([label, ok, text]) => <li key={label} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[13rem_1fr]"><Status tone={ok ? "good" : "caution"}>{label}</Status><span className="text-ink-2">{text}</span></li>)}
            <li className="grid gap-x-6 py-3 sm:grid-cols-[13rem_1fr]"><span className="text-sm text-ink-3">Pricemend API</span><span className="break-all text-ink-2">{c.pricemendUrl}</span></li>
            <li className="grid gap-x-6 py-3 sm:grid-cols-[13rem_1fr]"><span className="text-sm text-ink-3">Pricemend MCP</span><span className="break-all text-ink-2">{c.mcpUrl}</span></li>
          </ul>
        </Panel>
        <Panel className="p-5"><ConnectionCheck /></Panel>
        <Panel className="p-5">
          <h2 className="font-semibold">Stored Pricemend data</h2>
          <p className="mt-1.5 mb-4 max-w-[65ch] text-ink-2">Pricemend&apos;s terms allow a record to be kept for up to {RETENTION_DAYS} days, and ask you to delete stored records when a trial or plan ends. This clears all findings, sources and assistant answers now. What you typed stays in your history.</p>
          <ConfirmButton path="/api/data" label="Clear Pricemend data" confirmLabel="Clear" question="Clear every stored finding?" />
        </Panel>
        {c.password && <Panel className="flex flex-wrap items-center justify-between gap-4 p-5"><div><h2 className="font-semibold">Session</h2><p className="text-sm text-ink-3">Signed in as {c.ownerEmail}</p></div><SignOutButton /></Panel>}
      </div>
    </>
  );
}
