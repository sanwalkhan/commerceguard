import type { Metadata } from "next";
import { CheckWorkspace } from "@/components/check-workspace";
import { PageHeader } from "@/components/primitives";

export const metadata: Metadata = { title: "Recalls" };

export default function Page() {
  return (
    <>
      <PageHeader title="Recalls">Matches a product against the CPSC, FDA and NHTSA notices Pricemend holds. No match is not proof that a product is safe.</PageHeader>
      <CheckWorkspace
        check="RECALL"
        submitLabel="Check for recalls"
        busyLabel="Checking with Pricemend"
        emptyTitle="Enter one detail from the label"
        emptyText="A barcode can confirm a match. A model number with the brand is strong. A name alone can only suggest one."
      />
    </>
  );
}
