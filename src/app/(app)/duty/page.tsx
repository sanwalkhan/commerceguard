import type { Metadata } from "next";
import { CheckWorkspace } from "@/components/check-workspace";
import { PageHeader } from "@/components/primitives";

export const metadata: Metadata = { title: "Tariffs and imports" };

export default function Page() {
  return (
    <>
      <PageHeader title="Tariffs and imports">Estimate what you&apos;d pay to bring goods into the US, the UK or an EU country. Customs decides the final amount.</PageHeader>
      <CheckWorkspace
        check="DUTY"
        submitLabel="Estimate duty"
        needs={["A tariff code. You can search for one here", "Where the goods were made", "What they cost you"]}
        gets={["Each duty and fee on its own line", "The total, and what could still change it", "The tariff schedule it came from"]}
        next="Next step: confirm the tariff code with a customs broker before you order. The code decides the rate."
      />
    </>
  );
}
