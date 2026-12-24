import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { deleteConversation } from "@/server/services/assistant";
import { requireUser } from "@/server/user";

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_request, { params }) => {
  const user = await requireUser();
  await deleteConversation(user.id, (await params).id);
  return new NextResponse(null, { status: 204 });
});
