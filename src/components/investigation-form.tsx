"use client";

import { useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { api, messageOf, RequestError } from "@/lib/api";
import { destinationOptions, dutyCurrency, originOptions } from "@/lib/countries";
import { humanize } from "@/lib/format";
import { CHECK_LABELS, CHECKS, CONDITIONS, hasValidCheckDigit, MODES, type Check, type InvestigationInput } from "@/lib/input";
import type { InvestigationView } from "@/lib/views";
import { cn } from "@/lib/utils";
import { HtsFinder } from "./hts-finder";
import { Notice } from "./primitives";
import { RetailerPicker, type Retailer } from "./retailer-picker";
import { Button } from "./ui/button";
import { Field, Input, Select } from "./ui/field";

const CHECK_HELP: Record<Check, string> = {
  ELIGIBILITY: "Can it go back, by when, and at what cost",
  RECALL: "CPSC, FDA and NHTSA notices",
  DUTY: "Into the US, the UK or the EU",
  POLICY: "The store's rules, with quotes",
};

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
    onStart?.();
    const payload = { checks, input: { ...values, retailerId: retailer?.id, retailerName: retailer?.name } };
    const request = JSON.stringify(payload);
    if (attempt.current?.request !== request) attempt.current = { request, key: crypto.randomUUID() };
    try {
      const result = await api<InvestigationView>("/api/investigations", {
        body: { idempotencyKey: attempt.current.key, ...payload },
      });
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

  const grid = selectable ? "grid gap-x-5 gap-y-4 sm:grid-cols-2" : "grid gap-4";

  return (
    <form onSubmit={submit} noValidate className={selectable ? "space-y-8" : "space-y-5"}>
      {selectable && (
        <fieldset>
          <legend className="mb-2.5 font-semibold">Checks to run</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CHECKS.map((check) => (
              <label key={check} className={cn("flex cursor-pointer gap-3 rounded-md border px-3.5 py-3 hover:border-line-strong", checks.includes(check) && "border-line-strong bg-raised")}>
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-ink"
                  checked={checks.includes(check)}
                  onChange={(e) => setChecks((c) => CHECKS.filter((x) => (x === check ? e.target.checked : c.includes(x))))}
                />
                <span>
                  <span className="block text-sm font-medium">{CHECK_LABELS[check]}</span>
                  <span className="block text-sm text-ink-3">{CHECK_HELP[check]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {store && (
        <fieldset>
          <legend className={selectable ? "mb-2.5 font-semibold" : "sr-only"}>Store and purchase</legend>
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
          <legend className={selectable ? "mb-2.5 font-semibold" : "sr-only"}>Product</legend>
          <div className={grid}>
            {(has("RECALL") || selectable) && (
              <>
                <Field id="productName" label="Product name" error={errors.productName}><Input {...bind("productName")} /></Field>
                <Field id="brand" label="Brand" error={errors.brand}><Input {...bind("brand")} /></Field>
                <Field id="model" label="Model number" error={errors.model}><Input {...bind("model")} /></Field>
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
          <legend className={selectable ? "mb-2.5 font-semibold" : "sr-only"}>Import</legend>
          <div className={grid}>
            <Field id="htsCode" label="Tariff code (HTS)" error={errors.htsCode} hint="6, 8 or 10 digits."><Input inputMode="decimal" placeholder="8518.30.20.00" {...bind("htsCode")} /></Field>
            <Field id="customsValue" label={`Customs value (${currency})`} error={errors.customsValue}><Input inputMode="decimal" placeholder="12000" {...bind("customsValue")} /></Field>
            <div className={selectable ? "sm:col-span-2" : undefined}><HtsFinder suggestion={values.productName} onPick={(code) => set("htsCode", code)} /></div>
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
              <input type="checkbox" className="mt-0.5 size-4 accent-ink" checked={values.claimPreference} onChange={(e) => set("claimPreference", e.target.checked)} />
              The goods qualify for a trade agreement, and I&apos;ll claim it
            </label>
          </div>
        </fieldset>
      )}

      {problem && <Notice tone="critical">{problem}</Notice>}
      <Button type="submit" disabled={busy} className={selectable ? undefined : "w-full"}>
        {busy && <LoaderCircle aria-hidden className="animate-spin" />}
        {busy ? busyLabel : submitLabel}
      </Button>
    </form>
  );
}
