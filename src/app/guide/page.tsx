import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/app-nav";
import { CopyBlock } from "@/components/copy-block";
import { Panel, Status } from "@/components/primitives";
import { ThemeSwitch } from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import type { Tone } from "@/lib/views";

export const metadata: Metadata = { title: "User guide", description: "What CommerceGuard does, how to try it in five minutes, and how to read its answers." };

const SAMPLE = `Product name,Brand,Model,Quantity,Cost,Selling price
Rechargeable hand warmer,CLAM Outdoors,OCH01,40,12,24.99
PowerCore 10000 power bank,Anker,A1263,25,14,27
Window air conditioner 8000 BTU,Frigidaire,GHWQ085WD1,5,220,350
Plain wooden pencil,,,500,0.10,0.50`;

const SECTIONS = [
  ["what", "What it does"],
  ["try", "Try it in five minutes"],
  ["pages", "What each page is for"],
  ["results", "How to read a result"],
  ["list", "Preparing your own list"],
  ["assistant", "How the assistant stays honest"],
  ["limits", "What it can't tell you"],
  ["built", "How it's built"],
] as const;

function Part({ id, children }: { id: (typeof SECTIONS)[number][0]; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 space-y-3 border-t pt-8">
      <h2 id={`${id}-title`} className="text-lg font-semibold">{SECTIONS.find((s) => s[0] === id)![1]}</h2>
      {children}
    </section>
  );
}

function Step({ title, page, href, calls, children, expect }: { title: string; page: string; href: string; calls: string; children: React.ReactNode; expect: React.ReactNode }) {
  return (
    <li>
      <Panel className="px-5 py-4">
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-0.5 text-sm text-ink-3">On <Link href={href} className="rounded-sm text-link underline underline-offset-2">{page}</Link>. Uses {calls}.</p>
        <div className="mt-3 space-y-2">{children}</div>
        <div className="mt-4 border-t pt-3">
          <p className="text-sm font-semibold">What you should see</p>
          <div className="mt-1 text-ink-2">{expect}</div>
        </div>
      </Panel>
    </li>
  );
}

const Inputs = ({ items }: { items: [string, string][] }) => (
  <dl className="divide-y">
    {items.map(([k, v]) => <div key={k} className="grid gap-x-6 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]"><dt className="text-sm text-ink-3">{k}</dt><dd>{v}</dd></div>)}
  </dl>
);

const PAGES: [string, string, string][] = [
  ["/stock", "Stock check", "Check up to 100 products for recalls at once, and see how much money is tied up in the risky ones."],
  ["/assistant", "Commerce assistant", "Ask in plain words. It looks things up before it answers and shows the facts it used."],
  ["/returns", "Returns and refunds", "Whether an item can go back, the last day, the fees, and the store's own exceptions."],
  ["/recalls", "Product recalls", "One product against US consumer, food, drug, medical device and vehicle recall notices."],
  ["/duty", "Tariffs and imports", "An estimate for goods entering the US, the UK or an EU country, with each charge listed."],
  ["/retailers", "Retailer policies", "A store's return and price rules, with quotes and the date each page was read."],
  ["/investigations/new", "Product investigation", "Several of these checks for one product, on one page you can come back to."],
  ["/investigations", "Investigation history", "Every check you've run. Search, filter, reopen or delete it."],
  ["/products", "Saved products", "Products you've checked before, ready to check again without retyping."],
  ["/usage", "API usage", "How many Pricemend calls the app has made, and any that failed."],
];

const RESULTS: [Tone, string, string][] = [
  ["critical", "Don't sell", "The barcode, or the brand and model together, match a recall. Set the item aside and follow the notice. Some recalls cover only certain serial numbers or dates, so check the unit too."],
  ["caution", "Check first", "Only some details match. Open the notice and compare the label. If it says the model number is in the notice, hold the item back until you've checked. When a match is only possible, the app also reads the official CPSC notice, and says if your model is listed or left out."],
  ["neutral", "Likely a different model", "The official notice names other models, or leaves yours out. Less urgent, but not proof the product is safe."],
  ["neutral", "No recall found", "Nothing matched. That isn't proof the product is safe: a recall can be new, or published under another name."],
  ["neutral", "Not checked", "There wasn't enough to look up, or the lookup failed. Treat it as unchecked."],
];

const TERMS: [string, string][] = [
  ["Most items can be returned until…", "The store's general date. Its exceptions are listed underneath, because some products get less time."],
  ["This store has its own rule for…", "The category you typed has a different window. The store's rule is shown instead of the general date."],
  ["At least", "The date is safe to act on, but your real last day may be later. This happens for paid members during the holidays."],
  ["Not stated", "The source doesn't say. It never means free or allowed."],
  ["Provisional duty", "Customs needs one more detail, usually a longer tariff code, before the figure is firm."],
];

export default function GuidePage() {
  return (
    <>
      <a href="#guide" className="sr-only z-50 rounded-md bg-accent px-4 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <header className="sticky top-0 z-20 border-b bg-rail">
        <div className="mx-auto flex h-14 max-w-[76rem] items-center justify-between gap-4 px-4 sm:px-8">
          <Link href="/guide" aria-label="CommerceGuard user guide" className="rounded-md"><Brand /></Link>
          <div className="flex items-center gap-2"><ThemeSwitch className="hidden sm:flex" /><Button asChild size="sm"><Link href="/">Open the app</Link></Button></div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[76rem] gap-x-14 px-4 py-9 sm:px-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="mb-9 lg:sticky lg:top-20 lg:mb-0 lg:self-start">
          <ThemeSwitch className="mb-5 sm:hidden" />
          <p className="text-sm text-ink-3">On this page</p>
          <ul className="mt-2 grid gap-x-6 sm:grid-cols-2 lg:grid-cols-1">
            {SECTIONS.map(([id, title]) => <li key={id}><a href={`#${id}`} className="block rounded-sm py-1 text-sm text-ink-2 hover:text-ink hover:underline">{title}</a></li>)}
          </ul>
        </nav>

        <main id="guide" className="max-w-[44rem] min-w-0 space-y-9">
          <div>
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-[-0.015em] sm:text-[2rem]">Find out what you shouldn&apos;t be selling, before a customer does</h1>
            <p className="mt-3 text-ink-2">CommerceGuard is for small resellers. Paste a stock list and it shows which products match a safety recall, which need a closer look, and how much of your money is in them. It also answers questions about returns, store policies and import duty.</p>
          </div>

          <Part id="what">
            <p>The facts come from <a href="https://pricemend.com" target="_blank" rel="noopener noreferrer" className="rounded-sm text-link underline underline-offset-2">Pricemend<span className="sr-only"> (opens in a new tab)</span></a>, a service that keeps recall notices, store policies and tariff rates in a form software can use. CommerceGuard turns those facts into a decision for a shop owner: sell it, hold it, send it back, or check the label first.</p>
            <p>Results show where they came from, so you can open the official page and check for yourself. CommerceGuard is an independent project and isn&apos;t run by Pricemend.</p>
          </Part>

          <Part id="try">
            <p>If the app asks for a password, use the one you were sent. All five steps use about 15 Pricemend calls from a limited plan, so please run each one once. The results below were seen on December 25, 2026, and will change as notices and policies do.</p>
            <ol className="space-y-4">
              <Step title="1. Check a stock list" page="Stock check" href="/stock" calls="4 calls" expect={
                <ul className="list-disc space-y-1 pl-5 marker:text-ink-3">
                  <li>Hand warmer and power bank under <strong className="font-medium text-ink">Don&apos;t sell</strong></li>
                  <li>Air conditioner also under <strong className="font-medium text-ink">Don&apos;t sell</strong>. It&apos;s a Frigidaire, but its recall was published under the maker&apos;s name, Midea. The app found the model in the official notice</li>
                  <li>Pencil under <strong className="font-medium text-ink">No recall found</strong></li>
                </ul>
              }>
                <p>Paste this into the box, keep USD, and press Check for recalls. The products are real. The quantities and prices are made up.</p>
                <CopyBlock text={SAMPLE} label="Sample stock list" />
              </Step>
              <Step title="2. Return something as a paid member" page="Returns and refunds" href="/returns" calls="about 3 calls" expect={<p>Returns open until at least January 15, 2027, with the store&apos;s note that members get until January 31.</p>}>
                <Inputs items={[["Store", "Best Buy, United States"], ["Purchase date", "November 1, 2026"], ["Store membership", "Paid member"]]} />
              </Step>
              <Step title="3. Ask about a category with its own rule" page="Returns and refunds" href="/returns" calls="about 3 calls" expect={<p>A warning that Target has its own rule for electronics, and that the 30 days have probably ended. Without the category, most items are open until January 18, 2027.</p>}>
                <Inputs items={[["Store", "Target, United States"], ["Purchase date", "October 20, 2026"], ["Category", "electronics"]]} />
              </Step>
              <Step title="4. Estimate import duty" page="Tariffs and imports" href="/duty" calls="1 call" expect={<p>$3,480.00 in duty and $3,536.57 with fees, with each charge listed.</p>}>
                <Inputs items={[["Tariff code", "6109.10 (cotton T-shirts)"], ["Customs value", "12000"], ["Country of origin", "Vietnam"], ["Importing into", "United States"]]} />
              </Step>
              <Step title="5. Ask the assistant" page="Commerce assistant" href="/assistant" calls="1 to 4 calls" expect={<p>A clear yes with the reason, and a card of facts underneath that comes straight from the lookup.</p>}>
                <CopyBlock text="Is the CLAM Outdoors hand warmer model OCH01 recalled? Can I sell it?" label="Sample question" />
              </Step>
            </ol>
          </Part>

          <Part id="pages">
            <dl className="divide-y">
              {PAGES.map(([href, name, text]) => (
                <div key={href} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
                  <dt><Link href={href} className="rounded-sm text-link underline underline-offset-2">{name}</Link></dt>
                  <dd className="text-ink-2">{text}</dd>
                </div>
              ))}
            </dl>
          </Part>

          <Part id="results">
            <h3 className="font-semibold">Recalls</h3>
            <dl className="divide-y">
              {RESULTS.map(([tone, name, text]) => (
                <div key={name} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]"><dt><Status tone={tone}>{name}</Status></dt><dd className="text-ink-2">{text}</dd></div>
              ))}
            </dl>
            <h3 className="pt-3 font-semibold">Returns and duty</h3>
            <dl className="divide-y">
              {TERMS.map(([name, text]) => (
                <div key={name} className="grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[11rem_minmax(0,1fr)]"><dt>{name}</dt><dd className="text-ink-2">{text}</dd></div>
              ))}
            </dl>
          </Part>

          <Part id="list">
            <p>Copy rows from Excel or Google Sheets and paste them in, or choose a CSV file. An .xlsx file needs saving as CSV first.</p>
            <ul className="list-disc space-y-1.5 pl-5 marker:text-ink-3">
              <li>The first row must hold column names. Use any of: Product name, Brand, Model, Barcode, Lot code, Quantity, Cost, Selling price.</li>
              <li>Each product needs at least a name, a model or a barcode. <strong className="font-medium">Brand and model together</strong> give a much firmer answer than a name.</li>
              <li>Format barcodes as text. Spreadsheets shorten long numbers, and the app refuses a shortened barcode instead of guessing.</li>
              <li>A list holds up to 100 products. Each different product uses one Pricemend call, and the total is shown before you run it.</li>
            </ul>
          </Part>

          <Part id="assistant">
            <p>AI can sound sure and be wrong, so the assistant isn&apos;t trusted with facts:</p>
            <ul className="list-disc space-y-1.5 pl-5 marker:text-ink-3">
              <li>It has to look something up before it answers a factual question.</li>
              <li>Every date, amount, percentage and number of days in its answer is compared with what the lookup returned. If one doesn&apos;t match, the answer is held back.</li>
              <li>The card under an answer is built from the lookup, not written by AI.</li>
              <li>It isn&apos;t allowed to call a product safe because no recall was found.</li>
            </ul>
          </Part>

          <Part id="limits">
            <ul className="list-disc space-y-1.5 pl-5 marker:text-ink-3">
              <li>Recall checks cover US notices only. Meat, poultry, eggs and boats are among the things not covered.</li>
              <li>Duty is an estimate. Customs decides the final amount and the right tariff code.</li>
              <li>The app can only be as right as its data. Open the official page before you act on something that matters.</li>
              <li>It isn&apos;t legal advice.</li>
              <li>Pricemend&apos;s data is cleared after 30 days. What you typed stays until you delete it.</li>
              <li>This site counts visits with Vercel Web Analytics. It records things like the page, country and device, without cookies or names.</li>
            </ul>
          </Part>

          <Part id="built">
            <p>It&apos;s a Next.js and TypeScript app with a PostgreSQL database. Stock lists and single checks use Pricemend&apos;s REST API. The assistant uses Pricemend&apos;s MCP server together with an OpenAI model.</p>
            <ul className="list-disc space-y-1.5 pl-5 marker:text-ink-3">
              <li>API keys stay on the server and never reach the browser.</li>
              <li>Answers from Pricemend are checked against a schema. Something unreadable is shown as failed, never as clear.</li>
              <li>Automated tests run on every change, against a stand-in for Pricemend that refuses the same inputs the real service does.</li>
            </ul>
          </Part>
        </main>
      </div>
    </>
  );
}
