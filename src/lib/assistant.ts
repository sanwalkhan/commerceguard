import { z } from "zod";
import type { Fact, RecallFinding, Tone } from "./views";

/** The structured answer the model must return. */
export const modelAnswerSchema = z.object({
  kind: z.enum(["answer", "needs_information", "unavailable", "out_of_scope"]),
  answer: z.string(),
  missing_information: z.array(z.string()),
  source_urls: z.array(z.string()),
});
export type ModelAnswer = z.infer<typeof modelAnswerSchema>;

/** Facts taken straight from a lookup by code, shown beside the model's wording. */
export type FactCard = { kind: "return" | "recall" | "duty"; title: string; tone: Tone; headline: string; facts: Fact[]; recall?: RecallFinding["outcome"] };

export type AssistantSource = { url: string; confidence: string | null; readOn: string | null; quote: string | null };

export type AssistantAnswer = {
  kind: ModelAnswer["kind"];
  recallMatch: "confirmed" | "possible" | "none_found" | "not_applicable";
  /** Absent on answers saved by earlier versions. */
  cards?: FactCard[];
  /** False when the links are what the lookups returned, not what the answer cited. */
  cited?: boolean;
  missing: string[];
  sources: AssistantSource[];
  /** Set when an answer was withheld because its figures were not in Pricemend's data. */
  withheld: boolean;
};

export type ToolCallView = { name: string; args: Record<string, unknown>; ok: boolean };

export type MessageView = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: string;
  answer: AssistantAnswer | null;
  tools: ToolCallView[];
  cleared: boolean;
};

export const askSchema = z.object({
  conversationId: z.string().max(40).optional(),
  message: z.string().trim().min(1, "Type a question first").max(2000, "Keep the question under 2,000 characters"),
});

/** Sent while the assistant works. */
export type AssistantEvent =
  | { type: "thinking" }
  | { type: "tool"; id: string; name: string; state: "running" | "ok" | "failed" }
  | { type: "checking" };
