import { NextResponse } from "next/server";
import { askSchema } from "@/lib/assistant";
import { readJson, route } from "@/server/http";
import { ask } from "@/server/services/assistant";
import { requireUser } from "@/server/user";

export const maxDuration = 180;

export const POST = route(async (request) => {
  const user = await requireUser();
  const { message, conversationId } = await readJson(request, askSchema);
  return NextResponse.json(await ask(user.id, message, conversationId));
});
