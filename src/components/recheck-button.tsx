"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { plural } from "@/lib/format";
import { Button } from "./ui/button";

export function RecheckButton({ id, calls }: { id: string; calls: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="sm:text-right">
      <Button
        variant="secondary"
        disabled={busy || calls === 0}
        onClick={async () => {
          setBusy(true);
          setProblem(null);
          try { await api(`/api/stock/${id}`, { method: "POST" }); } catch (error) { setProblem(messageOf(error)); }
          router.refresh();
          setBusy(false);
        }}
      >
        {busy && <LoaderCircle aria-hidden className="animate-spin" />}{busy ? "Checking" : "Check again"}
      </Button>
      <p role="status" className={problem ? "mt-1.5 max-w-64 text-sm text-critical" : "mt-1.5 text-sm text-ink-3"}>{problem ?? `Uses ${plural(calls, "call")}`}</p>
    </div>
  );
}
