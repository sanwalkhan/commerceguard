import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Boxes } from "lucide-react";
import { Outcomes } from "@/components/investigation-list";
import { Pager } from "@/components/pager";
import { EmptyState, PageHeader, Panel } from "@/components/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { formatDate, plural } from "@/lib/format";
import { listProducts } from "@/server/services/investigations";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Saved products" };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? params[key].trim() : "");
  const query = one("q").slice(0, 100);
  const page = Math.min(10_000, Math.max(1, Number.parseInt(one("page"), 10) || 1));
  const { items, total, pages } = await listProducts(user.id, { page, query: query || undefined });
  return (
    <>
      <PageHeader title="Saved products">Products you&apos;ve checked before. Each is saved by itself, so you can check it again without typing the details.</PageHeader>
      {(total > 0 || query) && (
        <Form action="/products" className="mb-4 flex gap-2">
          <Input key={query} type="search" name="q" defaultValue={query} aria-label="Search saved products" placeholder="Search name, brand, model or barcode" className="max-w-md flex-1" />
          <Button type="submit" variant="secondary">Search</Button>
        </Form>
      )}
      <Panel>
        {items.length ? (
          <ul className="divide-y">
            {items.map((p) => (
              <li key={p.id} className="grid gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                <div className="min-w-0">
                  <h2 className="font-medium break-words">{p.title}</h2>
                  <p className="text-sm text-ink-3">{[p.detail, plural(p.checks, "investigation"), p.latest && `last on ${formatDate(p.latest.createdAt)}`].filter(Boolean).join(", ")}</p>
                  {p.latest && <div className="mt-2"><Outcomes item={p.latest} /></div>}
                </div>
                {p.latest && (
                  <div className="flex flex-wrap gap-2">
                    <Button asChild size="sm" variant="secondary"><Link href={`/investigations/${p.latest.id}`}>View last report<span className="sr-only"> for {p.title}</span></Link></Button>
                    <Button asChild size="sm"><Link href={`/investigations/new?from=${p.latest.id}`}>Check again<span className="sr-only">, {p.title}</span></Link></Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : query ? (
          <EmptyState title="No matches" action={<Button asChild variant="secondary"><Link href="/products">Clear search</Link></Button>}>None of your saved products fits that search.</EmptyState>
        ) : (
          <EmptyState icon={Boxes} title="No saved products yet" action={<Button asChild><Link href="/investigations/new">Check a product</Link></Button>}>Check a product by name, model or barcode and it&apos;s saved here. Products in a stock list stay with their list.</EmptyState>
        )}
      </Panel>
      {total > 0 && <Pager total={total} noun="product" page={page} pages={pages} link={(to) => `/products?${new URLSearchParams({ ...(query && { q: query }), page: String(to) })}`} />}
    </>
  );
}
