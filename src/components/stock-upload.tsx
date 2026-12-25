"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, LoaderCircle } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { formatMoney, plural } from "@/lib/format";
import { canCheck, COLUMN_NAMES, CURRENCIES, MAX_ROWS, readStock, TEMPLATE } from "@/lib/stock";
import { cn } from "@/lib/utils";
import { Notice, Panel } from "./primitives";
import { Button } from "./ui/button";
import { Field, Input, Select } from "./ui/field";

const MAX_FILE = 1_000_000;

export function StockUpload() {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const attempt = useRef<{ request: string; key: string } | null>(null);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState<string>("USD");
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const table = useMemo(() => (text.trim() ? readStock(text) : null), [text]);

  const calls = useMemo(() => {
    const keys = (table?.rows ?? []).filter(canCheck).map((r) => JSON.stringify([r.name, r.brand, r.model, r.upc, r.lot].map((v) => v?.toLowerCase())));
    return new Set(keys).size;
  }, [table]);

  async function load(chosen: File | undefined) {
    if (!chosen) return;
    setProblem(null);
    if (/\.(xlsx?|numbers|ods)$/i.test(chosen.name)) return setProblem("Save the spreadsheet as CSV first. In Excel: File, Save As, CSV UTF-8. In Google Sheets: File, Download, Comma-separated values.");
    if (chosen.size > MAX_FILE) return setProblem("That file is over 1 MB. Split it into smaller lists.");
    setText(await chosen.text());
    setName((n) => n || chosen.name.replace(/\.[^.]+$/, "").slice(0, 80));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!table?.rows.length || busy) return;
    setBusy(true);
    setProblem(null);
    const payload = { name: name.trim() || "Untitled list", currency, rows: table.rows };
    const request = JSON.stringify(payload);
    if (attempt.current?.request !== request) attempt.current = { request, key: crypto.randomUUID() };
    try {
      const list = await api<{ id: string }>("/api/stock", { body: { idempotencyKey: attempt.current.key, ...payload } });
      router.push(`/stock/${list.id}`);
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <Panel className="p-5 sm:p-6">
      <form onSubmit={submit} className="space-y-5">
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void load(e.dataTransfer.files[0]); }}
          className={cn("flex flex-wrap items-center justify-between gap-4 rounded-md border border-dashed border-control bg-canvas px-4 py-6", over && "border-accent bg-accent-soft")}
        >
          <div>
            <p className="font-medium">Drop a CSV file here</p>
            <p className="mt-0.5 text-sm text-ink-3">Up to {MAX_ROWS} products. The first row holds column names. <a className="text-link underline underline-offset-2" download="products.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`}>Get a blank file</a></p>
          </div>
          <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv" aria-label="Choose a CSV file" className="sr-only" tabIndex={-1} onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} />
          <Button variant="secondary" onClick={() => file.current?.click()}><FileUp aria-hidden />Choose file</Button>
        </div>

        <div>
          <label htmlFor="pasted" className="mb-1.5 block text-sm font-medium">Or paste rows from a spreadsheet, with the column names</label>
          <textarea id="pasted" rows={5} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} placeholder={"Product name\tBrand\tModel\tBarcode\tQuantity\tCost\tSelling price"} className="w-full rounded-md border border-control bg-panel px-3 py-2 text-base placeholder:text-ink-3 hover:border-ink-2 sm:text-sm" />
        </div>

        {table && (
          <div aria-live="polite" className="space-y-3">
            {table.problems.length > 0 && (
              <Notice tone="caution" title={table.rows.length ? `${plural(table.problems.length, "problem")} to look at` : "This can't be used yet"}>
                <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-auto pl-4">{table.problems.map((p) => <li key={p}>{p}</li>)}</ul>
              </Notice>
            )}
            {table.notes.map((n) => <Notice key={n} tone="neutral">{n}</Notice>)}
            {table.rows.length > 0 && (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full min-w-[34rem] text-left text-sm">
                  <caption className="border-b px-4 py-2.5 text-left font-medium">{plural(table.rows.length, "product")} ready{table.rows.length > 5 && ", first 5 shown"}</caption>
                  <thead className="text-ink-3"><tr>{table.columns.map((c) => <th key={c} className="px-4 py-2 font-normal">{COLUMN_NAMES[c]}</th>)}</tr></thead>
                  <tbody>{table.rows.slice(0, 5).map((r, i) => <tr key={i} className="border-t">{table.columns.map((c) => <td key={c} className="max-w-56 truncate px-4 py-2">{c === "unitCost" || c === "unitPrice" ? formatMoney(r[c], currency) : r[c]}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {table && table.rows.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="listName" label="List name"><Input maxLength={80} placeholder="For example, December stock" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field id="currency" label="Currency of your prices"><Select value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          </div>
        )}
        {problem && <Notice tone="critical">{problem}</Notice>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button type="submit" disabled={busy || calls === 0}>{busy && <LoaderCircle aria-hidden className="animate-spin" />}{busy ? "Checking with Pricemend" : "Check for recalls"}</Button>
          {calls > 0 && <p className="text-sm text-ink-3">Uses {plural(calls, "Pricemend call")}, one per different product.</p>}
        </div>
      </form>
    </Panel>
  );
}
