import { z } from "zod";
import { DESTINATIONS } from "./countries";

export const CHECKS = ["ELIGIBILITY", "RECALL", "DUTY", "POLICY"] as const;
export type Check = (typeof CHECKS)[number];

export const CHECK_LABELS: Record<Check, string> = {
  ELIGIBILITY: "Return eligibility",
  RECALL: "Recalls",
  DUTY: "Import duty",
  POLICY: "Retailer policy",
};

/** The only conditions Pricemend accepts. Anything else is refused. */
export const CONDITIONS = ["unopened", "opened", "used"] as const;

export const MODES = ["ocean", "air", "truck", "rail", "mail", "express"] as const;

/** Trims, collapses whitespace, drops control characters, and treats blank as absent. */
const text = (max: number, label: string) =>
  z.preprocess(
    (v) => {
      if (typeof v !== "string") return v ?? undefined;
      const clean = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
      return clean === "" ? undefined : clean;
    },
    z.string().max(max, `${label} must be ${max} characters or fewer`).optional(),
  );

/**
 * GS1 check digit. Used for a hint, never to reject: Pricemend's own documented
 * example barcode (012914601040) fails it, and recall notices are matched on the
 * number as printed.
 */
export function hasValidCheckDigit(gtin: string): boolean {
  const digits = [...gtin].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((total, d, i) => total + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

const upc = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[\s-]/g, "") || undefined : (v ?? undefined)),
  z
    .string()
    .regex(/^(\d{8}|\d{12,14})$/, "A barcode number has 8, 12, 13 or 14 digits")
    .optional(),
);

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const purchaseDate = z.preprocess(
  (v) => v || undefined,
  z
    .string()
    .refine(isCalendarDate, "Enter the purchase date as YYYY-MM-DD")
    // A day of slack covers time zones ahead of the server.
    .refine((v) => Date.parse(v) <= Date.now() + 86_400_000, "The purchase date is in the future")
    .refine((v) => v >= "2000-01-01", "The purchase date is too far back")
    .optional(),
);

const htsCode = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() || undefined : (v ?? undefined)),
  z
    .string()
    .regex(/^\d{4}\.?\d{2}(\.?\d{2}){0,2}$/, "A tariff code has 6, 8 or 10 digits, such as 8518.30.20.00")
    .optional(),
);

const positive = (max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.coerce.number(`${label} must be a number`).positive(`${label} must be more than zero`).max(max, `${label} is too large`).optional(),
  );

export const investigationInputSchema = z.object({
  productName: text(200, "Product name"),
  brand: text(80, "Brand"),
  upc,
  model: text(80, "Model number"),
  /** Lot, batch or date code. Food recalls often cover only some lots. */
  lot: text(60, "Lot code"),
  category: text(80, "Category"),
  condition: z.preprocess((v) => v || undefined, z.enum(CONDITIONS, "Choose unopened, opened or used").optional()),
  retailerId: z.preprocess((v) => v || undefined, z.string().regex(/^[a-z0-9_]{2,80}$/, "Choose a retailer from the list").optional()),
  retailerName: text(120, "Retailer"),
  purchaseDate,
  channel: z.enum(["online", "in_store"]).default("online"),
  /**
   * Yes or no, never free text: Pricemend treats any text at all as a paid
   * member and lengthens the window ("nonsense" gave 60 days instead of 15).
   */
  member: z.boolean().default(false),
  origin: z.preprocess((v) => (typeof v === "string" ? v.toUpperCase() || undefined : (v ?? undefined)), z.string().regex(/^[A-Z]{2}$/, "Choose a country of origin").optional()),
  destination: z.enum(DESTINATIONS, "Pricemend computes duty into the US, the UK and EU countries").default("US"),
  htsCode,
  customsValue: positive(1e10, "Customs value"),
  quantity: positive(1e9, "Quantity"),
  unit: text(20, "Unit"),
  entryDate: z.preprocess((v) => v || undefined, z.string().refine(isCalendarDate, "Enter the entry date as YYYY-MM-DD").optional()),
  mode: z.enum(MODES).default("ocean"),
  claimPreference: z.boolean().default(false),
});
export type InvestigationInput = z.infer<typeof investigationInputSchema>;

/** Reads a saved request, dropping answers that earlier versions allowed and Pricemend refuses. */
export function parseStoredInput(stored: unknown): InvestigationInput {
  const { condition, memberTier, ...rest } = (stored ?? {}) as Record<string, unknown>;
  const known = (CONDITIONS as readonly unknown[]).includes(condition);
  return investigationInputSchema.parse({ member: Boolean(memberTier), ...rest, ...(known ? { condition } : {}) });
}

export const createInvestigationSchema = z.object({
  idempotencyKey: z.uuid(),
  checks: z
    .array(z.enum(CHECKS))
    .min(1, "Choose at least one check")
    .transform((checks) => CHECKS.filter((c) => checks.includes(c))),
  input: investigationInputSchema,
});

/** What a check still needs before it is worth a Pricemend call. Empty means ready. */
export function missingFor(check: Check, input: InvestigationInput): string[] {
  switch (check) {
    case "ELIGIBILITY":
      return [!input.retailerId && "retailer", !input.purchaseDate && "purchase date"].filter((v) => v !== false);
    case "RECALL":
      return input.upc || input.model || input.productName ? [] : ["a barcode, a model number or a product name"];
    case "DUTY":
      return [!input.htsCode && "tariff code", !input.origin && "country of origin", !input.customsValue && "customs value"].filter((v) => v !== false);
    case "POLICY":
      return input.retailerId ? [] : ["retailer"];
  }
}

/** "a, b and c" */
export function listWords(words: string[]): string {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
