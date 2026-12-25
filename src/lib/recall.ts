import type { RecallFinding, RecallMatch } from "./views";

/** The official notice names both the brand and the model. */
export const officiallyListed = (m: RecallMatch) => m.official?.status === "LISTED" && m.official.brand;
/** Every notice was read, and each names other models or leaves this one out. */
export const namesOthersOnly = (matches: RecallMatch[]) =>
  matches.length > 0 && matches.every((m) => m.official?.status === "OTHER_MODELS" || m.official?.status === "EXCLUDED");
const isFirm = (m: RecallMatch) => officiallyListed(m) || m.match === "exact" || m.match === "strong";

/** Notices to show in full. Once one is firm, weaker ones only distract from it. */
export function mainNotices(outcome: RecallFinding["outcome"], matches: RecallMatch[]): RecallMatch[] {
  const firm = outcome === "CONFIRMED" ? matches.filter(isFirm) : [];
  // While nothing is firm, the right notice may be the second one.
  return firm.length ? firm : matches.slice(0, outcome === "CONFIRMED" ? 1 : 2);
}
