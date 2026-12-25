import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { History } from "lucide-react";
import { InvestigationList } from "@/components/investigation-list";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader, Panel } from "@/components/primitives";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { CHECK_LABELS, CHECKS } from "@/lib/input";
import { HISTORY_RESULTS, historyStores, listInvestigations, type HistoryResult } from "@/server/services/investigations";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Investigation history" };

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? params[key].trim() : "");
  const query = one("q").slice(0, 100);
  const check = CHECKS.find((c) => c === one("check"));
  const result = (Object.keys(HISTORY_RESULTS) as HistoryResult[]).find((r) => r === one("result"));
  const stores = await historyStores(user.id);
  const store = stores.find((s) => s === one("store"));
  const oldestFirst = one("sort") === "oldest";
  const page = Math.min(10_000, Math.max(1, Number.parseInt(one("page"), 10) || 1));
  const { items, total, pages } = await listInvestigations(user.id, { page, query: query || undefined, check, store, result, oldestFirst });
  const link = (to: number) => `/investigations?${new URLSearchParams({ ...(query && { q: query }), ...(check && { check }), ...(store && { store }), ...(result && { result }), ...(oldestFirst && { sort: "oldest" }), page: String(to) })}`;
  const filtered = Boolean(query || check || store || result);

  return (
    <>
      <PageHeader title="Investigation history">Every check you&apos;ve run. Pricemend&apos;s data is cleared after 30 days, and what you entered stays until you delete it.</PageHeader>
      {(total > 0 || filtered) && (
        <Form action="/investigations" className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-[minmax(12rem,1fr)_11rem_11rem_13rem_9.5rem_auto]">
          <Input key={`q${query}`} type="search" name="q" defaultValue={query} aria-label="Search history" placeholder="Product, store or tariff code" />
          <Select key={`c${check}`} name="check" defaultValue={check ?? ""} aria-label="Type of check"><option value="">All checks</option>{CHECKS.map((c) => <option key={c} value={c}>{CHECK_LABELS[c]}</option>)}</Select>
          <Select key={`s${store}`} name="store" defaultValue={store ?? ""} aria-label="Store" disabled={!stores.length}><option value="">All stores</option>{stores.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select key={`r${result}`} name="result" defaultValue={result ?? ""} aria-label="Result"><option value="">All results</option>{Object.entries(HISTORY_RESULTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Select key={`o${oldestFirst}`} name="sort" defaultValue={oldestFirst ? "oldest" : "newest"} aria-label="Order"><option value="newest">Newest first</option><option value="oldest">Oldest first</option></Select>
          <Button type="submit" variant="secondary">Apply</Button>
        </Form>
      )}
      <Panel>
        {items.length ? <InvestigationList items={items} /> : filtered ? (
          <EmptyState title="No matches" action={<Button asChild variant="secondary"><Link href="/investigations">Clear filters</Link></Button>}>Nothing in your history fits those filters.</EmptyState>
        ) : (
          <EmptyState icon={History} title="No checks yet" action={<Button asChild><Link href="/investigations/new">Start new investigation</Link></Button>}>Each check you run is saved here with its findings and sources.</EmptyState>
        )}
      </Panel>
      {total > 0 && <Pager total={total} noun="record" page={page} pages={pages} link={link} />}
    </>
  );
}
