import type { Metadata } from "next";
import { CheckWorkspace } from "@/components/check-workspace";
import { PageHeader } from "@/components/primitives";

export const metadata: Metadata = { title: "Product recalls" };

export default function Page() {
  return (
    <>
      <PageHeader title="Product recalls">Check whether a product matches a US safety notice from the CPSC, FDA or NHTSA. No match doesn&apos;t prove a product is safe.</PageHeader>
      <CheckWorkspace
        check="RECALL"
        submitLabel="Check for recalls"
        needs={["Best: the barcode, or the brand and model number", "At least: a product name"]}
        gets={["Whether it's a confirmed or only a possible match", "The hazard, the remedy and who to contact", "A link to the official notice"]}
        next="Next step: hold back anything that matches, and compare its label, serial number and dates with the notice."
      />
    </>
  );
}
