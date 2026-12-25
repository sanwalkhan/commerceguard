/** Reads the agency's own notice text. Pure: the notice is fetched in server/cpsc.ts. */
export type NoticeText = { title: string; description: string; products: string[] };
export type OfficialRead = {
  /**
   * LISTED: the text names this model. EXCLUDED: it names it only to leave it out.
   * OTHER_MODELS: it names models, and this isn't one. NOT_LISTED: it can't be told.
   */
  status: "LISTED" | "EXCLUDED" | "OTHER_MODELS" | "NOT_LISTED";
  /** The notice also names the product's brand. */
  brand: boolean;
  /** The words around the model, so a person can check the reading. */
  quote: string | null;
};
/** Stored beside Pricemend's answer, and taken out again before that answer is shown. */
export const OFFICIAL_KEY = "_officialNotice";
export type OfficialReads = { model: string; notices: Record<string, OfficialRead> };

const plain = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (v: string) => ` ${v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** "5200" or "K1" also turn up as quantities and codes, so short models are never judged. */
export function canJudge(model: string | null | undefined): model is string {
  const m = plain(model ?? "");
  return /\d/.test(m) && m.length >= (/^\d+$/.test(m) ? 5 : 4);
}

type Span = [start: number, end: number];

/** Every place the whole model number appears, allowing for spaces inside it. */
function occurrences(text: string, model: string): Span[] {
  const target = plain(model);
  const tokens = [...text.matchAll(/[^\s/,;|()]+/g)].map((m): Span => [m.index, m.index + m[0].replace(/[^\p{L}\p{N}]+$/u, "").length]).filter(([a, b]) => b > a);
  return tokens.flatMap(([start], i) => {
    for (let n = 0; n < 3 && i + n < tokens.length; n++) {
      // Joined only across spaces, so "5,200" is never read as 5200.
      if (n && !/^[\s-]+$/.test(text.slice(tokens[i + n - 1]![1], tokens[i + n]![0]))) break;
      const end = tokens[i + n]![1];
      const candidate = plain(text.slice(start, end));
      if (candidate === target) return [[start, end] as Span];
      if (candidate.length > target.length) break;
    }
    return [];
  });
}

const NOT_IN = String.raw`not\s+(?:included|affected|involved|covered|recalled|being\s+recalled|part\s+of|subject\s+to)`;

/** The parts of a notice that say what it does not cover. Kept narrow: a miss only costs a warning. */
function leftOut(text: string): Span[] {
  const spans: Span[] = [];
  const add = (pattern: RegExp, ok: (part: string) => boolean = () => true) => {
    for (const m of text.matchAll(pattern)) {
      const part = m[1] ?? "";
      const start = m.index + m[0].indexOf(part);
      if (part && ok(part)) spans.push([start, start + part.length]);
    }
  };
  add(new RegExp(String.raw`\b(?:if|when|where)\b([^.;]{0,200}?)\b${NOT_IN}`, "gi"));
  add(new RegExp(String.raw`\b(?:models?|units|products)\b([^.;()]{0,120}?)\b(?:is|are)\s+${NOT_IN}`, "gi"), (p) => !/\b(?:if|when|where|between|recalled?)\b/i.test(p));
  add(/\b(?:except(?:ing)?|excluding|excludes?|not\s+including|(?:does|do)\s+not\s+(?:include|affect|involve|apply\s+to))\b((?:(?!\b(?:between|serial|sold|manufactured)\b)[^.;()]){1,160})/gi);
  return spans;
}

/** Notices that cover a whole range ("models beginning with KC", "all sizes") can include a model they never spell out. */
const RANGE = /\b(?:begin(?:s|ning)?|start(?:s|ing)?|end(?:s|ing)?)\s+(?:with|in)\b|\bprefix|\bseries\b|\ball\s+(?:models|sizes|styles|versions|units)\b|\b(?:such as|for example|among others)\b/i;
/** A model-like code shortly after the word "model" or similar. Years, prices and counts don't count. */
const namesModels = (text: string) =>
  [...text.matchAll(/\b(?:models?|skus?|item|style|part|catalog)\b([^.]{0,80})/gi)].some((m) =>
    [...m[1]!.matchAll(/(?<![$\w,-])[A-Za-z]*-?\d[\w-]*/g)].some(([code]) => plain(code).length >= 4 && !/^(?:19|20)\d\d$/.test(code)));

/** "EFMIS129-D" is likely a colour or pack of a listed EFMIS129, so it is never waved off as another model. */
function closeVariant(text: string, model: string): boolean {
  const target = plain(model);
  return [...text.matchAll(/[A-Za-z0-9][\w-]*/g)].some(([w]) => {
    const code = plain(w);
    return code.length >= 4 && /\d/.test(code) && (target.startsWith(code) || code.startsWith(target));
  });
}

export function readNotice(notice: NoticeText, model: string, brand?: string | null): OfficialRead {
  const text = [notice.title, ...notice.products, notice.description].filter(Boolean).join(". ").replace(/\s+/g, " ");
  const found = occurrences(text, model);
  const out = leftOut(text);
  const covered = found.find(([s, e]) => !out.some(([a, b]) => s >= a && e <= b));
  const at = covered ?? found[0];
  const named = brand ? words(brand).trim() !== "" && words(text).includes(words(brand)) : false;
  const quote = at ? `${at[0] > 60 ? "…" : ""}${text.slice(Math.max(0, at[0] - 60), at[1] + 70).trim()}${at[1] + 70 < text.length ? "…" : ""}` : null;
  return { status: covered ? "LISTED" : found.length ? "EXCLUDED" : namesModels(text) && !closeVariant(text, model) && !RANGE.test(text) ? "OTHER_MODELS" : "NOT_LISTED", brand: named, quote };
}
