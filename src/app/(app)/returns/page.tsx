import type { Metadata } from "next";
import { CheckWorkspace } from "@/components/check-workspace";
import { PageHeader } from "@/components/primitives";

export const metadata: Metadata = { title: "Return eligibility" };

export default function Page() {
  return (
    <>
      <PageHeader title="Return eligibility">Whether an item can go back, by when, and what it will cost. Returns and price adjustments are answered separately.</PageHeader>
      <CheckWorkspace
        check="ELIGIBILITY"
        submitLabel="Check eligibility"
        busyLabel="Checking with Pricemend"
        emptyTitle="Choose a store and purchase date"
        emptyText="You'll see the last day to act, any fees, the conditions on opened items and receipts, and the store's own page behind each rule."
      />
    </>
  );
}
