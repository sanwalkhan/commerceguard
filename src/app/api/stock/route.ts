import { NextResponse } from "next/server";
import { createStockSchema } from "@/lib/stock";
import { readJson, route } from "@/server/http";
import { createStockList } from "@/server/services/stock";
import { requireUser } from "@/server/user";

export const maxDuration = 60;

export const POST = route(async (request) => {
  const user = await requireUser();
  return NextResponse.json(await createStockList(user.id, await readJson(request, createStockSchema, 200_000)), { status: 201 });
});
