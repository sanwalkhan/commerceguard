# Pricemend CommerceGuard

CommerceGuard tells resellers which products they shouldn't sell, and checks an item's returns, store rules and import duty. Give it a stock list, a barcode, a store and purchase date, or a tariff code. It asks [Pricemend](https://pricemend.com) and shows each finding next to the source behind it.

**Facts come from Pricemend. AI only explains them.** Findings on every page are built by ordinary code from Pricemend's response. The AI assistant looks things up first, and the server withholds an answer whose figures or recall status do not match what Pricemend returned. The facts themselves are shown beside it.

An independent project. Not affiliated with Pricemend.

## What it does

| Page | Uses |
| --- | --- |
| Stock check | `POST /v1/recalls/check/batch`. A CSV or pasted list of up to 100 products, sorted into Don't sell, Check first, Not checked and No recall found, with the stock value at risk |
| Product investigation | Any mix of the four checks below, run in parallel. One failure does not lose the others |
| Returns and refunds | `GET /v1/eligibility` and `GET /v1/retailers/{id}`. Gives the last day to return and the last day to ask for a price adjustment as two dates |
| Product recalls | `POST /v1/recalls/check`. Confirmed, possible, none found, or not enough information |
| Tariffs and imports | `POST /v1/tariff/duty` and `GET /v1/hts/search`, into the US, the UK and the EU |
| Retailer policies | `GET /v1/retailers/{id}` and `GET /v1/search`, with quotes, read dates and source status |
| Commerce assistant | OpenAI plus Pricemend's MCP server at `/mcp` |
| Dashboard, History, Saved products, API usage, Settings | This app's own database. No invented figures |

## Status

| | |
| --- | --- |
| Tested automatically | 148 unit and integration tests, 24 browser tests, against a local stand-in for Pricemend and OpenAI |
| Checked against live Pricemend | An earlier version passed `npm run verify:live` on 24 December 2026. Run it again: it now also checks return dates at a second store, membership, product lists, and recalls over MCP |
| Not yet run live | Duty into EU countries |

See [known limits](docs/API_INTEGRATION.md#known-limits).

## Set up on Windows

You need [Node.js](https://nodejs.org) 22.12 or later, and PostgreSQL. The commands are for PowerShell, run in the project folder.

**1. Install.** Ends with `Generated Prisma Client`.

```powershell
npm install
```

**2. Get a database.** With Docker Desktop:

```powershell
docker run --name commerceguard-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=commerceguard -p 5432:5432 -d postgres:17
```

A hosted database such as Neon works too. Use its connection string in step 3.

**3. Add your settings.** `.env.local` is git-ignored.

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

Fill in `PRICEMEND_API_KEY`, `OPENAI_API_KEY` and `DATABASE_URL`. For the Docker database above:

```
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerceguard
```

**4. Create the tables.** Ends with `All migrations have been successfully applied`.

```powershell
npm run db:deploy
```

**5. Test against live Pricemend.** Ends with `Everything passed`. Uses about 16 of your API calls.

```powershell
npm run verify:live
```

**6. Start it,** then open http://localhost:3000.

```powershell
npm run dev
```

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|own API only| N[Next.js server]
  N --> C[Pricemend client] -->|REST, bearer key| P[(Pricemend)]
  N --> A[Assistant] --> M[MCP client] -->|Streamable HTTP| P
  A --> O[(OpenAI)]
  N --> D[(PostgreSQL)]
```

```
prisma/                  Schema and migration
src/app/                 Pages and API routes
src/components/          Interface
src/lib/                 Shared by browser and server: validation, view types, formatting
src/proxy.ts             Requires a session on every route
src/server/pricemend/    REST client and response schemas
src/server/interpret/    Turns responses into findings. No AI
src/server/mcp/          MCP client. Depends on nothing else in the app
src/server/assistant/    Model loop, prompt, and the figure check
src/server/services/     Investigations, usage, retention, health
tests/                   Unit, integration, browser, and the stand-in server
.github/workflows/       Runs every check on each push
scripts/verify-live.ts   Checks the app against real Pricemend
```

Built with Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn-style components, Prisma 7, PostgreSQL, Zod, Recharts and the MCP TypeScript SDK.

## More

- [Pricemend integration](docs/API_INTEGRATION.md): endpoints, retries, retention, known limits
- [Assistant and MCP](docs/ASSISTANT_AND_MCP.md)
- [User guide](src/app/guide/page.tsx), served at `/guide` without signing in
- [Deploy to Vercel](docs/DEPLOYMENT.md)
- [Testing](docs/TESTING.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
