"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, Check, Copy, LoaderCircle, RotateCcw, ScanSearch } from "lucide-react";
import { messageOf, stream } from "@/lib/api";
import type { AssistantEvent, MessageView } from "@/lib/assistant";
import { formatDate, hostOf, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";
import { confidenceLabel, Facts, Quote } from "./findings";
import { Notice, Status, ToneIcon } from "./primitives";
import { Button } from "./ui/button";

const EXAMPLES = [
  "Can I return headphones I bought at Best Buy on November 1?",
  "What fees apply if I return a camera to Best Buy?",
  "Has the CLAM Outdoors hand warmer OCH01 been recalled?",
  "What duty applies to $12,000 of cotton T-shirts made in Vietnam, code 6109.10.00.04?",
];

/** What each lookup is, in the reader's words. */
const TOOL: Record<string, string> = {
  find_store: "Finding the store",
  store_policy: "Reading the store's policy",
  return_deadline: "Working out the return date",
  eligibility: "Checking return eligibility",
  price_adjustment_rules: "Reading the price adjustment rules",
  statutory_rights: "Checking legal return rights",
  check_recall: "Looking for recalls",
  lookup_hts_code: "Looking up the tariff code",
  search_hts_codes: "Searching for a tariff code",
  import_duty: "Estimating import duty",
  import_check: "Checking the import",
  landed_return_cost: "Working out the cost of returning it",
  coverage: "Checking what the data covers",
};

const RECALL = {
  confirmed: { tone: "critical", text: "Confirmed recall match" },
  possible: { tone: "caution", text: "Possible recall match, not confirmed" },
  none_found: { tone: "neutral", text: "No matching recall found. That is not proof of safety." },
} as const;

function Answer({ message }: { message: MessageView }) {
  const { answer } = message;
  if (message.cleared) return <p className="text-ink-3">This answer was cleared. Pricemend&apos;s terms allow its data to be kept for 30 days. Ask again for a current one.</p>;
  const recall = answer && answer.recallMatch !== "not_applicable" ? RECALL[answer.recallMatch] : null;
  return (
    <div className="space-y-4">
      {answer?.withheld && <Status tone="caution">Answer withheld</Status>}
      {recall && <Status tone={recall.tone}>{recall.text}</Status>}
      <p className="max-w-[70ch] leading-relaxed whitespace-pre-wrap">{message.content}</p>
      {answer?.cards && answer.cards.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm text-ink-3">From the lookup, not written by AI</p>
          {answer.cards.map((c, i) => (
            <section key={i} aria-label={c.headline} className="rounded-lg border bg-panel px-4 py-3">
              <p className="text-sm text-ink-3">{c.title}</p>
              <p className="flex items-start gap-2 font-medium"><ToneIcon tone={c.tone} className="mt-1" />{c.headline}</p>
              <Facts items={c.facts} className="mt-1 text-sm" />
            </section>
          ))}
        </div>
      )}
      {answer && answer.missing.length > 0 && (
        <div>
          <p className="text-sm text-ink-3">Still needed</p>
          <ul className="mt-1 list-disc pl-5 marker:text-ink-3">{answer.missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {answer && answer.sources.length > 0 && (
        <div className="border-t pt-3">
          <p className="text-sm text-ink-3">{answer.cited === false ? "Links from the lookup" : "Sources"}</p>
          <ul className="mt-2 space-y-3">
            {answer.sources.map((s) => (
              <li key={s.url} className="text-sm">
                {s.quote && <Quote>{s.quote}</Quote>}
                <span className="flex flex-wrap gap-x-4 gap-y-0.5">
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="rounded-sm text-link hover:underline">{hostOf(s.url)}<span className="sr-only"> (opens in a new tab)</span></a>
                  {s.readOn && <span className="text-ink-3">Dated {formatDate(s.readOn)}</span>}
                  {s.confidence && <span className="text-ink-3">{confidenceLabel(s.confidence)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {message.tools.length > 0 && (
        <details className="text-sm text-ink-3">
          <summary className="w-fit rounded-sm hover:text-ink">{message.tools.length === 1 ? "1 Pricemend lookup" : `${message.tools.length} Pricemend lookups`}</summary>
          <ul className="mt-2 space-y-1.5">
            {message.tools.map((t, i) => (
              <li key={i} className="flex gap-2">
                <ToneIcon tone={t.ok ? "good" : "critical"} className="mt-0.5" />
                <span className="min-w-0 break-words">{TOOL[t.name] ?? humanize(t.name)}: {Object.entries(t.args).map(([k, v]) => `${humanize(k).toLowerCase()} ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ") || "no details"}{t.ok ? "" : " (failed)"}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Avatar() {
  return <span aria-hidden className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent"><ScanSearch className="size-4" /></span>;
}

function CopyAnswer({ message }: { message: MessageView }) {
  const [copied, setCopied] = useState(false);
  if (message.cleared) return null;
  const links = message.answer?.sources.map((s) => s.url) ?? [];
  return (
    <Button
      size="sm"
      variant="ghost"
      className="-ml-3"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText([message.content, ...(links.length ? ["", "Sources:", ...links] : [])].join("\n"));
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch { /* the browser refused; the text can still be selected */ }
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}{copied ? "Copied" : "Copy answer"}
    </Button>
  );
}

/** Each line is a step the server has reported, not a timer. */
function Working({ events }: { events: AssistantEvent[] }) {
  const tools = [...new Map(events.filter((e) => e.type === "tool").map((e) => [e.id, e])).values()];
  const last = events.at(-1);
  const now = !last || last.type === "thinking" ? (tools.length ? "Reading the results" : "Deciding what to look up") : last.type === "checking" ? "Checking the answer against the data" : null;
  return (
    <ul className="space-y-2 pt-1 text-sm text-ink-2">
      {tools.map((t) => (
        <li key={t.id} className="flex items-center gap-2">
          {t.state === "running" ? <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin text-accent" /> : <ToneIcon tone={t.state === "ok" ? "good" : "caution"} />}
          {TOOL[t.name] ?? humanize(t.name)}{t.state === "failed" && ": no answer"}
        </li>
      ))}
      {now && <li className="flex items-center gap-2"><LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin text-accent" />{now}</li>}
    </ul>
  );
}

export function AssistantChat({ conversationId, initial, enabled }: { conversationId?: string; initial: MessageView[]; enabled: boolean }) {
  const router = useRouter();
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [events, setEvents] = useState<AssistantEvent[]>([]);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (messages.length || pending) end.current?.scrollIntoView({ block: "end" }); }, [messages, pending, events.length]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || pending) return;
    setPending(message);
    setEvents([]);
    setProblem(null);
    setDraft("");
    try {
      const result = await stream<{ conversationId: string; messages: MessageView[] }, AssistantEvent>("/api/assistant", { message, conversationId }, (e) => setEvents((all) => [...all, e]));
      setMessages((m) => [...m, ...result.messages]);
      if (conversationId) router.refresh();
      else router.replace(`/assistant?c=${result.conversationId}`);
    } catch (error) {
      setProblem(messageOf(error));
      setDraft(message);
    }
    setPending(null);
  }

  return (
    <div className="flex min-h-[calc(100dvh-16rem)] min-w-0 flex-col">
      <div className="flex-1 space-y-8 pb-8" aria-live="polite">
        {messages.length === 0 && !pending && (
          <div>
            <h2 className="mb-3 text-lg font-semibold">What would you like to know?</h2>
            <ul className="grid gap-2 md:grid-cols-2">
              {EXAMPLES.map((q) => (
                <li key={q}><button type="button" disabled={!enabled} onClick={() => send(q)} className="h-full w-full rounded-lg border bg-panel px-4 py-3 text-left shadow-panel transition-colors hover:border-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-60">{q}</button></li>
              ))}
            </ul>
          </div>
        )}
        {messages.map((m) => m.role === "USER" ? (
          <p key={m.id} className="ml-auto w-fit max-w-[85%] rounded-lg bg-accent-soft px-4 py-2.5 break-words whitespace-pre-wrap">{m.content}</p>
        ) : (
          <article key={m.id} aria-label="Assistant answer" data-kind={m.answer?.kind} className="flex gap-3"><Avatar /><div className="min-w-0 flex-1"><Answer message={m} /><div className="mt-2"><CopyAnswer message={m} /></div></div></article>
        ))}
        {pending && (
          <>
            <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-accent-soft px-4 py-2.5 break-words whitespace-pre-wrap">{pending}</p>
            <div className="flex gap-3"><Avatar /><Working events={events} /></div>
          </>
        )}
        <div ref={end} className="scroll-mb-40" />
      </div>
      <div className="sticky bottom-0 bg-canvas pt-2 pb-5">
        {problem && <div className="mb-3 space-y-2"><Notice tone="critical">{problem}</Notice>{draft.trim() && <Button size="sm" variant="secondary" onClick={() => send(draft)}><RotateCcw aria-hidden />Try again</Button>}</div>}
        <form onSubmit={(e) => { e.preventDefault(); void send(draft); }} className="flex items-end gap-2 rounded-lg border border-control bg-panel p-2 shadow-panel has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-link">
          <label htmlFor="question" className="sr-only">Your question</label>
          <textarea
            id="question"
            data-ring="parent"
            rows={1}
            maxLength={2000}
            disabled={!enabled}
            value={draft}
            placeholder="Ask about a return, recall, policy or duty"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(draft); } }}
            className={cn("field-sizing-content max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-base sm:text-[0.9375rem] placeholder:text-ink-3 focus-visible:outline-none!")}
          />
          <Button type="submit" size="icon" aria-label="Ask" disabled={!enabled || !draft.trim() || pending !== null}><ArrowUp /></Button>
        </form>
        <p className="mt-2 text-sm text-ink-3">Facts come from Pricemend. The wording is written by AI, so check the source before you act.</p>
      </div>
    </div>
  );
}
