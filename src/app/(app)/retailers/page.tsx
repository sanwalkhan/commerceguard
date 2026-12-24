import type { Metadata } from "next";
import { CheckWorkspace } from "@/components/check-workspace";
import { PageHeader } from "@/components/primitives";

export const metadata: Metadata = { title: "Retailer policies" };

export default function Page() {
  return (
    <>
      <PageHeader title="Retailer policies">A store&apos;s return and price-adjustment rules as Pricemend read them, with the store&apos;s own wording and the date it was read.</PageHeader>
      <CheckWorkspace
        check="POLICY"
        submitLabel="Get policy"
        busyLabel="Checking with Pricemend"
        emptyTitle="Choose a store"
        emptyText="You'll see its return window, fees, exclusions and price-adjustment rules, and whether each source page still says the same."
      />
    </>
  );
}
