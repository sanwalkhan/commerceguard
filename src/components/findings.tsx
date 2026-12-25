import { ExternalLink } from "lucide-react";
import { countryName } from "@/lib/countries";
import { formatDate, formatDateTime, formatMoney, hostOf, humanize, plural } from "@/lib/format";
import { CHECK_LABELS, type Check } from "@/lib/input";
import { mainNotices, officiallyListed } from "@/lib/recall";
import type { Answer, CheckResult, DutyFinding, EligibilityFinding, Evidence, Fact, PolicyFinding, RecallFinding, Tone } from "@/lib/views";
import { Explain, Panel, Status, ToneIcon, toneSoft } from "./primitives";
import { cn } from "@/lib/utils";

const NOT_STATED = <span className="text-ink-3">Not stated</span>;

export function Facts({ items, className }: { items: Fact[]; className?: string }) {
  if (!items.length) return null;
  return (
    <dl className={cn("divide-y", className)}>
      {items.map((f, i) => (
        <div key={i} className="grid gap-x-6 gap-y-0.5 py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <dt className="text-sm text-ink-3">{f.label}</dt>
          <dd className="min-w-0 break-words">{f.value === null ? NOT_STATED : /^https?:\/\/\S+$/.test(f.value) ? <SourceLink url={f.value} /> : f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** `fold` keeps supporting detail one click away, so the answer stays short. */
function Section({ title, children, fold = false }: { title: string; children: React.ReactNode; fold?: boolean }) {
  if (fold) {
    return (
      <details className="border-t px-5 py-4 sm:px-6">
        <summary className="w-fit rounded-sm text-sm font-semibold hover:text-link">{title}</summary>
        <div className="mt-2">{children}</div>
      </details>
    );
  }
  return (
    <div className="border-t px-5 py-5 sm:px-6">
      <h3 className="mb-1.5 text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function SourceLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 rounded-sm text-sm text-link hover:underline">
      <span className="truncate">{hostOf(url)}</span>
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

/** A source's own words. Serif is used for nothing else in the app. */
export function Quote({ children }: { children: React.ReactNode }) {
  return <blockquote className="font-quote text-[1.0625rem] leading-relaxed text-ink">“{children}”</blockquote>;
}

const CONFIDENCE: Record<string, string> = {
  confirmed: "Confirmed on the retailer's page",
  statutory: "Set by law",
  sourced: "From a third-party summary",
  unsourced: "No source on file",
  unchecked: "Not yet checked",
  archived: "From an archived page",
  declared: "Declared by the retailer",
  no_window_published: "Retailer publishes no window",
};
export const confidenceLabel = (value: string | null) => (value ? (CONFIDENCE[value] ?? humanize(value)) : null);

function EvidenceList({ items }: { items: Evidence[] }) {
  return (
    <Section title="Evidence">
      {items.length === 0 ? (
        <p className="text-ink-2">Pricemend sent no source with this answer. Check it another way before relying on it.</p>
      ) : (
        <ul className="divide-y">
          {items.map((e, i) => (
            <li key={i} className="grid gap-x-6 gap-y-2 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
              <div className="text-sm">
                <p className="text-ink-2">{e.claim}</p>
                {e.readOn && <p className="mt-0.5 text-ink-3">Read {formatDate(e.readOn)}</p>}
              </div>
              <div className="min-w-0 space-y-1.5">
                {e.quote && <Quote>{e.quote}</Quote>}
                {e.sourceName && <p className="text-sm text-ink-2">{e.sourceName}</p>}
                {e.confidence && <p className="text-sm text-ink-3">{confidenceLabel(e.confidence)}</p>}
                {e.url && <SourceLink url={e.url} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const ANSWER: Record<Answer, { text: string; tone: Tone }> = {
  yes: { text: "Yes", tone: "good" },
  no: { text: "No", tone: "critical" },
  unknown: { text: "Not stated", tone: "neutral" },
};

function KeyFigures({ items }: { items: { label: string; value: React.ReactNode; note?: React.ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t px-5 py-4 sm:px-6 md:flex md:flex-wrap md:gap-x-12">
      {items.map((item, i) => (
        <div key={i} className="min-w-0">
          <dt className="text-sm text-ink-3">{item.label}</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">{item.value}</dd>
          {item.note && <dd className="text-sm text-ink-3">{item.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

const AnswerValue = ({ value }: { value: Answer }) => (
  <span className="inline-flex items-center gap-1.5">
    <ToneIcon tone={ANSWER[value].tone} />
    {ANSWER[value].text}
  </span>
);

function Exclusions({ items }: { items: { name: string | null; quote: string | null }[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-3 space-y-3 border-t pt-3">
      <p className="text-sm text-ink-3">Not covered by price adjustment</p>
      {items.map((e, i) => (
        <div key={i}>
          {e.name && <p>{e.name}</p>}
          {e.quote && <Quote>{e.quote}</Quote>}
        </div>
      ))}
    </div>
  );
}

function EligibilityBody({ f, fetchedAt }: { f: EligibilityFinding; fetchedAt: string }) {
  const passed = f.deadline !== null && f.deadline < new Date().toISOString().slice(0, 10) && f.outcome !== "WINDOW_CLOSED";
  return (
    <>
      {passed && <p className="mx-5 mb-4 flex gap-2 text-sm text-caution sm:mx-6"><ToneIcon tone="caution" className="mt-0.5" /> This deadline has passed since the check was made. Run it again.</p>}
      <KeyFigures
        items={[
          { label: "Return", value: f.categoryRule.length ? "Depends" : <AnswerValue value={f.canReturn} /> },
          { label: "Last day to return", value: formatDate(f.deadline) ? `${f.orLater ? "At least " : ""}${formatDate(f.deadline)}` : f.categoryRule.length ? "See the rule below" : "Not stated", note: [f.categoryRule.length ? null : f.windowKind, f.daysLeft !== null && f.daysLeft >= 0 ? `${plural(f.daysLeft, "day")} left on ${formatDate(fetchedAt)}` : null].filter(Boolean).join(", ") },
          { label: "Price adjustment", value: <AnswerValue value={f.canAdjust} /> },
          ...(f.canAdjust !== "no" || f.adjustDeadline ? [{ label: "Last day to ask for it", value: formatDate(f.adjustDeadline) ?? "Not stated" }] : []),
        ]}
      />
      <div className="border-t px-5 py-4 sm:px-6">
        <Explain question="Return, refund or price adjustment?">
          <p>These are different, and one doesn&apos;t guarantee another.</p>
          <p><strong className="font-medium">Return:</strong> you send the item back within the store&apos;s time limit.</p>
          <p><strong className="font-medium">Refund:</strong> the money you get for a return. Fees, condition and missing receipts can reduce it.</p>
          <p><strong className="font-medium">Price adjustment:</strong> you keep the item, and the store pays back the difference after a price drop.</p>
        </Explain>
      </div>
      {f.categoryRule.length > 0 && (
        <Section title="The rule for this category">
          <ul className="max-w-[75ch] list-disc space-y-1.5 pl-5 [overflow-wrap:anywhere] marker:text-ink-3">{f.categoryRule.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </Section>
      )}
      {f.basis && <Section title="How this date was worked out"><p>{f.basis}</p></Section>}
      {f.exceptions.length > 0 && (
        <Section title="Exceptions to check first">
          <ul className="max-w-[75ch] list-disc space-y-1.5 pl-5 [overflow-wrap:anywhere] marker:text-ink-3">{f.exceptions.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </Section>
      )}
      {f.recommended && (
        <Section title="Pricemend recommends">
          <p>{f.recommended}</p>
          {f.canReturn === "yes" && f.canAdjust === "yes" && <p className="mt-1 text-sm text-ink-3">This is the suggested step after a price drop. A return is also open.</p>}
        </Section>
      )}
      <Section title="Fees"><Facts items={f.fees} /></Section>
      <Section title="Conditions" fold>
        <Facts items={[...(f.windowDays !== null ? [{ label: f.windowKind === "Member window" ? "Member window" : "Return window", value: plural(f.windowDays, "day") }] : []), ...f.rules, ...(f.note ? [{ label: "Note", value: f.note }] : [])]} />
      </Section>
      <Section title="Price adjustment" fold>
        <Facts items={f.adjustment} />
        <Exclusions items={f.exclusions} />
      </Section>
      {f.assumptions.length > 0 && (
        <Section title="What could change this">
          <ul className="list-disc space-y-1 pl-5 text-ink-2 marker:text-ink-3">{f.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
        </Section>
      )}
    </>
  );
}

const MATCH: Record<string, string> = { exact: "Exact, by barcode", strong: "Strong, by brand and model", possible: "Possible" };

function RecallBody({ f }: { f: RecallFinding }) {
  const main = mainNotices(f.outcome, f.matches);
  const weaker = f.matches.filter((m) => !main.includes(m));
  return (
    <>
      <KeyFigures
        items={[
          { label: f.matches.some((m) => m.official) ? "Pricemend's match" : "Match strength", value: f.confidence ? (MATCH[f.confidence] ?? humanize(f.confidence)) : f.outcome === "NONE_FOUND" ? "No match" : "Not stated" },
          { label: "Resale verdict", value: f.verdict ? humanize(f.verdict) : "Not stated" },
        ]}
      />
      <Section title="What to do next"><p>{f.nextStep}</p>{f.verdictReason.length > 0 && <Facts items={f.verdictReason} className="mt-2" />}</Section>
      {main.map((m, i) => (
        <Section key={m.id ?? i} title={m.title ?? m.product ?? "Recall notice"}>
          <Facts
            items={[
              { label: "Agency", value: m.agency },
              { label: "Recall date", value: formatDate(m.recallDate) },
              { label: "Recall number", value: m.number },
              ...(m.official && m.official.status !== "NOT_LISTED" ? [{ label: "What the notice says", value: `${officiallyListed(m) ? "Lists this brand and model." : m.official.status === "LISTED" ? "Lists this model number, but not this brand." : m.official.status === "EXCLUDED" ? "Says this model isn't included." : "Names other models, not this one."}${m.official.quote ? ` “${m.official.quote}”` : ""}` }] : []),
              { label: "Product", value: m.product },
              ...(m.models.length ? [{ label: "Models", value: m.models.join(", ") }] : []),
              ...(m.soldAt.length ? [{ label: "Sold at", value: m.soldAt.join("; ") }] : []),
              { label: "Company", value: m.firms.join(", ") || null },
              { label: "Hazard", value: m.hazards.join(" ") || null },
              { label: "Remedy", value: m.remedies.join(" ") || null },
              ...(m.contact ? [{ label: "Contact", value: m.contact }] : []),
              ...(m.match && f.matches.length > 1 ? [{ label: "Match", value: MATCH[m.match] ?? humanize(m.match) }] : []),
              ...(m.reasons.length ? [{ label: "Why it matched", value: m.reasons.join(" ") }] : []),
            ]}
          />
        </Section>
      ))}
      {weaker.length > 0 && (
        <Section title={plural(weaker.length, "weaker match", "weaker matches")} fold>
          <ul className="divide-y">
            {weaker.map((m, i) => (
              <li key={m.id ?? i} className="py-2.5">
                <p>{m.title ?? m.product ?? "Recall notice"}</p>
                <p className="mt-0.5 text-sm text-ink-3">{[formatDate(m.recallDate), m.reasons.join(" ")].filter(Boolean).join(". ")}</p>
                {m.url && <SourceLink url={m.url} />}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {(f.outcome === "CONFIRMED" || f.outcome === "POSSIBLE") && f.matches.length === 0 && (
        <Section title="Recall notice"><p className="text-ink-2">Pricemend reported a match but this app couldn&apos;t read the notice from the response. It is in the full response below.</p></Section>
      )}
      {(f.remedy.length > 0 || f.storeReturn.length > 0) && (
        <Section title="Remedy and store return"><Facts items={[...f.remedy, ...f.storeReturn]} /></Section>
      )}
      {f.notCovered && <Section title="Not covered by this check" fold><p className="text-ink-2">{f.notCovered}</p></Section>}
    </>
  );
}

function DutyBody({ f }: { f: DutyFinding }) {
  const money = (n: number | null) => formatMoney(n, f.currency) ?? "Not calculated";
  const rows = [
    ...(f.regular ? [{ label: f.regular.label ?? "Regular duty", detail: f.regular.rateText, amount: f.regular.amount }] : []),
    ...f.additional.map((a) => ({ label: a.program ?? "Additional duty", detail: [a.ratePct !== null ? `${a.ratePct}%` : null, a.heading ? `heading ${a.heading}` : null].filter(Boolean).join(", ") || null, amount: a.amount })),
  ];
  return (
    <>
      <KeyFigures
        items={[
          { label: "Tariff code", value: f.htsCode ?? "Not stated" },
          { label: "Route", value: `${countryName(f.origin)} to ${countryName(f.destination)}` },
          { label: "Customs value", value: money(f.value) },
          { label: "Effective rate", value: f.effectiveRatePct !== null ? `${f.effectiveRatePct}%` : "Not stated" },
        ]}
      />
      <div className="border-t px-5 py-4 sm:px-6">
        <Explain question="Trade terms in plain English">
          <p><strong className="font-medium">Regular duty:</strong> the normal rate for this kind of product.</p>
          <p><strong className="font-medium">Trade agreement duty:</strong> a lower rate for goods that qualify under an agreement between the two countries. You need proof of where they were made.</p>
          <p><strong className="font-medium">Additional duties:</strong> extra tariffs on goods from certain countries or industries, added on top.</p>
          <p><strong className="font-medium">Effective rate:</strong> all the duties together, as a share of the customs value.</p>
          <p><strong className="font-medium">Merchandise processing and harbor fees:</strong> small US government charges for handling the shipment.</p>
          <p><strong className="font-medium">VAT:</strong> sales tax charged on import in the UK and the EU. A registered business can often reclaim it.</p>
        </Explain>
      </div>
      <Section title="How the estimate is made up">
        <table className="w-full text-left">
          <caption className="sr-only">Duty and fees returned by Pricemend</caption>
          <thead className="sr-only"><tr><th>Charge</th><th>Amount</th></tr></thead>
          <tbody className="divide-y">
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="py-2.5 pr-4">{r.label}{r.detail && <span className="block text-sm text-ink-3">{r.detail}</span>}</td>
                <td className="py-2.5 text-right align-top tabular-nums">{money(r.amount)}</td>
              </tr>
            ))}
            <tr className="font-semibold"><td className="py-2.5 pr-4">Total duty</td><td className="py-2.5 text-right tabular-nums">{money(f.totalDuty)}</td></tr>
            {f.fees.map((fee) => (
              <tr key={fee.label}><td className="py-2.5 pr-4">{fee.label}</td><td className="py-2.5 text-right tabular-nums">{money(fee.amount)}</td></tr>
            ))}
            {f.tax && (
              <tr>
                <td className="py-2.5 pr-4">{f.tax.name}<span className="block text-sm text-ink-3">{[f.tax.ratePct !== null ? `${f.tax.ratePct}%` : null, f.tax.note].filter(Boolean).join(". ")}</span></td>
                <td className="py-2.5 text-right align-top tabular-nums">{money(f.tax.amount)}</td>
              </tr>
            )}
            {f.totalWithTax !== null && <tr className="font-semibold"><td className="py-2.5 pr-4">Total with tax</td><td className="py-2.5 text-right tabular-nums">{money(f.totalWithTax)}</td></tr>}
            {f.totalWithFees !== null && <tr className="font-semibold"><td className="py-2.5 pr-4">Total with fees</td><td className="py-2.5 text-right tabular-nums">{money(f.totalWithFees)}</td></tr>}
          </tbody>
        </table>
      </Section>
      {f.choices.length > 0 && (
        <Section title="More specific codes">
          <p className="text-ink-2">Your code covers more than one. Pick the one that fits and estimate again.</p>
          <Facts items={f.choices.map((c) => ({ label: c.code, value: c.description }))} />
        </Section>
      )}
      {f.notIncluded.length > 0 && <Section title="Not included" fold><ul className="list-disc space-y-1 pl-5 text-ink-2 marker:text-ink-3">{f.notIncluded.map((n) => <li key={n}>{n}</li>)}</ul></Section>}
      {f.other.length > 0 && <Section title="Also returned by Pricemend" fold><Facts items={f.other} /></Section>}
      {f.missing.length > 0 && (
        <Section title="What could change this">
          <ul className="list-disc space-y-1 pl-5 text-ink-2 marker:text-ink-3">{f.missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </Section>
      )}
      {f.disclaimer && <Section title="From Pricemend" fold><p className="text-sm text-ink-2">{f.disclaimer}</p></Section>}
    </>
  );
}

const WATCH: Record<string, { text: string; tone: Tone }> = {
  quote_confirmed: { text: "Quote still on the page", tone: "good" },
  no_change_seen: { text: "No change seen", tone: "good" },
  changed_pending_review: { text: "Page changed, review pending", tone: "caution" },
  not_machine_readable: { text: "Can't be checked automatically", tone: "neutral" },
};

function PolicyBody({ f }: { f: PolicyFinding }) {
  if (f.outcome === "PARTIAL") return null;
  return (
    <>
      <Section title="Return window"><Facts items={f.window} /></Section>
      <Section title="Fees"><Facts items={f.fees} /></Section>
      <Section title="Conditions" fold><Facts items={f.rules} /></Section>
      {f.exclusions.length > 0 && (
        <Section title="Exclusions and special windows" fold>
          <ul className="list-disc space-y-1.5 pl-5 marker:text-ink-3">{f.exclusions.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </Section>
      )}
      <Section title="Price adjustment" fold><Facts items={f.adjustment} /><Exclusions items={f.adjustmentExclusions} /></Section>
      {f.notes && <Section title="Notes" fold><p className="max-w-[75ch] text-ink-2">{f.notes}</p></Section>}
      {f.sourceChecks.length > 0 && (
        <Section title="Is the source still current?" fold>
          <ul className="divide-y">
            {f.sourceChecks.map((s, i) => {
              const state = WATCH[s.status] ?? { text: humanize(s.status), tone: "neutral" as const };
              return (
                <li key={i} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2.5">
                  <span>{s.covers}</span>
                  <span className="flex flex-wrap items-center gap-x-4 text-sm text-ink-3"><Status tone={state.tone}>{state.text}</Status>{s.lastChecked && `Checked ${formatDate(s.lastChecked)}`}</span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </>
  );
}

function Body({ result }: { result: Extract<CheckResult, { status: "SUCCEEDED" }> }) {
  switch (result.check) {
    case "ELIGIBILITY": return <EligibilityBody f={result.finding} fetchedAt={result.fetchedAt} />;
    case "RECALL": return <RecallBody f={result.finding} />;
    case "DUTY": return <DutyBody f={result.finding} />;
    case "POLICY": return <PolicyBody f={result.finding} />;
  }
}

const plainState = (check: Check, result: CheckResult): { tone: Tone; headline: string; text: string } => {
  switch (result.status) {
    case "INSUFFICIENT_INPUT": return { tone: "neutral", headline: check === "RECALL" ? "Not enough product information" : "Not checked", text: result.message };
    case "FAILED": return { tone: "critical", headline: "This check failed", text: result.message };
    default: return { tone: "neutral", headline: "Result cleared", text: "Pricemend's terms allow records to be kept for 30 days. Run the check again for a current answer." };
  }
};

export function ResultPanel({ result, showLabel = true }: { result: CheckResult; showLabel?: boolean }) {
  const ok = result.status === "SUCCEEDED" ? result : null;
  const state = ok ? { tone: ok.finding.tone, headline: ok.finding.headline, text: ok.finding.explanation } : plainState(result.check, result);
  const confidence = ok && ok.check !== "RECALL" ? confidenceLabel(ok.finding.confidence) : null;
  return (
    <Panel id={result.check.toLowerCase()} aria-label={CHECK_LABELS[result.check]} data-outcome={ok ? ok.finding.outcome : result.status} className="scroll-mt-24">
      <div className={cn("rounded-t-lg px-5 py-5 sm:px-6", toneSoft[state.tone])}>
        {showLabel && <p className="mb-2 text-sm text-ink-2">{CHECK_LABELS[result.check]}</p>}
        <div className="flex items-start gap-3">
          <ToneIcon tone={state.tone} className="mt-1 size-5" />
          <div className="min-w-0">
            <h2 className="text-xl leading-snug font-semibold tracking-[-0.01em] break-words">{state.headline}</h2>
            <p className="mt-1 max-w-[70ch] text-ink-2">{state.text}</p>
          </div>
        </div>
      </div>
      {ok && (
        <>
          <Body result={ok} />
          <EvidenceList items={ok.finding.evidence} />
          <div className="border-t px-5 py-4 text-sm text-ink-3 sm:px-6">
            <p>From Pricemend, {formatDateTime(result.fetchedAt)}. {ok.check === "RECALL" ? "" : confidence ? `Confidence: ${confidence.toLowerCase()}.` : "Pricemend sent no confidence value."}</p>
            <details className="mt-2">
              <summary className="w-fit rounded-sm text-ink-2 hover:text-ink">Show full response</summary>
              <pre tabIndex={0} className="mt-3 max-h-96 overflow-auto rounded-md border bg-canvas p-4 text-xs leading-relaxed text-ink-2">{JSON.stringify(ok.raw, null, 2)}</pre>
            </details>
          </div>
        </>
      )}
    </Panel>
  );
}
