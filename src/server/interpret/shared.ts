import { humanize, safeUrl } from "@/lib/format";
import type { Evidence, Fact } from "@/lib/views";

export const evidence = (e: Partial<Evidence> & { claim: string }): Evidence => ({
  quote: null,
  sourceName: null,
  confidence: null,
  readOn: null,
  ...e,
  url: safeUrl(e.url),
});

/** Null stays null: the interface shows it as "Not stated". */
export const fact = (label: string, value: string | number | null | undefined): Fact => ({
  label,
  value: value === null || value === undefined || value === "" ? null : String(value),
});

export const strings = (value: unknown): string[] =>
  typeof value === "string" ? [value] : Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

/** Flattens simple leftover fields to label and text. Skips what cannot be shown plainly. */
export function leftoverFacts(source: Record<string, unknown>, handled: readonly string[]): Fact[] {
  const show = (value: unknown): string | null => {
    if (typeof value === "string") return value || null;
    if (typeof value === "number") return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
    if (typeof value === "boolean") return value ? "Yes" : "No";
    return null;
  };
  const walk = (value: unknown, label: string, depth: number): Fact[] => {
    const plain = show(value);
    if (plain !== null) return [{ label, value: plain }];
    if (depth >= 3 || value === null || typeof value !== "object") return [];
    if (Array.isArray(value)) {
      const simple = value.map(show);
      if (simple.length && simple.every((v) => v !== null)) return [{ label, value: simple.join("; ") }];
      return value.flatMap((v, i) => walk(v, value.length > 1 ? `${label} ${i + 1}` : label, depth + 1));
    }
    return Object.entries(value).flatMap(([k, v]) => walk(v, `${label}: ${humanize(k).toLowerCase()}`, depth + 1));
  };
  return Object.entries(source)
    .filter(([key]) => !handled.includes(key))
    .flatMap(([key, value]) => walk(value, humanize(key), 0));
}
