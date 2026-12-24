import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/server/http";
import { reserveCalls, pricemendFor } from "@/server/services/usage";
import { requireUser } from "@/server/user";

const query = z.string().trim().min(2, "Type at least 2 letters").max(80);

export const GET = route(async (request) => {
  const user = await requireUser();
  const q = query.parse(request.nextUrl.searchParams.get("q") ?? "");
  await reserveCalls(user.id, 1);
  const { matches } = await pricemendFor({ userId: user.id }).searchRetailers(q);
  return NextResponse.json({ matches: matches.slice(0, 8).map(({ id, name, country }) => ({ id, name, country: country ?? null })) });
});
