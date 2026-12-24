"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, LoaderCircle } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import type { MessageView } from "@/lib/assistant";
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
                <span className="min-w-0 break-words">{humanize(t.name)}: {Object.entries(t.args).map(([k, v]) => `${humanize(k).toLowerCase()} ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ") || "no details"}{t.ok ? "" : " (failed)"}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function AssistantChat({ conversationId, initial, enabled }: { conversationId?: string; initial: MessageView[]; enabled: boolean }) {
  const router = useRouter();
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (messages.length || pending) end.current?.scrollIntoView({ block: "end" }); }, [messages, pending]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || pending) return;
    setPending(message);
    setProblem(null);
    setDraft("");
    try {
      const result = await api<{ conversationId: string; messages: MessageView[] }>("/api/assistant", { body: { message, conversationId } });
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
    <div className="flex min-h-[calc(100dvh-13rem)] flex-col">
      <div className="flex-1 space-y-8 pb-8" aria-live="polite">
        {messages.length === 0 && !pending && (
          <div>
            <p className="mb-3 text-sm text-ink-3">Try one of these</p>
            <ul className="divide-y rounded-lg border bg-panel">
              {EXAMPLES.map((q) => (
                <li key={q}><button type="button" disabled={!enabled} onClick={() => send(q)} className="w-full px-4 py-3 text-left hover:bg-raised disabled:cursor-not-allowed disabled:opacity-60">{q}</button></li>
              ))}
            </ul>
          </div>
        )}
        {messages.map((m) => m.role === "USER" ? (
          <p key={m.id} className="ml-auto w-fit max-w-[85%] rounded-lg bg-raised px-4 py-2.5 whitespace-pre-wrap">{m.content}</p>
        ) : (
          <article key={m.id} aria-label="Assistant answer" data-kind={m.answer?.kind}><Answer message={m} /></article>
        ))}
        {pending && (
          <>
            <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-raised px-4 py-2.5 whitespace-pre-wrap">{pending}</p>
            <p className="flex items-center gap-2 text-ink-3"><LoaderCircle aria-hidden className="size-4 animate-spin" />Looking this up with Pricemend</p>
          </>
        )}
        <div ref={end} className="scroll-mb-40" />
      </div>
      <div className="sticky bottom-0 bg-canvas pt-2 pb-5">
        {problem && <div className="mb-3"><Notice tone="critical">{problem}</Notice></div>}
        <form onSubmit={(e) => { e.preventDefault(); void send(draft); }} className="flex items-end gap-2 rounded-lg border border-line-strong bg-panel p-2 has-[textarea:focus-visible]:border-link">
          <label htmlFor="question" className="sr-only">Your question</label>
          <textarea
            id="question"
            rows={1}
            maxLength={2000}
            disabled={!enabled}
            value={draft}
            placeholder="Ask about a return, recall, policy or duty"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(draft); } }}
            className={cn("field-sizing-content max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 placeholder:text-ink-3 focus-visible:outline-none!")}
          />
          <Button type="submit" size="icon" aria-label="Ask" disabled={!enabled || !draft.trim() || pending !== null}><ArrowUp /></Button>
        </form>
        <p className="mt-2 text-[0.8125rem] text-ink-3">Facts come from Pricemend. The wording is written by AI, so check the source before you act.</p>
      </div>
    </div>
  );
}
