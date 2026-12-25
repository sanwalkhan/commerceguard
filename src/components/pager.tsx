import Link from "next/link";
import { plural } from "@/lib/format";
import { Button } from "./ui/button";

export function Pager({ total, noun, page, pages, link }: { total: number; noun: string; page: number; pages: number; link: (page: number) => string }) {
  return (
    <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-3">
      <span>{plural(total, noun)}{pages > 1 && `, page ${page} of ${pages}`}</span>
      <span className="flex gap-2">
        {page > 1 && <Button asChild size="sm" variant="secondary"><Link href={link(page - 1)}>Previous</Link></Button>}
        {page < pages && <Button asChild size="sm" variant="secondary"><Link href={link(page + 1)}>Next</Link></Button>}
      </span>
    </nav>
  );
}
