import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const control =
  "h-10 w-full min-w-0 rounded-md border border-control bg-panel px-3 text-base text-ink transition-colors placeholder:text-ink-3 hover:border-ink-2 aria-invalid:border-critical disabled:opacity-60 sm:text-sm pointer-coarse:h-11";

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(control, className)} {...props} />;
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <span className="relative block">
      <select className={cn(control, "appearance-none pr-9", className)} {...props} />
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-3" />
    </span>
  );
}

type FieldProps = {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  className?: string;
  children: React.ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>;
};

/** Ties label, hint and error to the control for screen readers. */
export function Field({ id, label, hint, error, optional, className, children }: FieldProps) {
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-medium text-ink">
        {label}
        {optional && <span className="font-normal text-ink-3">Optional</span>}
      </label>
      {React.cloneElement(children, { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error && <p id={`${id}-error`} className="mt-1.5 text-[0.8125rem] text-critical">{error}</p>}
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-[0.8125rem] text-ink-3">{hint}</p>}
    </div>
  );
}
