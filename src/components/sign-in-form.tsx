"use client";

import { useRef, useState } from "react";
import { CircleCheck, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/field";

export function SignInForm({ next }: { next: string }) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string>();
  const [stage, setStage] = useState<"idle" | "busy" | "done">("idle");
  const field = useRef<HTMLDivElement>(null);
  const fail = (message: string) => {
    setError(message);
    setStage("idle");
    field.current?.querySelector("input")?.focus();
  };
  return (
    <form
      noValidate
      className="mt-7 space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!password) return fail("Enter the password.");
        setStage("busy");
        setError(undefined);
        try {
          await api("/api/auth/sign-in", { body: { password } });
          setStage("done");
          window.location.assign(next);
        } catch (problem) {
          fail(messageOf(problem));
        }
      }}
    >
      <div ref={field} className="relative">
        <Field id="password" label="Password" error={error}>
          <Input type={visible ? "text" : "password"} autoComplete="current-password" autoFocus className="pr-12" value={password} onChange={(e) => { setPassword(e.target.value); setError(undefined); }} />
        </Field>
        <button type="button" aria-pressed={visible} aria-controls="password" onClick={() => setVisible(!visible)} title={visible ? "Hide password" : "Show password"} className="absolute top-[1.6875rem] right-0 flex h-10 w-11 items-center justify-center rounded-md text-ink-3 hover:text-ink pointer-coarse:h-11">
          {visible ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
          <span className="sr-only">{visible ? "Hide password" : "Show password"}</span>
        </button>
      </div>
      <Button type="submit" className="h-11 w-full" disabled={stage !== "idle"}>
        {stage === "busy" && <LoaderCircle aria-hidden className="animate-spin" />}
        {stage === "done" && <CircleCheck aria-hidden />}
        {stage === "busy" ? "Signing in" : stage === "done" ? "Signed in, opening your workspace" : "Sign in"}
      </Button>
    </form>
  );
}
