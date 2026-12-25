import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmButton } from "@/components/actions";
import { AssistantChat } from "@/components/assistant-chat";
import { Notice, PageHeader } from "@/components/primitives";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { configuration } from "@/server/services/health";
import { getConversation, listConversations } from "@/server/services/assistant";
import { requireUser } from "@/server/user";

export const metadata: Metadata = { title: "Commerce assistant" };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const user = await requireUser();
  const { c } = await searchParams;
  const [conversations, current] = await Promise.all([listConversations(user.id), c ? getConversation(user.id, c) : null]);
  const enabled = configuration().openaiKey;
  return (
    <> 
      <PageHeader title="Commerce assistant" actions={current && <><Button asChild variant="secondary"><Link href="/assistant">New conversation</Link></Button><ConfirmButton path={`/api/assistant/${current.id}`} label="Delete" confirmLabel="Delete" question="Delete this conversation?" detail="Your questions and its answers are removed. This can't be undone." done="Conversation deleted" then="/assistant" /></>}>
        Ask about returns, recalls, store policies or import duty in your own words. It looks things up with Pricemend first, and holds back an answer that doesn&apos;t match.
      </PageHeader>
      {!enabled && <div className="mb-6"><Notice tone="caution" title="The assistant is off">Set OPENAI_API_KEY on the server and restart it. Every other check works without it.</Notice></div>}
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_15rem]">
        <AssistantChat key={current?.id ?? "new"} conversationId={current?.id} initial={current?.messages ?? []} enabled={enabled} />
        {conversations.length > 0 && (
          <nav aria-labelledby="past" className="order-last border-t pt-5 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-5">
            <h2 id="past" className="mb-2 text-sm text-ink-3">Past conversations</h2>
            <ul className="space-y-0.5">
              {conversations.map((v) => <li key={v.id}><Link href={`/assistant?c=${v.id}`} aria-current={v.id === current?.id ? "page" : undefined} className={cn("block truncate rounded-md px-2 py-1.5 text-sm text-ink-2 hover:bg-raised hover:text-ink", v.id === current?.id && "bg-accent-soft font-medium text-ink")}>{v.title}</Link></li>)}
            </ul>
          </nav>
        )}
      </div>
    </>
  );
}
