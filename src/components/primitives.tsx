import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { Tone } from "@/lib/views";
import { cn } from "@/lib/utils";

export function PageHeader({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-[1.375rem] leading-tight font-semibold tracking-[-0.01em] break-words">{title}</h1>
        {children && <p className="mt-1.5 max-w-[68ch] text-ink-2">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-lg border bg-panel", className)} {...props} />;
}

export const toneText: Record<Tone, string> = { good: "text-good", caution: "text-caution", critical: "text-critical", neutral: "text-ink-3" };
const toneIcon = { good: CircleCheck, caution: TriangleAlert, critical: CircleAlert, neutral: Info };

export function ToneIcon({ tone, className }: { tone: Tone; className?: string }) {
  const Icon = toneIcon[tone];
  return <Icon aria-hidden className={cn("size-4 shrink-0", toneText[tone], className)} />;
}

/** Status is always icon and words, never colour alone. */
export function Status({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-ink">
      <ToneIcon tone={tone} />
      {children}
    </span>
  );
}

export function EmptyState({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="px-6 py-10">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1.5 max-w-[56ch] text-ink-2">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Notice({ tone, title, children }: { tone: Tone; title?: string; children: React.ReactNode }) {
  return (
    <div role={tone === "critical" ? "alert" : undefined} className="flex gap-3 rounded-lg border bg-panel px-4 py-3 text-sm">
      <ToneIcon tone={tone} className="mt-0.5" />
      <div className="min-w-0 break-words text-ink-2">
        {title && <p className="font-medium text-ink">{title}</p>}
        {children}
      </div>
    </div>
  );
}
