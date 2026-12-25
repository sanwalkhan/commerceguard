// INVENTED DATA in the shape of Pricemend's responses.
//
// "Northline" is not a real store. Pricemend's terms do not allow its records to
// be redistributed, so no real record is committed here. Field names and types
// match responses returned by the live API on 24 December 2026.

export const eligibility = {
  store: "northline_us", name: "Northline", country: "US", currency: "USD", purchased: "2026-12-01", channel: "online",
  item_category: null, condition: null, member_tier: null,
  applies: true, eligible: true, deadline: "2027-01-20", days_left: 27, expired: false, window_days: 21, window_source: "season",
  remedies: ["return", "price_adjustment"], remedy: "adjust", action: "Ask the store to refund the difference.",
  fees: { restocking_fee: "12% on opened cameras", return_shipping_fee: null, fee_notes: "None if unopened." },
  receipt_rule: "Receipt or order number", opened_condition: "Like new, with all parts", online_vs_instore: "Either way, at any store",
  price_adjustment: { adjusts: true, window_days: null, matching_rules: "Matches Northline's own lower price", competitor_match: null, exclusions: [{ name: "Clearance", quote: "Clearance items are not eligible." }] },
  holiday_extension: { status: "extended", extended_deadline: "2027-01-20", purchase_from: "2026-11-01", purchase_to: "2026-12-31", restocking_fee: null, return_shipping_fee: null, source_url: "https://northline.example/returns", read_on: "2026-12-10" },
  season: { purchase_from: "2026-11-01", purchase_to: "2026-12-31", claim_by: "2027-01-20", replaces_window: false, quote: "Holiday purchases may be returned through January 20, 2027.", source: "https://northline.example/holiday" },
  source: { sources: ["https://northline.example/return-policy"], confidence: "confirmed", reviewed: "2026-12-05" },
  note: null,
};

export const retailer = {
  id: "northline_us", name: "Northline", country: "US", currency: "USD", remedy: "adjust", window_days: 21, window_source: "retailer", no_deadline: false, window_anchor: null,
  restocking_fee: "12% on opened cameras", return_shipping_fee: null, fee_notes: "None if unopened.", member_window_days: 45, member_tier: "Northline Plus",
  receipt_rule: "Receipt or order number", opened_condition: "Like new, with all parts", online_vs_instore: "Either way, at any store", excludes_final_sale: true,
  summary: "Most items can go back within 21 days.", exclusions: ["Final sale items", "Opened software"], notes: null, confidence: "confirmed",
  quote: "You have 21 days to return most items.", sources: ["https://northline.example/return-policy"], reviewed: "2026-12-05",
  price_adjustment_quote: "If our price drops, we will match it on request.", price_adjustment_days: null, price_adjustment_url: "https://northline.example/price-match", price_adjustment_rules: "Own price only", price_adjustment_read_on: "2026-12-06",
  price_adjustment_excludes: [{ name: "Clearance", quote: "Clearance items are not eligible." }], holiday_extension: eligibility.holiday_extension, stated_by_retailer: ["window_days", "restocking_fee"],
  source_watch: { pages: [{ covers: "return_policy", url: "https://northline.example/return-policy", status: "quote_confirmed", last_checked: "2026-12-20", page_changed_on: null }], meaning: "" },
};

export const search = { query: "north", matches: [{ id: "northline_us", name: "Northline", country: "US", supported_in_app: true }, { id: "northline_ca", name: "Northline Canada", country: "CA", supported_in_app: true }] };

export const htsSearch = {
  query: "headphones", hts_revision: "Revision 24 (2026)",
  results: [{ hts_code: "8518.30.20.00", description: "Other", full_description: "Audio equipment: > Headphones and earphones: > Other", general_rate: "Free", score: 2.1 }],
};

export const recallConfirmed = {
  recalled: true, best_match: "strong", resale: { verdict: "do_not_sell", why: "Brand and model match.", law: "Example Act" }, remedy: { offers: ["Refund"], contact: "555-0100, or register the product with its serial number and a dated photograph at https://support.recalls.example/s/product-registration-and-replacement-request-form", notice: "https://recalls.example/00-000" },
  coverage: { not_covered: "Meat and poultry are not checked." },
  recalls: [{
    confidence: "strong", models: ["HW-10"], sold_at: ["Online"], consumer_contact: "555-0100, or register the product with its serial number and a dated photograph at https://support.recalls.example/s/product-registration-and-replacement-request-form", reasons: ["Brand and model number match"],
    id: "cpsc:00-000", source: "cpsc", number: "00-000", recall_date: "2026-10-02", title: "Emberline recalls hand warmers", product: "Rechargeable hand warmer",
    firms: ["Emberline"], hazards: ["The battery can overheat."], remedies: ["Stop using it and ask for a refund."], units: "1200", url: "https://recalls.example/00-000", classification: null, source_name: "U.S. Consumer Product Safety Commission", page: null,
  }],
};
export const recallPossible = { ...recallConfirmed, best_match: "possible", resale: { verdict: "verify" }, recalls: [{ ...recallConfirmed.recalls[0], confidence: "possible", reasons: ["Product words match"] }] };
/** The agency's own record, worded like real notices: a flat table with one model left out. */
export const officialNotice = {
  RecallID: 1, RecallNumber: "00000", RecallDate: "2026-10-02T00:00:00", Title: "Emberline Recalls Hand Warmers Due to Fire Hazard",
  Description: 'This recall involves rechargeable hand warmers. "Emberline" is printed on the front. Model Number Serial Number HW-10 Between A1 to A9 HW-20 Between A1 to A9 - if model number is "HW-20-B" or "HW-20-C", it is not included in this recall. HW-30 Between A1 to A9',
  Products: [{ Name: "Rechargeable Hand Warmers", Model: "" }],
};
/** Published today, and not yet in Pricemend's answers. */
export const newNotice = () => ({
  RecallID: 2, RecallNumber: "00001", RecallDate: `${new Date().toISOString().slice(0, 10)}T00:00:00`, Title: "Quill Recalls Kettles Due to Burn Hazard", URL: "https://recalls.example/00-001",
  Description: "This recall involves Quill electric kettles. Model numbers QK-9000 and QK-9100 are printed on the base.", Products: [{ Name: "Electric Kettles", Model: "" }], Hazards: [{ Name: "The lid can detach." }],
});
export const recallNone = { recalled: false, best_match: null, resale: { verdict: "no_recall_found" }, recalls: [] };

export const dutyUS = {
  hts_code: "6109.10.00.04", regular_duty: { rate_text: "10%", amount: 1000 },
  additional: [{ heading: "9900.00.00", program: "Example country duty", rate_pct: 5, amount: 500 }],
  total_duty: 1500, effective_rate_pct: 15, fees: { merchandise_processing_fee: 34.64, harbor_maintenance_fee: 12.5 }, total_with_fees: 1547.14, hts_revision: "Revision 24 (2026)",
};
export const dutyGB = {
  additional: [], total_duty: 1200, effective_rate_pct: 12, destination: "GB", commodity_code: null, origin: "VN", customs_value: 10000, currency: "GBP", duty: { rate_text: "12%", kind: "ad_valorem", amount: 1200 },
  import_tax: { name: "Import VAT", rate_pct: 20, amount: 2240, basis: "value plus duty", note: "Usually reclaimable." }, total_with_tax: 3440, may_reduce: [],
  if_preference_claimed: { program: "Example agreement", rate_text: "6%", duty: 600, saves: 600, needs: "Proof of origin" },
  complete: false, needs: ["Choose a 10-digit commodity code."], not_included: ["Broker fees"], data_built: "2026-12-19T13:52Z", source: "https://tariff.example/", disclaimer: "An estimate, not advice.",
  choices: [{ code: "6109100010", description: "T-shirts", path: "" }],
};

export const recallStatus = { records: { cpsc: 10 }, synced: { fsis: null, cpsc: "2026-12-24T14:25:04Z" }, not_covered: "Meat and poultry" };
export const tariffStatus = { hts_revision: "Revision 24 (2026)", data_built: "2026-12-19T13:52Z", lines: 10, rules_in_force: 1, source: "https://hts.usitc.gov/" };
export const usage = { plan: "test", calls_used: 12, remaining: 188 };

/**
 * A store whose price-match window is shorter than its return window, in the
 * shape of a live answer for a real store: after 14 days `eligible` is false and
 * `deadline` is the price-match date, though returns stay open for 90 days.
 */
export const harbor = {
  ...retailer, id: "harbor_us", name: "Harbor", window_days: 90, member_window_days: null, member_tier: null, restocking_fee: null, fee_notes: null, exclusions: [],
  notes: "Electronics are 30 days and phones 14.", quote: "90 days for most items.", price_adjustment_days: 14,
  holiday_extension: { status: "extended", extended_deadline: null, purchase_from: "2026-11-01", purchase_to: "2026-12-24", source_url: "https://harbor.example/holiday", read_on: "2026-12-02" },
};
export const harborEligibility = (purchased: string, today: string) => {
  const deadline = new Date(Date.parse(purchased) + 14 * 86_400_000).toISOString().slice(0, 10);
  const daysLeft = Math.round((Date.parse(deadline) - Date.parse(today)) / 86_400_000);
  return {
    ...eligibility, store: "harbor_us", name: "Harbor", purchased, eligible: daysLeft >= 0, deadline, days_left: daysLeft, expired: daysLeft < 0, window_days: 14, window_source: "policy", season: null,
    fees: { restocking_fee: null, return_shipping_fee: null, fee_notes: null }, price_adjustment: { ...eligibility.price_adjustment, window_days: 14 }, holiday_extension: harbor.holiday_extension,
    source: { sources: ["https://harbor.example/returns"], confidence: "confirmed", reviewed: "2026-12-17" },
  };
};
/** Like the live service: the longer member window, still labelled "season". */
export const memberEligibility = { ...eligibility, member_tier: "Northline Plus", deadline: "2027-02-08", days_left: 45, window_days: 45 };
/** A store with a window per category and no single one. */
export const grove = { ...retailer, id: "grove_us", name: "Grove", window_days: null, member_window_days: null, member_tier: null, categories_available: ["Cameras & lenses", "Furniture"] };
