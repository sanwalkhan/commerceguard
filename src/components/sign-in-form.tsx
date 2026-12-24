"use client";

import { useState } from "react";
import { api, messageOf } from "@/lib/api";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/field";

export function SignInForm({ next }: { next: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(undefined);
        try {
          await api("/api/auth/sign-in", { body: { password } });
          window.location.assign(next);
        } catch (problem) {
          setError(messageOf(problem));
          setBusy(false);
        }
      }}
    >
      <Field id="password" label="Password" error={error}><Input type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Signing in" : "Sign in"}</Button>
    </form>
  );
}
