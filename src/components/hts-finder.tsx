"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { Button } from "./ui/button";
import { Input } from "./ui/field";

type Result = { code: string; description: string; generalRate: string | null };

/** Searches on request, not as you type: each search is a Pricemend call. */
export function HtsFinder({ suggestion, onPick }: { suggestion: string; onPick: (code: string) => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ revision: string | null; results: Result[] } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const query = (text || suggestion).trim();

  async function search() {
    if (query.length < 3) return setStatus("Describe the product in a word or two first.");
    setBusy(true);
    setStatus(null);
    setFound(null);
    try {
      const result = await api<{ revision: string | null; results: Result[] }>(`/api/hts/search?q=${encodeURIComponent(query)}`);
      if (result.results.length) setFound(result);
      else setStatus("Nothing in the US tariff schedule matched. Try a plainer word for the product.");
    } catch (error) {
      setStatus(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="rounded-md border">
      <summary className="rounded-md px-3 py-2.5 text-sm text-ink-2 hover:text-ink">Find a tariff code</summary>
      <div className="border-t p-3">
        <div className="flex gap-2">
          <Input
            aria-label="Describe the product"
            placeholder={suggestion || "For example, headphones"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }}
          />
          <Button variant="secondary" onClick={search} disabled={busy}><Search aria-hidden />{busy ? "Searching" : "Search"}</Button>
        </div>
        <p role="status" className={status ? "mt-2 text-[0.8125rem] text-ink-2" : "sr-only"}>{status}</p>
        {found && (
          <>
            <ul className="mt-3 max-h-80 divide-y overflow-auto rounded-md border">
              {found.results.map((r) => (
                <li key={r.code}>
                  <button type="button" onClick={(e) => { onPick(r.code); e.currentTarget.closest("details")!.open = false; }} className="w-full px-3 py-2.5 text-left text-sm hover:bg-raised">
                    <span className="flex justify-between gap-3 font-medium tabular-nums">{r.code}{r.generalRate && <span className="font-normal text-ink-3">General rate: {r.generalRate}</span>}</span>
                    <span className="mt-1 line-clamp-3 text-ink-2">{r.description.split(" > ").slice(-2).join(", ").replace(/:,/g, ",").replace(/:$/, "")}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[0.8125rem] text-ink-3">US schedule{found.revision ? `, ${found.revision}` : ""}. These are search matches, not a classification. Confirm the code with a customs broker.</p>
          </>
        )}
      </div>
    </details>
  );
}
