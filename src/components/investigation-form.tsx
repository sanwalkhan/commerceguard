"use client";

import { useRef, useState } from "react";
import { FileText, LoaderCircle, RotateCcw, ShieldAlert, Ship } from "lucide-react";
import { messageOf, RequestError, stream } from "@/lib/api";
import { destinationOptions, dutyCurrency, originOptions } from "@/lib/countries";
import { humanize } from "@/lib/format";
import { CHECK_LABELS, CHECKS, CONDITIONS, hasValidCheckDigit, listWords, missingFor, MODES, type Check, type InvestigationInput } from "@/lib/input";
import type { InvestigationEvent, InvestigationView } from "@/lib/views";
import { cn } from "@/lib/utils";
import { HtsFinder } from "./hts-finder";
import { Explain, Notice, Status } from "./primitives";
import { RetailerPicker, type Retailer } from "./retailer-picker";
import { RunProgress } from "./run-progress";
import { Button } from "./ui/button";
import { Field, Input, Select } from "./ui/field";

const CHECK_HELP: Record<Check, string> = {
  ELIGIBILITY: "Can it go back, by when, what it costs, and if a price drop can be refunded",
  RECALL: "Whether it matches a US safety notice",
  DUTY: "What you'd pay to bring it into the US, the UK or the EU",
  POLICY: "The store's own rules, with quotes",
};
const CHECK_ICON = { ELIGIBILITY: RotateCcw, RECALL: ShieldAlert, DUTY: Ship, POLICY: FileText } as const;

type Values = Record<
  "productName" | "brand" | "model" | "lot" | "entryDate" | "upc" | "category" | "condition" | "purchaseDate" | "channel" | "origin" | "destination" | "htsCode" | "customsValue" | "quantity" | "unit" | "mode",
  string
> & { claimPreference: boolean; member: boolean };

const toValues = (input?: Partial<InvestigationInput>): Values => ({
  productName: input?.productName ?? "",
  brand: input?.brand ?? "",
  model: input?.model ?? "",
  upc: input?.upc ?? "",
  lot: input?.lot ?? "",
  entryDate: input?.entryDate ?? "",
  category: input?.category ?? "",
  condition: input?.condition ?? "",
  purchaseDate: input?.purchaseDate ?? "",
  channel: input?.channel ?? "online",
  origin: input?.origin ?? "",
  destination: input?.destination ?? "US",
  htsCode: input?.htsCode ?? "",
  customsValue: input?.customsValue?.toString() ?? "",
  quantity: input?.quantity?.toString() ?? "",
  unit: input?.unit ?? "",
  mode: input?.mode ?? "ocean",
  claimPreference: input?.claimPreference ?? false,
  member: input?.member ?? false,
});

const without = (errors: Record<string, string>, name: string) => Object.fromEntries(Object.entries(errors).filter(([k]) => k !== name));

type Props = {
  initialChecks: Check[];
  initialInput?: Partial<InvestigationInput>;
  /** Shows the check toggles and lays the form out for a full page. */
  selectable?: boolean;
  submitLabel: string;
  busyLabel: string;
  onDone: (result: InvestigationView) => void;
  onStart?: () => void;
  onSettled?: () => void;
};

export function InvestigationForm({ initialChecks, initialInput, selectable = false, submitLabel, busyLabel, onDone, onStart, onSettled }: Props) {
  const [checks, setChecks] = useState<Check[]>(initialChecks);
  const [values, setValues] = useState(() => toValues(initialInput));
  const [retailer, setRetailer] = useState<Retailer | null>(initialInput?.retailerId ? { id: initialInput.retailerId, name: initialInput.retailerName ?? initialInput.retailerId } : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [events, setEvents] = useState<InvestigationEvent[]>([]);
  // One key per set of answers: a retry after a dropped connection returns the
  // first result instead of paying for a second.
  const attempt = useRef<{ request: string; key: string } | null>(null);

  const set = <K extends keyof Values>(name: K, value: Values[K]) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => without(e, name));
  };
  const bind = (name: Exclude<keyof Values, "claimPreference" | "member">) => ({
    name,
    value: values[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(name, e.target.value),
  });

  const has = (...wanted: Check[]) => wanted.some((c) => checks.includes(c));
  const only = (check: Check) => checks.length === 1 && checks[0] === check;
  const store = has("ELIGIBILITY", "POLICY");
  const barcode = values.upc.replace(/[\s-]/g, "");
  const oddBarcode = /^(\d{8}|\d{12,14})$/.test(barcode) && !hasValidCheckDigit(barcode);
  const currency = dutyCurrency(values.destination);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    const missing: Record<string, string> = {};
    if (store && !retailer && (!selectable || !has("RECALL", "DUTY"))) missing.retailerId = "Choose a store from the list";
    if (only("ELIGIBILITY") && !values.purchaseDate) missing.purchaseDate = "Enter the purchase date";
    if (only("RECALL") && !values.upc.trim() && !values.model.trim() && !values.productName.trim()) missing.productName = "Enter a product name, a model number or a barcode";
    if (only("DUTY")) {
      if (!values.htsCode.trim()) missing.htsCode = "Enter a tariff code, or find one below";
      if (!values.origin) missing.origin = "Choose the country of origin";
      if (!values.customsValue.trim()) missing.customsValue = "Enter the customs value";
    }
    if (!checks.length) return setProblem("Choose at least one check.");
    setErrors(missing);
    setProblem(null);
    if (Object.keys(missing).length) {
      document.getElementById(Object.keys(missing)[0]!)?.focus();
      return;
    }
    setBusy(true);
    setEvents([]);
    onStart?.();
    const payload = { checks, input: { ...values, retailerId: retailer?.id, retailerName: retailer?.name } };
    const request = JSON.stringify(payload);
    if (attempt.current?.request !== request) attempt.current = { request, key: crypto.randomUUID() };
    try {
      const result = await stream<InvestigationView, InvestigationEvent>("/api/investigations", { idempotencyKey: attempt.current.key, ...payload }, (e) => setEvents((all) => [...all, e]));
      attempt.current = null;
      onDone(result);
    } catch (error) {
      const fields = error instanceof RequestError ? error.fields : {};
      setErrors(fields);
      setProblem(messageOf(error));
      if (Object.keys(fields).length) document.getElementById(Object.keys(fields)[0]!)?.focus();
    } finally {
      setBusy(false);
      onSettled?.();
    }
  }

  const needs = (check: Check) => missingFor(check, { ...values, retailerId: retailer?.id, customsValue: values.customsValue.trim() ? 1 : undefined } as unknown as InvestigationInput).map((n) => (n === "retailer" ? "a store" : n === "a barcode, a model number or a product name" ? "a name, model or barcode" : `a ${n}`));

  const grid = selectable ? "grid gap-x-5 gap-y-4 sm:grid-cols-2" : "grid gap-4";

  const fields = (
    <>
      {selectable && (
        <fieldset>
          <legend className="mb-1 text-lg font-semibold">1. Choose your checks</legend>
          <p className="mb-3 text-sm text-ink-3">Each one asks Pricemend separately and may use its own call.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {CHECKS.map((check) => (
              <label key={check} className={cn("flex cursor-pointer gap-3 rounded-md border px-3.5 py-3 transition-colors hover:border-line-strong", checks.includes(check) && "border-accent bg-accent-soft hover:border-accent")}>
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 shrink-0 accent-accent"
                  checked={checks.includes(check)}
                  onChange={(e) => setChecks((c) => CHECKS.filter((x) => (x === check ? e.target.checked : c.includes(x))))}
                />
                <span>
                  <span className="flex items-center gap-2 font-medium">{CHECK_LABELS[check]}{(() => { const Icon = CHECK_ICON[check]; return <Icon aria-hidden className="size-4 text-ink-3" />; })()}</span>
                  <span className="block text-sm text-ink-3">{CHECK_HELP[check]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {selectable && <div><h2 className="text-lg font-semibold">2. Add the details</h2><p className="mt-1 text-sm text-ink-3">Only what your checks can use is shown. Anything you don&apos;t know can be left blank.</p></div>}

      {store && (
        <fieldset>
          <legend className={selectable ? "mb-3 font-semibold" : "sr-only"}>Store and purchase</legend>
          <div className={grid}>
            <Field id="retailerId" label="Store" error={errors.retailerId}>
              <RetailerPicker value={retailer} onChange={(r) => { setRetailer(r); setErrors((e) => without(e, "retailerId")); }} />
            </Field>
            {has("ELIGIBILITY") && (
              <>
                <Field id="purchaseDate" label="Purchase date" error={errors.purchaseDate}><Input type="date" {...bind("purchaseDate")} /></Field>
                <Field id="channel" label="Bought">
                  <Select {...bind("channel")}><option value="online">Online</option><option value="in_store">In store</option></Select>
                </Field>
                <Field id="member" label="Store membership" hint="Paid plans can have a longer window. A free account doesn't count.">
                  <Select name="member" value={values.member ? "yes" : "no"} onChange={(e) => set("member", e.target.value === "yes")}><option value="no">Not a paid member</option><option value="yes">Paid member</option></Select>
                </Field>
              </>
            )}
          </div>
        </fieldset>
      )}

      {(has("RECALL", "ELIGIBILITY", "POLICY") || selectable) && (
        <fieldset>
          <legend className={selectable ? "mb-3 font-semibold" : "sr-only"}>Product</legend>
          <div className={grid}>
            {(has("RECALL") || selectable) && (
              <>
                <Field id="productName" label="Product name" error={errors.productName}><Input placeholder="For example, hand warmer" {...bind("productName")} /></Field>
                <Field id="brand" label="Brand" error={errors.brand}><Input placeholder="For example, Anker" {...bind("brand")} /></Field>
                <Field id="model" label="Model number" error={errors.model} hint={has("RECALL") ? "Printed on the label. Give the brand too." : undefined}><Input placeholder="For example, A1263" {...bind("model")} /></Field>
                <Field id="upc" label="Barcode number" error={errors.upc} hint={oddBarcode ? "The last digit doesn't fit the rest. Check for a mistyped digit, or carry on if it's printed that way." : has("RECALL") ? "Gives the firmest recall match." : undefined}><Input inputMode="numeric" placeholder="UPC, EAN or GTIN" {...bind("upc")} /></Field>
                {has("RECALL") && <Field id="lot" label="Lot or batch code" optional error={errors.lot} hint="Useful for food."><Input {...bind("lot")} /></Field>}
              </>
            )}
            {store && (
              <>
                <Field id="category" label="Category" optional error={errors.category} hint="Some stores give electronics, phones or other items less time."><Input placeholder="For example, cameras" {...bind("category")} /></Field>
                {has("ELIGIBILITY") && (
                  <Field id="condition" label="Condition" optional>
                    <Select {...bind("condition")}><option value="">Not given</option>{CONDITIONS.map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select>
                  </Field>
                )}
              </>
            )}
          </div>
        </fieldset>
      )}

      {has("DUTY") && (
        <fieldset>
          <legend className={selectable ? "mb-3 font-semibold" : "sr-only"}>Import</legend>
          <div className={grid}>
            <Field id="htsCode" label="Tariff code (HTS)" error={errors.htsCode} hint="6, 8 or 10 digits."><Input inputMode="decimal" placeholder="8518.30.20.00" {...bind("htsCode")} /></Field>
            <Field id="customsValue" label={`Customs value (${currency})`} error={errors.customsValue}><Input inputMode="decimal" placeholder="12000" {...bind("customsValue")} /></Field>
            <div className={cn("space-y-3", selectable && "sm:col-span-2")}><Explain question="What are these?"><p><strong className="font-medium">Tariff code:</strong> the number customs uses to say what a product is. It decides the duty rate.</p><p><strong className="font-medium">Customs value:</strong> usually what you paid the supplier for the goods.</p></Explain><HtsFinder suggestion={values.productName} onPick={(code) => set("htsCode", code)} /></div>
            <Field id="origin" label="Country of origin" error={errors.origin} hint="Where it was made, not shipped from.">
              <Select {...bind("origin")}><option value="">Choose a country</option>{originOptions.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}</Select>
            </Field>
            <Field id="destination" label="Importing into" error={errors.destination}>
              <Select {...bind("destination")}>{destinationOptions.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}</Select>
            </Field>
            <Field id="mode" label="Shipped by"><Select {...bind("mode")}>{MODES.map((m) => <option key={m} value={m}>{humanize(m)}</option>)}</Select></Field>
            <Field id="entryDate" label="Entry date" optional error={errors.entryDate} hint="Today if left blank."><Input type="date" {...bind("entryDate")} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="quantity" label="Quantity" optional error={errors.quantity}><Input inputMode="decimal" {...bind("quantity")} /></Field>
              <Field id="unit" label="Unit" error={errors.unit}><Input placeholder="kg, No., pr." {...bind("unit")} /></Field>
            </div>
            <label className={cn("flex cursor-pointer items-start gap-2.5 text-sm text-ink-2", selectable && "sm:col-span-2")}>
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-accent" checked={values.claimPreference} onChange={(e) => set("claimPreference", e.target.checked)} />
              The goods qualify for a trade agreement, and I have proof of origin
            </label>
          </div>
        </fieldset>
      )}

      {problem && <Notice tone="critical">{problem}</Notice>}
    </>
  );
  const button = (
    <Button type="submit" disabled={busy} className="w-full">
      {busy && <LoaderCircle aria-hidden className="animate-spin" />}
      {busy ? busyLabel : submitLabel}
    </Button>
  );

  if (!selectable) {
    return (
      <form onSubmit={submit} noValidate className="space-y-5">
        {fields}
        {button}
        {busy && <RunProgress checks={checks} events={events} />}
      </form>
    );
  }
  return (
    <form onSubmit={submit} noValidate className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-8 rounded-lg border bg-panel p-5 shadow-panel sm:p-7">{fields}</div>
      <section aria-labelledby="run" className="rounded-lg border bg-panel p-5 shadow-panel xl:sticky xl:top-24">
        <h2 id="run" className="text-lg font-semibold">{busy ? "Working on it" : "3. Run your checks"}</h2>
        <div className="mt-4 mb-5">
          {busy ? <RunProgress checks={checks} events={events} /> : checks.length === 0 ? <p className="text-sm text-ink-2">Choose at least one check to start.</p> : (
            <ul className="space-y-3">
              {checks.map((c) => {
                const missing = needs(c);
                return <li key={c}><Status tone={missing.length ? "neutral" : "good"}><span className="block font-medium">{CHECK_LABELS[c]}</span><span className="block text-ink-3">{missing.length ? `Still needs ${listWords(missing)}` : "Ready"}</span></Status></li>;
              })}
            </ul>
          )}
        </div>
        {button}
        <p className="mt-3 text-sm text-ink-3">A check that isn&apos;t ready is skipped, and the others still run.</p>
      </section>
    </form>
  );
}
