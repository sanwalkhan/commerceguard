import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/server/http";
import { reserveCalls, pricemendFor } from "@/server/services/usage";
import { requireUser } from "@/server/user";

const query = z.string().trim().min(3, "Type at least 3 letters").max(120);

export const GET = route(async (request) => {
  const user = await requireUser();
  const q = query.parse(request.nextUrl.searchParams.get("q") ?? "");
  await reserveCalls(user.id, 1);
  const found = await pricemendFor({ userId: user.id }).searchHts(q);
  return NextResponse.json({
    revision: found.hts_revision ?? null,
    results: found.results.map((r) => ({ code: r.hts_code, description: r.full_description ?? r.description ?? "", generalRate: r.general_rate ?? null })),
  });
});
