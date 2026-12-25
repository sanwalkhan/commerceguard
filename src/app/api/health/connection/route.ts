import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { testConnection } from "@/server/services/health";
import { reserveCalls } from "@/server/services/usage";
import { requireUser } from "@/server/user";

/** POST because it makes one Pricemend call. */
export const POST = route(async () => {
  const user = await requireUser();
  await reserveCalls(user.id, 1);
  return NextResponse.json(await testConnection(user.id));
});
