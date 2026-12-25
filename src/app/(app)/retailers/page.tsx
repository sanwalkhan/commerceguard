import type { Metadata } from "next";
import { CheckWorkspace } from "@/components/check-workspace";
import { PageHeader } from "@/components/primitives";

export const metadata: Metadata = { title: "Retailer policies" };

export default function Page() {
  return (
    <>
      <PageHeader title="Retailer policies">Look up a store&apos;s return and price adjustment rules, in its own words, with the date each page was read.</PageHeader>
      <CheckWorkspace
        check="POLICY"
        submitLabel="Get policy"
        needs={["The store's name"]}
        gets={["Its return window, including for members and holidays", "Fees, exclusions and conditions", "Price adjustment rules", "Whether the store's page still says the same"]}
        next="Next step: for one purchase, use Returns and refunds. It applies these rules to your date."
      />
    </>
  );
}
