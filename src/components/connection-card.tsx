"use client";

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { Tone } from "@/lib/views";
import type { Connection } from "@/server/services/health";
import { Badge, Panel, PanelHeading } from "./primitives";
import { Button } from "./ui/button";

const STATE: Record<Connection["state"], { text: string; tone: Tone }> = {
  connected: { text: "Connected", tone: "good" },
  not_configured: { text: "Not configured", tone: "caution" },
  auth_failed: { text: "Authentication failed", tone: "critical" },
  unavailable: { text: "Service unavailable", tone: "critical" },
  unchecked: { text: "Not checked yet", tone: "neutral" },
};

/** Says what the last real call showed, and when. It never assumes. */
export function ConnectionCard({ initial }: { initial: Connection }) {
  const [connection, setConnection] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const state = STATE[connection.state];
  return (
    <Panel aria-labelledby="connection">
      <PanelHeading id="connection" title="Pricemend connection"><Badge tone={state.tone}>{state.text}</Badge></PanelHeading>
      <div className="px-5 py-4">
        <p role="status" className="text-sm text-ink-2">{problem ?? connection.detail}{connection.at && !problem && <span className="block text-ink-3">{formatDateTime(connection.at)}</span>}</p>
        {connection.state !== "not_configured" && (
          <Button
            size="sm"
            variant="secondary"
            className="mt-3"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setProblem(null);
              try { setConnection(await api<Connection>("/api/health/connection", { method: "POST" })); } catch (error) { setProblem(messageOf(error)); }
              setBusy(false);
            }}
          >
            {busy && <LoaderCircle aria-hidden className="animate-spin" />}{busy ? "Testing" : "Test now, uses 1 call"}
          </Button>
        )}
      </div>
    </Panel>
  );
}
