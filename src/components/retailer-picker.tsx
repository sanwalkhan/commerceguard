"use client";

import { useEffect, useId, useRef, useState } from "react";
import { api, messageOf } from "@/lib/api";
import { countryName } from "@/lib/countries";
import { cn } from "@/lib/utils";
import { Input } from "./ui/field";

export type Retailer = { id: string; name: string };
type Match = { id: string; name: string; country: string | null };

/** Every search is a Pricemend call, so answers are kept for the visit. */
const cache = new Map<string, Match[]>();

type Props = {
  value: Retailer | null;
  onChange: (value: Retailer | null) => void;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
};

export function RetailerPicker({ value, onChange, ...aria }: Props) {
  const listId = useId();
  const [text, setText] = useState(value?.name ?? "");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  const query = text.trim().toLowerCase();
  const searching = open && !value && query.length >= 3;

  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(async () => {
      request.current?.abort();
      const controller = (request.current = new AbortController());
      try {
        let found = cache.get(query);
        if (!found) {
          setStatus("Searching…");
          found = (await api<{ matches: Match[] }>(`/api/retailers/search?q=${encodeURIComponent(query)}`, { signal: controller.signal })).matches;
          cache.set(query, found);
        }
        if (controller.signal.aborted) return;
        setMatches(found);
        setActive(0);
        setStatus(found.length ? null : "No store by that name in Pricemend's data.");
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        setMatches(null);
        setStatus(messageOf(error));
      }
    }, cache.has(query) ? 0 : 450);
    return () => clearTimeout(timer);
  }, [query, searching]);

  const choose = (m: Match) => {
    onChange({ id: m.id, name: m.name });
    setText(m.name);
    setOpen(false);
    setMatches(null);
    setStatus(null);
  };

  const showList = searching && matches !== null && matches.length > 0;

  return (
    <div className="relative">
      <Input
        {...aria}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Type a store name"
        value={text}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setMatches(null);
          setStatus(null);
          if (value) onChange(null);
        }}
        onKeyDown={(e) => {
          if (!showList) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            choose(matches[active]!);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      <ul id={listId} role="listbox" aria-label="Stores" hidden={!showList} className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border border-line-strong bg-raised p-1 shadow-xl shadow-black/40">
        {showList &&
          matches.map((m, i) => (
            <li
              key={m.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => { e.preventDefault(); choose(m); }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-baseline justify-between gap-3 rounded-sm px-2.5 py-2 text-sm", i === active && "bg-line")}
            >
              <span className="truncate">{m.name}</span>
              {m.country && <span className="shrink-0 text-ink-3">{countryName(m.country)}</span>}
            </li>
          ))}
      </ul>
      <p role="status" className={cn("mt-1.5 text-[0.8125rem] text-ink-3", !(open && status) && "sr-only")}>{status}</p>
    </div>
  );
}
