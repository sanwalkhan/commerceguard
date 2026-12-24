import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { deleteStockList, recheckStockList } from "@/server/services/stock";
import { requireUser } from "@/server/user";

export const maxDuration = 60;
type Context = { params: Promise<{ id: string }> };

/** Checks the same products again. */
export const POST = route<Context>(async (_request, { params }) => {
  const user = await requireUser();
  return NextResponse.json(await recheckStockList(user.id, (await params).id));
});

export const DELETE = route<Context>(async (_request, { params }) => {
  const user = await requireUser();
  await deleteStockList(user.id, (await params).id);
  return new NextResponse(null, { status: 204 });
});
