# Troubleshooting

| You see | Do this |
| --- | --- |
| "CommerceGuard needs setting up" | The message names the setting. Edit `.env.local`, then restart: Next.js reads it only at start |
| "The database is reachable but has no tables" | `npm run db:deploy` |
| "Can't reach the database" | Start it with `docker start commerceguard-db`, and check `DATABASE_URL` |
| "Sign-in isn't set up yet" | Set both `APP_PASSWORD` (12+) and `SESSION_SECRET` (32+). Setting only one is treated as a mistake |
| "Pricemend did not accept the API key" | Copy the key again, without quotes or spaces |
| "Your Pricemend plan does not cover this lookup" | A trial opens a fixed number of stores. Best Buy is an open example |
| "Pricemend's call limit has been reached" | See your remaining calls in Settings, "Test connections". A trial has 200 |
| "in a format this app does not recognise" | Pricemend's response changed. Run `npm run verify:live` to see which field, then update `schemas.ts` |
| A recall match with no notice details | The list has a name or shape the app did not recognise. Open "Show full response", then update `interpret/recall.ts` |
| "OpenAI does not offer the configured model" | Set `OPENAI_MODEL` to one your account can use |
| "Answer withheld" | The answer contained a figure Pricemend did not return. Ask about one store or product at a time |
| "Not live data" | `PRICEMEND_BASE_URL` or `PRICEMEND_MCP_URL` is not pricemend.com |
| `npm install` fails while Prisma downloads an engine | A firewall is blocking binaries.prisma.sh |
