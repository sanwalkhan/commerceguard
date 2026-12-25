# Testing

| Command | Checks | Needs |
| --- | --- | --- |
| `npm run typecheck`, `npm run lint` | Types and code rules | Nothing |
| `npm run test:unit` | Validation, parsing, interpretation, retries, redaction, figure check | Nothing |
| `npm test` | Those, plus services, database and MCP | Test database |
| `npm run test:e2e` | The production build in a browser | Test database, build, browser |
| `npm run verify:live` | The app's client against real Pricemend | Your key |

Without a test database, `npm test` skips the service tests and says so.

## Test database

Its data is deleted on every run, so never use your real one.

```powershell
docker exec commerceguard-db createdb -U postgres commerceguard_test
Set-Content .env.test.local "TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerceguard_test"
$env:DIRECT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/commerceguard_test"
npm run db:deploy
Remove-Item Env:DIRECT_DATABASE_URL
npm test
```

## Browser tests

```powershell
npx playwright install chromium
npm run build
npm run test:e2e
```

`layout.spec.ts` opens every page at 17 widths from 320 to 2560 pixels, in light and dark, and fails if anything runs off the screen or is cut off. It also runs the axe accessibility rules on every page in both themes.

These also fail if the browser logs an error, contacts any other host, or receives an API key.

## Live and stand-in data

Automated tests use `tests/stub/server.ts`, which imitates Pricemend's REST and MCP servers and OpenAI with an invented store. It refuses the same inputs the real service refuses, checked live on 24 December 2026. Nothing in `src/` imports it, and the app has no mock mode. If the app is pointed at any host but pricemend.com, every page shows "Not live data".

`verify:live` includes the first real test case: Best Buy, bought 2026-11-01, expecting the deadline 2027-01-15. If Best Buy changes its policy, that check will fail and say so.
