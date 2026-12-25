// What the interface renders. Built on the server from Pricemend's response;
// nothing here is written by an AI model.
import type { Check, InvestigationInput } from "./input";

export type Tone = "good" | "caution" | "critical" | "neutral";
/** `unknown` is a real answer: Pricemend did not say. */
export type Answer = "yes" | "no" | "unknown";

export type Evidence = {
  claim: string;
  quote: string | null;
  url: string | null;
  sourceName: string | null;
  confidence: string | null;
  readOn: string | null;
};

export type Fact = { label: string; value: string | null };

type Finding = {
  outcome: string;
  tone: Tone;
  headline: string;
  explanation: string;
  /** Pricemend's own confidence or match value. Null when it sent none. */
  confidence: string | null;
  evidence: Evidence[];
};

export type EligibilityFinding = Finding & {
  outcome: "RETURN_OPEN" | "ADJUSTMENT_ONLY" | "WINDOW_CLOSED" | "NOT_ELIGIBLE" | "UNKNOWN";
  retailer: string;
  currency: string | null;
  canReturn: Answer;
  canAdjust: Answer;
  /** Last day to return. */
  deadline: string | null;
  daysLeft: number | null;
  windowDays: number | null;
  windowKind: string | null;
  /** How the return date was reached, when it is not a date Pricemend sent. */
  basis: string | null;
  /** The date is safe to act on, but the real last day may be later. */
  orLater: boolean;
  /** The store's own words about the category typed, when it sets a different window. */
  categoryRule: string[];
  /** Last day to ask for a price adjustment. */
  adjustDeadline: string | null;
  /** The store's own exceptions, which can shorten or remove the window. */
  exceptions: string[];
  recommended: string | null;
  fees: Fact[];
  rules: Fact[];
  adjustment: Fact[];
  exclusions: { name: string | null; quote: string | null }[];
  assumptions: string[];
  note: string | null;
};

export type RecallMatch = {
  id: string | null;
  title: string | null;
  product: string | null;
  firms: string[];
  agency: string | null;
  number: string | null;
  recallDate: string | null;
  match: string | null;
  reasons: string[];
  /** The notice lists the product's own model number. */
  modelListed: boolean;
  /** What the agency's own notice says about this model. Null when it was not read. */
  official: { status: "LISTED" | "EXCLUDED" | "OTHER_MODELS" | "NOT_LISTED"; brand: boolean; quote: string | null } | null;
  hazards: string[];
  remedies: string[];
  models: string[];
  soldAt: string[];
  contact: string | null;
  url: string | null;
};

export type RecallFinding = Finding & {
  outcome: "CONFIRMED" | "POSSIBLE" | "NONE_FOUND" | "UNCLEAR";
  verdict: string | null;
  matches: RecallMatch[];
  verdictReason: Fact[];
  remedy: Fact[];
  notCovered: string | null;
  storeReturn: Fact[];
  nextStep: string;
};

export type DutyFinding = Finding & {
  outcome: "CALCULATED" | "PROVISIONAL" | "INCOMPLETE";
  htsCode: string | null;
  description: string | null;
  origin: string;
  destination: string;
  currency: string;
  value: number;
  regular: { label?: string; rateText: string | null; amount: number | null } | null;
  additional: { heading: string | null; program: string | null; ratePct: number | null; amount: number | null }[];
  fees: { label: string; amount: number }[];
  totalDuty: number | null;
  effectiveRatePct: number | null;
  totalWithFees: number | null;
  tax: { name: string; ratePct: number | null; amount: number | null; note: string | null } | null;
  totalWithTax: number | null;
  /** National codes to choose between when the one given is too short. */
  choices: { code: string; description: string | null }[];
  notIncluded: string[];
  disclaimer: string | null;
  revision: string | null;
  missing: string[];
  /** Fields Pricemend returned that this app has no dedicated place for, shown under Pricemend's names. */
  other: Fact[];
};

export type PolicyFinding = Finding & {
  outcome: "FOUND" | "PARTIAL";
  retailerId: string;
  retailer: string;
  summary: string | null;
  window: Fact[];
  fees: Fact[];
  rules: Fact[];
  adjustment: Fact[];
  exclusions: string[];
  adjustmentExclusions: { name: string | null; quote: string | null }[];
  notes: string | null;
  sourceChecks: { covers: string; status: string; lastChecked: string | null; url: string | null }[];
};

export type FindingByCheck = {
  ELIGIBILITY: EligibilityFinding;
  RECALL: RecallFinding;
  DUTY: DutyFinding;
  POLICY: PolicyFinding;
};

type ResultBase = { fetchedAt: string; durationMs: number };

export type CheckResult<C extends Check = Check> = {
  [K in C]: ResultBase & { check: K } & (
      | { status: "SUCCEEDED"; finding: FindingByCheck[K]; raw: unknown }
      | { status: "INSUFFICIENT_INPUT"; message: string }
      | { status: "FAILED"; code: string; message: string }
      | { status: "CLEARED" }
    );
}[C];

export type InvestigationView = {
  id: string;
  status: "RUNNING" | "COMPLETED" | "PARTIAL" | "FAILED";
  createdAt: string;
  durationMs: number | null;
  checks: Check[];
  input: InvestigationInput;
  results: CheckResult[];
  /** Pricemend data is cleared on this date. */
  clearsOn: string;
  cleared: boolean;
};

export type ApiError = { error: { code: string; message: string; fields?: Record<string, string>; requestId?: string } };

/** Sent while an investigation runs. Each one marks something that has happened. */
export type InvestigationEvent =
  | { type: "accepted" }
  | { type: "check"; check: Check; state: "asking" | "SUCCEEDED" | "FAILED" | "INSUFFICIENT_INPUT" }
  | { type: "saving" };
