import Link from "next/link";
import { formatDate, plural } from "@/lib/format";
import { watchStock } from "@/server/services/alerts";
import { Notice, Status } from "./primitives";

/** Recent recalls missing from the user's last checks. Says what was looked at, even when nothing matched. */
export async function NewRecalls({ userId, listId }: { userId: string; listId?: string }) {
  const watch = await watchStock(userId, listId);
  if (!watch) return null;
  if (watch.found.length) {
    return (
      <Notice tone="critical" title={`${plural(watch.found.length, "recent recall")} your last check didn't show`}>
        <ul className="mt-1 space-y-2">
          {watch.found.map((f, i) => (
            <li key={i}>
              <strong className="font-medium">{f.product}</strong>{!listId && <>, in <Link href={`/stock/${f.listId}`} className="underline underline-offset-2">{f.listName}</Link></>}. {f.title}, {formatDate(f.date)}.{" "}
              {f.url && <a href={f.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Open the official notice<span className="sr-only"> (opens in a new tab)</span></a>}
            </li>
          ))}
        </ul>
        <p className="mt-2">Stop selling {watch.found.length === 1 ? "it" : "them"} until you&apos;ve compared the label with the notice.</p>
      </Notice>
    );
  }
  return (
    <div className="text-sm text-ink-2">
      {watch.notices === null ? <Status tone="neutral">New official recalls couldn&apos;t be read just now. Try again in a few minutes.</Status>
        : watch.watched === 0 ? <Status tone="neutral">Add a brand and model number to your products, and new official recalls will be watched for you.</Status>
        : <Status tone="neutral">No other recent recall names your products. Compared {plural(watch.watched, "product")} with {plural(watch.notices, "official notice")} published since {formatDate(watch.since)}.</Status>}
    </div>
  );
}
