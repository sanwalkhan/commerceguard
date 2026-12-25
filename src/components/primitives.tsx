import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { Tone } from "@/lib/views";
import { cn } from "@/lib/utils";

export function PageHeader({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4 sm:mb-8">
      <div className="min-w-0">
        <h1 className="text-2xl leading-tight font-semibold tracking-[-0.015em] break-words sm:text-[1.75rem]">{title}</h1>
        {children && <p className="mt-2 max-w-[68ch] text-ink-2">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-lg border bg-panel shadow-panel", className)} {...props} />;
}

export function PanelHeading({ id, title, children }: { id?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-5 py-3.5">
      <h2 id={id} className="font-semibold">{title}</h2>
      {children}
    </div>
  );
}

export const toneText: Record<Tone, string> = { good: "text-good", caution: "text-caution", critical: "text-critical", neutral: "text-ink-3" };
export const toneSoft: Record<Tone, string> = { good: "bg-good-soft", caution: "bg-caution-soft", critical: "bg-critical-soft", neutral: "bg-raised" };
const toneIcon = { good: CircleCheck, caution: TriangleAlert, critical: CircleAlert, neutral: Info };

export function ToneIcon({ tone, className }: { tone: Tone; className?: string }) {
  const Icon = toneIcon[tone];
  return <Icon aria-hidden className={cn("size-4 shrink-0", toneText[tone], className)} />;
}

/** Status is always icon and words, never colour alone. */
export function Status({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-start gap-1.5 text-sm text-ink">
      <ToneIcon tone={tone} className="mt-0.5" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** The same, as a filled label for lists that are scanned. */
export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-[0.8125rem] text-ink", toneSoft[tone])}>
      <ToneIcon tone={tone} className="size-3.5" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

export function EmptyState({ title, children, action, icon: Icon }: { title: string; children: React.ReactNode; action?: React.ReactNode; icon?: LucideIcon }) {
  return (
    <div className="px-6 py-10 sm:px-8">
      {Icon && <span className="mb-4 flex size-10 items-center justify-center rounded-lg bg-accent-soft text-accent"><Icon aria-hidden className="size-5" /></span>}
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1.5 max-w-[56ch] text-ink-2">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone, title, children }: { tone: Tone; title?: string; children: React.ReactNode }) {
  return (
    <div role={tone === "critical" ? "alert" : undefined} className={cn("flex gap-3 rounded-lg px-4 py-3 text-sm", toneSoft[tone])}>
      <ToneIcon tone={tone} className="mt-0.5" />
      <div className="min-w-0 break-words text-ink">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/** Plain-English help that opens in place, so it can never fall off a small screen. */
export function Explain({ question, children }: { question: string; children: React.ReactNode }) {
  return (
    <details className="group text-sm">
      <summary className="inline-flex w-fit items-center gap-1.5 rounded-sm text-link hover:underline [&::-webkit-details-marker]:hidden"><Info aria-hidden className="size-3.5" />{question}</summary>
      <div className="mt-1.5 max-w-[65ch] space-y-1.5 text-ink-2">{children}</div>
    </details>
  );
}
