import { NextResponse } from "next/server";
import { askSchema } from "@/lib/assistant";
import { readJson, route } from "@/server/http";
import { ask } from "@/server/services/assistant";
import { streamed, wantsStream } from "@/server/stream";
import { requireUser } from "@/server/user";

export const maxDuration = 180;

export const POST = route(async (request) => {
  const user = await requireUser();
  const { message, conversationId } = await readJson(request, askSchema);
  if (wantsStream(request)) return streamed((send) => ask(user.id, message, conversationId, send));
  return NextResponse.json(await ask(user.id, message, conversationId));
});
