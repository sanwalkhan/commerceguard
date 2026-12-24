import type { Metadata } from "next";
import { NewInvestigation } from "@/components/new-investigation";
import { PageHeader } from "@/components/primitives";
import { getInvestigation } from "@/server/services/investigations";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "New investigation" };

export default async function NewInvestigationPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const user = await requireUser();
  const { from } = await searchParams;
  const previous = from ? await getInvestigation(user.id, from) : null;
  return (
    <>
      <PageHeader title="New investigation">Fill in what you know. A check that lacks what it needs is skipped and says so, and the others still run.</PageHeader>
      <NewInvestigation key={from} checks={previous?.checks} input={previous?.input} />
    </>
  );
}
