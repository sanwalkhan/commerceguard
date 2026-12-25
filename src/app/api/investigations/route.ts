import { NextResponse } from "next/server";
import { createInvestigationSchema } from "@/lib/input";
import { readJson, route } from "@/server/http";
import { createInvestigation } from "@/server/services/investigations";
import { streamed, wantsStream } from "@/server/stream";
import { requireUser } from "@/server/user";

export const maxDuration = 60;

export const POST = route(async (request) => {
  const user = await requireUser();
  const payload = await readJson(request, createInvestigationSchema);
  if (wantsStream(request)) return streamed((send) => createInvestigation(user.id, payload, send));
  return NextResponse.json(await createInvestigation(user.id, payload), { status: 201 });
});
