import "server-only";
import OpenAI from "openai";
import type { AssistantMessage, Prisma } from "@/generated/prisma/client";
import type { AssistantAnswer, AssistantEvent, MessageView } from "@/lib/assistant";
import { runAssistant, type ToolRun, type Turn } from "../assistant/run";
import { db } from "../db";
import { getEnv } from "../env";
import { AppError } from "../errors";
import { PricemendMcp } from "../mcp/client";
import { isExpired } from "./retention";
import { reserveCalls, recordCall } from "./usage";

const HISTORY_TURNS = 8;

function toView(m: AssistantMessage): MessageView {
  const cleared = m.role === "ASSISTANT" && (m.purgedAt !== null || isExpired(m.createdAt));
  return {
    id: m.id,
    role: m.role,
    content: cleared ? "" : m.content,
    createdAt: m.createdAt.toISOString(),
    answer: cleared ? null : (m.answer as AssistantAnswer | null),
    tools: cleared ? [] : ((m.toolCalls as ToolRun[] | null) ?? []).map(({ name, args, ok }) => ({ name, args, ok })),
    cleared,
  };
}

export async function ask(userId: string, message: string, conversationId?: string, onEvent?: (event: AssistantEvent) => void) {
  const env = getEnv();
  if (!env.OPENAI_API_KEY) throw new AppError("NOT_CONFIGURED", "The assistant needs an OpenAI key. Set OPENAI_API_KEY and restart the server.", 503);
  await reserveCalls(userId, 4);

  const conversation = conversationId
    ? await db().assistantConversation.findFirst({ where: { id: conversationId, userId }, include: { messages: { orderBy: [{ createdAt: "desc" }, { role: "desc" }], take: HISTORY_TURNS } } })
    : null;
  if (conversationId && !conversation) throw new AppError("NOT_FOUND", "That conversation no longer exists. Start a new one.", 404);

  const history: Turn[] = (conversation?.messages ?? [])
    .toReversed()
    .filter((m) => m.role === "USER" || !toView(m).cleared)
    .map((m) => ({ role: m.role === "USER" ? "user" : "assistant", content: m.content, tools: (m.toolCalls as ToolRun[] | null) ?? [] }));

  const mcp = await PricemendMcp.connect({ url: env.mcpUrl, apiKey: env.PRICEMEND_API_KEY, onCall: (r) => recordCall("MCP", r, { userId }) });
  try {
    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 1 });
    const askedAt = new Date();
    const result = await runAssistant({ openai, model: env.OPENAI_MODEL, mcp, onEvent, onCall: (r) => recordCall("OPENAI", r, { userId }) }, history, message);

    // Saved together once answered, so a failed attempt leaves no half conversation.
    const messages: Prisma.AssistantMessageCreateWithoutConversationInput[] = [
      { role: "USER", content: message, createdAt: askedAt },
      {
        role: "ASSISTANT",
        content: result.content,
        answer: result.answer as unknown as Prisma.InputJsonValue,
        toolCalls: result.tools as unknown as Prisma.InputJsonValue,
        createdAt: new Date(Math.max(Date.now(), askedAt.getTime() + 1)),
      },
    ];
    const saved = conversation
      ? await db().assistantConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date(), messages: { create: messages } }, include: { messages: { orderBy: [{ createdAt: "desc" }, { role: "desc" }], take: 2 } } })
      : await db().assistantConversation.create({ data: { userId, title: message.slice(0, 80), messages: { create: messages } }, include: { messages: { orderBy: [{ createdAt: "desc" }, { role: "desc" }], take: 2 } } });
    return { conversationId: saved.id, messages: saved.messages.toReversed().map(toView) };
  } finally {
    await mcp.close();
  }
}

export async function listConversations(userId: string) {
  const rows = await db().assistantConversation.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, title: true, updatedAt: true } });
  return rows.map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
}

export async function getConversation(userId: string, id: string) {
  const row = await db().assistantConversation.findFirst({ where: { id, userId }, include: { messages: { orderBy: [{ createdAt: "asc" }, { role: "asc" }] } } });
  return row ? { id: row.id, title: row.title, messages: row.messages.map(toView) } : null;
}

export async function deleteConversation(userId: string, id: string) {
  const { count } = await db().assistantConversation.deleteMany({ where: { id, userId } });
  if (!count) throw new AppError("NOT_FOUND", "That conversation no longer exists.", 404);
}
