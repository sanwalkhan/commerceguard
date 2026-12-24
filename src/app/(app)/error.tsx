"use client";

import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/primitives";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Panel>
      <EmptyState title="This page couldn't load" action={<Button onClick={reset}>Try again</Button>}>
        The server hit a problem. {error.digest ? `Look for reference ${error.digest} in the server log.` : "Check the server log for details."}
      </EmptyState>
    </Panel>
  );
}
