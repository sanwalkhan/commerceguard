import type { Metadata } from "next";
import { NewInvestigation } from "@/components/new-investigation";
import { PageHeader } from "@/components/primitives";
import { getInvestigation } from "@/server/services/investigations";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Product investigation" };

export default async function NewInvestigationPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const user = await requireUser();
  const { from } = await searchParams;
  const previous = from ? await getInvestigation(user.id, from) : null;
  return (
    <>
      <PageHeader title="Product investigation">Run several checks on one product and get a single report. Each check uses its own source, so one can succeed while another needs more detail.</PageHeader>
      <NewInvestigation key={from} checks={previous?.checks} input={previous?.input} />
    </>
  );
}
