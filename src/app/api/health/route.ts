import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { checkConnections } from "@/server/services/health";
import { reserveCalls } from "@/server/services/usage";
import { requireUser } from "@/server/user";

export const maxDuration = 60;

/** POST because each run spends Pricemend calls. */
export const POST = route(async () => {
  const user = await requireUser();
  await reserveCalls(user.id, 3);
  return NextResponse.json(await checkConnections(user.id));
});
