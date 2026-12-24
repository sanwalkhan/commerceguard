import { NextResponse } from "next/server";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { deleteInvestigation, getInvestigation } from "@/server/services/investigations";
import { requireUser } from "@/server/user";

type Context = { params: Promise<{ id: string }> };

export const GET = route<Context>(async (_request, { params }) => {
  const user = await requireUser();
  const found = await getInvestigation(user.id, (await params).id);
  if (!found) throw new AppError("NOT_FOUND", "That investigation no longer exists.", 404);
  return NextResponse.json(found);
});

export const DELETE = route<Context>(async (_request, { params }) => {
  const user = await requireUser();
  await deleteInvestigation(user.id, (await params).id);
  return new NextResponse(null, { status: 204 });
});
