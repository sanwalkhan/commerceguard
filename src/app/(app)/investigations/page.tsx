import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { InvestigationList } from "@/components/investigation-list";
import { EmptyState, PageHeader, Panel } from "@/components/primitives";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { CHECK_LABELS, CHECKS, type Check } from "@/lib/input";
import { plural } from "@/lib/format";
import { listInvestigations } from "@/server/services/investigations";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "History" };

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? params[key].trim() : "");
  const query = one("q").slice(0, 100);
  const check = CHECKS.find((c) => c === one("check"));
  const page = Math.min(10_000, Math.max(1, Number.parseInt(one("page"), 10) || 1));
  const { items, total, pages } = await listInvestigations(user.id, { page, query: query || undefined, check: check as Check | undefined });
  const link = (to: number) => `/investigations?${new URLSearchParams({ ...(query && { q: query }), ...(check && { check }), page: String(to) })}`;
  const filtered = Boolean(query || check);

  return (
    <>
      <PageHeader title="History">Every check you&apos;ve run. Pricemend&apos;s data is cleared after 30 days; what you entered stays.</PageHeader>
      {(total > 0 || filtered) && (
        <Form action="/investigations" className="mb-4 flex flex-wrap gap-2">
          <Input key={query} type="search" name="q" defaultValue={query} aria-label="Search history" placeholder="Search product, store or tariff code" className="min-w-0 flex-[1_1_16rem]" />
          <div className="w-48"><Select key={check} name="check" defaultValue={check ?? ""} aria-label="Type of check"><option value="">All checks</option>{CHECKS.map((c) => <option key={c} value={c}>{CHECK_LABELS[c]}</option>)}</Select></div>
          <Button type="submit" variant="secondary">Search</Button>
        </Form>
      )}
      <Panel>
        {items.length ? <InvestigationList items={items} /> : filtered ? (
          <EmptyState title="No matches" action={<Button asChild variant="secondary"><Link href="/investigations">Clear search</Link></Button>}>Nothing in your history fits that search.</EmptyState>
        ) : (
          <EmptyState title="No checks yet" action={<Button asChild><Link href="/investigations/new">New investigation</Link></Button>}>Each check you run is saved here with its findings and sources.</EmptyState>
        )}
      </Panel>
      {total > 0 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm text-ink-3">
          <span>{plural(total, "record")}{pages > 1 && `, page ${page} of ${pages}`}</span>
          <span className="flex gap-2">
            {page > 1 && <Button asChild size="sm" variant="secondary"><Link href={link(page - 1)}>Previous</Link></Button>}
            {page < pages && <Button asChild size="sm" variant="secondary"><Link href={link(page + 1)}>Next</Link></Button>}
          </span>
        </nav>
      )}
    </>
  );
}
