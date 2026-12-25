"use client";

import { useRouter } from "next/navigation";
import type { Check, InvestigationInput } from "@/lib/input";
import { InvestigationForm } from "./investigation-form";

export function NewInvestigation({ checks, input }: { checks?: Check[]; input?: InvestigationInput }) {
  const router = useRouter();
  return (
    <InvestigationForm
      selectable
      initialChecks={checks ?? ["ELIGIBILITY", "RECALL", "POLICY"]}
      initialInput={input}
      submitLabel="Run investigation"
      busyLabel="Checking with Pricemend"
      onDone={(view) => router.push(`/investigations/${view.id}`)}
    />
  );
}
