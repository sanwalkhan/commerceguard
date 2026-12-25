// Runtime schemas for the Pricemend responses this app reads.
//
// Pricemend's OpenAPI document describes requests in full but declares every
// success response as `{}`. These schemas come from:
//   [live]  a real response from https://pricemend.com/v1, read 24 December 2026
//   [docs]  an example or field list published on pricemend.com
// Every object is loose: unknown fields pass through and nothing is defaulted.
// Pricemend documents null as "unknown, never free and never a default", so
// null has to survive all the way to the interface.
import { z } from "zod";

const str = z.string().nullish();
const num = z.number().nullish();
const bool = z.boolean().nullish();
const quoted = z.looseObject({ name: str, quote: str });

export const holidayExtensionSchema = z.looseObject({
  status: str,
  extended_deadline: str,
  purchase_from: str,
  purchase_to: str,
  restocking_fee: str,
  return_shipping_fee: str,
  source_url: str,
  read_on: str,
});

/**
 * GET /v1/eligibility [live]
 * `eligible`, `deadline`, `expired` and `window_days` describe the recommended
 * remedy. Where a store has its own price-match window (Target: 14 days, against
 * 90 to return) they are about the price match, not the return.
 */
export const eligibilitySchema = z.looseObject({
  store: z.string(),
  name: str,
  country: str,
  currency: str,
  purchased: str,
  channel: str,
  item_category: str,
  condition: str,
  member_tier: str,
  applies: bool,
  eligible: bool,
  deadline: str,
  days_left: num,
  expired: bool,
  window_days: num,
  window_source: str,
  remedies: z.array(z.string()).nullish(),
  remedy: str,
  action: str,
  fees: z.looseObject({ restocking_fee: str, return_shipping_fee: str, fee_notes: str }).nullish(),
  receipt_rule: str,
  opened_condition: str,
  online_vs_instore: str,
  price_adjustment: z
    .looseObject({
      adjusts: bool,
      window_days: num,
      matching_rules: str,
      competitor_match: z.unknown().optional(),
      exclusions: z.array(quoted).nullish(),
    })
    .nullish(),
  holiday_extension: holidayExtensionSchema.nullish(),
  season: z.looseObject({ purchase_from: str, purchase_to: str, claim_by: str, quote: str, source: str }).nullish(),
  source: z.looseObject({ sources: z.array(z.string()).nullish(), confidence: str, reviewed: str }).nullish(),
  note: str,
});
export type EligibilityResponse = z.infer<typeof eligibilitySchema>;

/** GET /v1/retailers/{id} [live] */
export const retailerSchema = z.looseObject({
  id: z.string(),
  name: str,
  country: str,
  currency: str,
  remedy: str,
  window_days: num,
  window_source: str,
  window_anchor: str,
  no_deadline: bool,
  restocking_fee: str,
  return_shipping_fee: str,
  fee_notes: str,
  member_window_days: num,
  member_tier: str,
  receipt_rule: str,
  opened_condition: str,
  online_vs_instore: str,
  excludes_final_sale: bool,
  summary: str,
  exclusions: z.array(z.string()).nullish(),
  notes: str,
  confidence: str,
  quote: str,
  sources: z.array(z.string()).nullish(),
  reviewed: str,
  price_adjustment_quote: str,
  price_adjustment_days: num,
  price_adjustment_url: str,
  price_adjustment_rules: str,
  price_adjustment_read_on: str,
  price_adjustment_excludes: z.array(quoted).nullish(),
  holiday_extension: holidayExtensionSchema.nullish(),
  /** Present only for stores that publish a window per category. */
  categories_available: z.array(z.unknown()).nullish(),
  stated_by_retailer: z.array(z.string()).nullish(),
  source_watch: z
    .looseObject({
      pages: z.array(z.looseObject({ covers: str, url: str, status: str, last_checked: str, page_changed_on: str })).nullish(),
      meaning: str,
    })
    .nullish(),
});
export type RetailerResponse = z.infer<typeof retailerSchema>;

/** GET /v1/search [live] */
export const retailerSearchSchema = z.looseObject({
  matches: z.array(z.looseObject({ id: z.string(), name: z.string(), country: str })),
});

/** GET /v1/hts/search [live] */
export const htsSearchSchema = z.looseObject({
  results: z.array(
    z.looseObject({ hts_code: z.string(), description: str, full_description: str, general_rate: str, score: num }),
  ),
  hts_revision: str,
});

/** One recall, as listed by GET /v1/recalls/latest [live] */
export const recallEntrySchema = z.looseObject({
  id: str,
  source: str,
  number: str,
  recall_date: str,
  title: str,
  product: str,
  firms: z.array(z.string()).nullish(),
  hazards: z.array(z.string()).nullish(),
  remedies: z.array(z.string()).nullish(),
  units: z.union([z.string(), z.number()]).nullish(),
  url: str,
  classification: str,
  source_name: str,
  page: str,
  // Added by POST /v1/recalls/check.
  confidence: str,
  reasons: z.array(z.string()).nullish(),
  models: z.array(z.string()).nullish(),
  sold_at: z.array(z.string()).nullish(),
  consumer_contact: str,
});
export type RecallEntry = z.infer<typeof recallEntrySchema>;

/**
 * POST /v1/recalls/check [live, except store_return which is docs]
 * The matching notices are in `recalls`, which Pricemend does not document, so
 * interpret/recall.ts still finds the list by its contents if that name changes.
 */
export const recallCheckSchema = z
  .looseObject({
    recalled: bool,
    best_match: str,
    resale: z.looseObject({ verdict: str, why: str, law: str }).nullish(),
    remedy: z.unknown().optional(),
    store_return: z.looseObject({ deadline: str, days_left: num }).nullish(),
    coverage: z.looseObject({ not_covered: str }).nullish(),
  })
  .refine((r) => r.recalled != null || r.best_match != null || r.resale?.verdict != null, {
    message: "no recognised recall verdict",
  });
/**
 * POST /v1/recalls/check/batch. Pricemend publishes the request but not the
 * answer, so interpret/stock.ts finds one result per product by its contents.
 */
export const recallBatchSchema = z.union([z.array(z.unknown()), z.looseObject({})]);

export type RecallCheckResponse = z.infer<typeof recallCheckSchema>;

/**
 * POST /v1/tariff/duty [live]
 * Two shapes. The US answer has `regular_duty`, `fees` and `total_with_fees`.
 * The UK and EU answer has `duty`, `import_tax`, `total_with_tax`, and `choices`
 * when the code covers more than one national code. Both have `complete` and
 * `needs`. Anything else is listed under the name Pricemend returned.
 */
export const dutySchema = z
  .looseObject({
    hts_code: str,
    regular_duty: z.looseObject({ rate_text: str, amount: num }).nullish(),
    additional: z.array(z.looseObject({ heading: str, program: str, rate_pct: num, amount: num })).nullish(),
    total_duty: num,
    effective_rate_pct: num,
    fees: z.record(z.string(), z.unknown()).nullish(),
    total_with_fees: num,
    hts_revision: str,
    // "preferential: Viet Nam" when a trade agreement rate was used.
    duty: z.looseObject({ kind: str, rate_text: str, amount: num }).nullish(),
    matched_on: str,
    import_tax: z.looseObject({ name: str, rate_pct: num, amount: num, note: str }).nullish(),
    total_with_tax: num,
    commodity_code: str,
    currency: str,
    choices: z.array(z.looseObject({ code: str, description: str })).nullish(),
    complete: bool,
    needs: z.array(z.string()).nullish(),
    not_included: z.array(z.string()).nullish(),
    disclaimer: str,
    data_built: str,
    source: str,
  })
  .refine((r) => Object.keys(r).length > 0, { message: "empty duty response" });
export type DutyResponse = z.infer<typeof dutySchema>;

/** GET /v1/recalls/status [live] */
export const recallStatusSchema = z.looseObject({
  records: z.record(z.string(), z.number().nullable()).nullish(),
  synced: z.record(z.string(), z.string().nullable()).nullish(),
  not_covered: str,
});

/** GET /v1/tariff/status [live] */
export const tariffStatusSchema = z.looseObject({ hts_revision: str, data_built: str, lines: num, rules_in_force: num, source: str });

/** GET /v1/usage. Needs a key; described only as plan, calls used and quota left. */
export const usageSchema = z.looseObject({});
