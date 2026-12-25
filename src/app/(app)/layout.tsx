import { redirect } from "next/navigation";
import { Sidebar, TopBar } from "@/components/app-nav";
import { Notice, Panel } from "@/components/primitives";
import { accessMode } from "@/lib/session";
import { getEnv, isNonLiveSource } from "@/server/env";
import { AppError } from "@/server/errors";
import { log } from "@/server/logger";
import { requireUser } from "@/server/user";

export const dynamic = "force-dynamic";

/** Finds setup problems before any page queries the database, and says how to fix them. */
async function setupProblem(): Promise<string | null> {
  try {
    await requireUser();
    return null;
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") redirect("/sign-in");
    if (error instanceof AppError) return error.message;
    log.error("startup.failed", { error });
    if (error instanceof Error && error.message.startsWith("Invalid environment")) return error.message;
    const missingTable = (error as { code?: string }).code === "P2021";
    return missingTable
      ? "The database is reachable but has no tables. Run npm run db:deploy, then reload."
      : "Can't reach the database. Check DATABASE_URL and that PostgreSQL is running, then reload.";
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const problem = await setupProblem();
  if (problem) {
    return (
      <main className="mx-auto max-w-xl px-5 py-20">
        <Panel className="p-6"><h1 className="text-xl font-semibold">CommerceGuard needs setting up</h1><p className="mt-2 text-ink-2">{problem}</p></Panel>
      </main>
    );
  }
  return (
    <div className="lg:flex">
      <a href="#main" className="sr-only z-50 rounded-md bg-accent px-4 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <Sidebar />
      <div className="min-w-0 flex-1">
        <TopBar canSignOut={accessMode(getEnv()) === "password"} />
        <main id="main" className="px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mx-auto max-w-[76rem]">
            {isNonLiveSource(getEnv()) && (
              <div className="mb-6"><Notice tone="caution" title="Not live data">PRICEMEND_BASE_URL or PRICEMEND_MCP_URL points somewhere other than pricemend.com. Don&apos;t act on these results.</Notice></div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
