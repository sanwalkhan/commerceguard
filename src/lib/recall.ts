import type { RecallFinding, RecallMatch } from "./views";

const isFirm = (m: RecallMatch) => m.match === "exact" || m.match === "strong";

/** Notices to show in full. Once one is firm, weaker ones only distract from it. */
export function mainNotices(outcome: RecallFinding["outcome"], matches: RecallMatch[]): RecallMatch[] {
  const firm = outcome === "CONFIRMED" ? matches.filter(isFirm) : [];
  // While nothing is firm, the right notice may be the second one.
  return firm.length ? firm : matches.slice(0, outcome === "CONFIRMED" ? 1 : 2);
}
