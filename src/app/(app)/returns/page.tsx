import type { Metadata } from "next";
import { CheckWorkspace } from "@/components/check-workspace";
import { PageHeader } from "@/components/primitives";

export const metadata: Metadata = { title: "Returns and refunds" };

export default function Page() {
  return (
    <>
      <PageHeader title="Returns and refunds">Check whether a purchase can go back, by when, and what it will cost. Price adjustments are answered separately, because a price drop refund isn&apos;t the same as a return.</PageHeader>
      <CheckWorkspace
        check="ELIGIBILITY"
        submitLabel="Check eligibility"
        needs={["The store", "The purchase date", "The product category, if you know it"]}
        gets={["The last day to return it", "Fees, and rules on opened items and receipts", "Whether a price drop can be refunded", "The store's own page behind each rule"]}
        next="Next step: if the window is open, read the exceptions for your product, then keep the receipt and packaging until it's back."
      />
    </>
  );
}
