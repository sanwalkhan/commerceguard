# Deploy to Vercel

You need a Vercel account and a hosted PostgreSQL database, such as Neon from the Vercel Marketplace.

**1. Put the code on GitHub.** First check that no secret is staged. This should print nothing:

```powershell
git add .
git diff --cached --name-only | Select-String "\.env" | Select-String -NotMatch "example"
```

Then commit and push to a private repository.

**2. Create the tables.** Put the hosted database's direct (non-pooled) connection string in `DIRECT_DATABASE_URL` in `.env.local`, then:

```powershell
npm run db:deploy
```

Expect `All migrations have been successfully applied`. Remove the line afterwards if you want local commands to use your local database.

**3. Import the repository** at vercel.com/new. The defaults are right.

**4. Add environment variables** before the first deploy:

| Name | Needed | Value |
| --- | --- | --- |
| `PRICEMEND_API_KEY` | Yes | Your key |
| `DATABASE_URL` | Yes | The pooled connection string |
| `APP_PASSWORD` | Yes | 12 or more characters |
| `SESSION_SECRET` | Yes | 32 or more random characters |
| `CRON_SECRET` | Yes | 16 or more random characters |
| `OPENAI_API_KEY` | For the assistant | Your key |
| `OPENAI_MODEL`, `OWNER_EMAIL`, `PRICEMEND_TIMEOUT_MS` | No | See `.env.example` |

To make a secret:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Without `APP_PASSWORD` and `SESSION_SECRET`, a production build shows a setup notice and serves nothing else. Otherwise anyone with the address could spend your quota.

**5. Deploy, then check.** Sign in, open Settings and select "Test connections". All five should pass.

## Later

- **Schema changes:** run `npm run db:deploy` before deploying code that needs them.
- **Clean-up job:** `vercel.json` runs `/api/cron/purge` daily. See it under Cron Jobs in the project.
- **Uptime monitor:** `GET /api/live` needs no sign-in and calls nothing.
- **Logs:** one JSON object per line, with a `requestId` that also appears in error responses.
- **Automatic checks:** `.github/workflows/ci.yml` runs every test on each push to `main`. It needs no keys.
- **Open the app for a short demo:** set `PUBLIC_ACCESS=on` and redeploy. Anyone with the address can then run checks, spend your quota and delete records. Remove it and redeploy to lock the app again; the password stays the same.
- **Sign everyone out:** change `APP_PASSWORD` or `SESSION_SECRET`.
- **Sign-in limits:** 8 wrong passwords from one address, or 100 overall, in 10 minutes. At the overall limit you wait too.
