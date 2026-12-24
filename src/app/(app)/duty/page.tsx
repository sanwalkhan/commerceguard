import type { Metadata } from "next";
import { CheckWorkspace } from "@/components/check-workspace";
import { PageHeader } from "@/components/primitives";

export const metadata: Metadata = { title: "Import duty" };

export default function Page() {
  return (
    <>
      <PageHeader title="Import duty">An estimate from Pricemend&apos;s tariff data for goods entering the US, the UK or an EU country. Customs decides the final amount.</PageHeader>
      <CheckWorkspace
        check="DUTY"
        submitLabel="Estimate duty"
        busyLabel="Checking with Pricemend"
        emptyTitle="Enter a tariff code, origin and value"
        emptyText="You'll see the regular rate, any extra duties by program, the fees, and the tariff schedule revision they came from."
      />
    </>
  );
}
