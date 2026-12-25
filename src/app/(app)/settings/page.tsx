import type { Metadata } from "next";
import { ConfirmButton, ConnectionCheck, SignOutButton } from "@/components/actions";
import { PageHeader, Panel, Status } from "@/components/primitives";
import { ThemeSwitch } from "@/components/theme-switch";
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
    ["Sign-in", c.password, c.password ? "Password required" : "Off. Anyone with this address can use the app. To turn it on, remove PUBLIC_ACCESS and set APP_PASSWORD and SESSION_SECRET."],
    ["Daily clean-up", c.cron, c.cron ? "Protected by CRON_SECRET" : "Not set. Add CRON_SECRET so old Pricemend data is cleared automatically."],
  ];
  return (
    <>
      <PageHeader title="Settings">How CommerceGuard looks, what it&apos;s connected to, and what it keeps.</PageHeader>
      <div className="max-w-3xl space-y-6">
        <Panel className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="max-w-md"><h2 className="font-semibold">Appearance</h2><p className="mt-1 text-sm text-ink-3">System follows your device&apos;s light or dark setting. The choice is remembered in this browser.</p></div>
          <ThemeSwitch labels className="w-full sm:w-fit" />
        </Panel>
        <Panel className="p-5">
          <h2 className="font-semibold">Configuration</h2>
          <p className="mt-1 text-sm text-ink-3">Set by whoever runs the server. Keys and passwords can&apos;t be viewed or changed here.</p>
          <ul className="mt-2 divide-y">
            {rows.map(([label, ok, text]) => <li key={label} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[13rem_minmax(0,1fr)]"><Status tone={ok ? "good" : "caution"}>{label}</Status><span className="text-ink-2">{text}</span></li>)}
            <li className="grid gap-x-6 py-3 sm:grid-cols-[13rem_minmax(0,1fr)]"><span className="text-sm text-ink-3">Pricemend API</span><span className="break-all text-ink-2">{c.pricemendUrl}</span></li>
            <li className="grid gap-x-6 py-3 sm:grid-cols-[13rem_minmax(0,1fr)]"><span className="text-sm text-ink-3">Pricemend MCP</span><span className="break-all text-ink-2">{c.mcpUrl}</span></li>
          </ul>
        </Panel>
        <Panel className="p-5"><ConnectionCheck /></Panel>
        <Panel className="p-5">
          <h2 className="font-semibold">Stored Pricemend data</h2>
          <p className="mt-1.5 mb-4 max-w-[65ch] text-ink-2">Pricemend&apos;s terms allow a record to be kept for up to {RETENTION_DAYS} days, and ask you to delete stored records when a trial or plan ends. This clears all findings, sources and assistant answers now. What you typed stays in your history.</p>
          <ConfirmButton path="/api/data" label="Clear Pricemend data" confirmLabel="Clear" question="Clear every stored finding?" detail="Findings, sources and assistant answers are removed now. Your product details and past questions stay. This can't be undone." done="Pricemend data cleared" />
        </Panel>
        {c.password && <Panel className="flex flex-wrap items-center justify-between gap-4 p-5"><div><h2 className="font-semibold">Account</h2><p className="mt-1 text-sm text-ink-3">Signed in as {c.ownerEmail}. Signing out ends this session on the server, so it can&apos;t be reused.</p></div><SignOutButton /></Panel>}
      </div>
    </>
  );
}
