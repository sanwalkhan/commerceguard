import { NextResponse } from "next/server";
import { route } from "@/server/http";
import { purgePricemendData } from "@/server/services/retention";
import { requireUser } from "@/server/user";

/** Clears every stored Pricemend record now, as the terms require once a plan ends. */
export const DELETE = route(async () => {
  const user = await requireUser();
  return NextResponse.json(await purgePricemendData({ cutoff: new Date(), userId: user.id }));
});
