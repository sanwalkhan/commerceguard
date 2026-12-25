# Pricemend integration

Based on the [OpenAPI document](https://pricemend.com/openapi.json) v1.1.0, the [docs](https://pricemend.com/docs) and the [terms](https://pricemend.com/terms#api), read on 24 December 2026.

## How responses are typed

The OpenAPI document describes requests fully but declares every success response as `{}`, so no useful client can be generated from it. `src/server/pricemend/schemas.ts` holds Zod schemas instead, each marked `[live]` (from a real response) or `[docs]` (from a published example or field list).

The schemas are loose on purpose. New fields pass through. Missing ones stay null and appear as "Not stated", because Pricemend documents null as "unknown, never free and never a default". A response that cannot be understood fails that check with a clear message.

| Call | Basis |
| --- | --- |
| Every other endpoint the app calls | Live response, 24 December 2026 |
| `POST /v1/recalls/check/batch` | Request documented, answer not |
| `POST /v1/tariff/duty` into EU countries | Assumed to match the UK answer |
| `store_return` on recall checks | Documented name only |

## Decisions worth knowing

**Pricemend's `deadline` is not always the return deadline.** `eligible`, `deadline`, `expired` and `window_days` describe the remedy it recommends. Target has 14 days for a price match and 90 to return most items. For a purchase on 20 October 2026 it answers `eligible: false`, `deadline: 2026-11-03`, while returns stay open into January. So each returns check also reads the store's record:

- If `window_days` equals the price-match window but the store's return window is different, the date is treated as the price-match deadline only.
- The return date is then the store's window counted from the purchase date, and the page says CommerceGuard worked it out.
- If the store's record is missing or has no single window, the answer is "not known", never "no".

**Membership is yes or no.** Pricemend treats any text in `member_tier` as a paid member. The app sends it only when the user says yes and the store has a member window.

**Categories are sent only to stores that list them.** Others refuse the whole request. The store's own exceptions are shown with every returns answer.

**Conditions** are limited to `unopened`, `opened` and `used`, the only ones Pricemend accepts.

**Recall signals are read cautiously.** When the verdict and match level disagree, the more serious one wins. "No matching recall found" is never shown in green, and always says it does not prove safety.

**Possible recalls are checked against the official notice.** Pricemend's answer doesn't include the notice text. For CPSC recalls the app reads it from the agency's [public recall service](https://www.cpsc.gov/Recalls/CPSC-Recalls-Application-Program-Interface-API-Information), which needs no key. Only the recall number is sent.

- If the notice names the exact model and the brand, a possible match becomes "Don't sell".
- If it names the model only to leave it out, the page says so. The product moves to "Likely a different model" and is never called safe.
- If every notice names other models, it goes in the same group. Close variants, and notices that cover a range or list no models, stay under "Check first".
- The dashboard also reads CPSC notices from 30 days before each list was checked until now, and warns if one names a product's brand and model but wasn't in Pricemend's answer. Read at most every six hours, with no Pricemend calls. It shows when the page is opened; nothing is emailed.
- Models under 4 characters, or under 5 when all digits, are not judged. They turn up as quantities.
- If the service can't be reached, Pricemend's answer stands. Notices are kept in memory for a day.
- "Show full response" still shows Pricemend's answer alone.

**A list is matched to its results or not shown at all.** The batch answer's format is not published. `interpret/stock.ts` needs exactly one result per product, and follows index numbers if there are any. Anything else is refused, because a result beside the wrong product is worse than none.

**Quota is shown before it is spent.** Each product in a batch is one call, whether alone or together. The app counts different products, pays once for repeats, and shows the number on the button. Lists are not re-checked automatically for the same reason.

**Duty is never calculated here.** Every amount is Pricemend's. If there is no total, the app says so. If Pricemend returns a total but reports `complete: false` or lists `needs`, the app calls it "Provisional" and shows what is missing.

**You choose the tariff code.** Pricemend's `POST /v1/import/check` can classify a description, but the code decides the duty. The app offers search matches to pick from instead.

**Odd barcodes are allowed.** Pricemend's own example, `012914601040`, has an invalid check digit. The form warns but still sends it.

## Reliability

| | |
| --- | --- |
| Timeout | 15 s per attempt (`PRICEMEND_TIMEOUT_MS`) |
| Total time | About 20 s for all attempts |
| Retries on GET | Up to 3 attempts after a network error, 408, 429, 500, 502, 503 or 504 |
| Retries on POST | Only after 429 or 503, where the server says it did no work |
| `Retry-After` | Honoured up to 5 s. Longer means the quota is used up, so it is reported at once |
| Double submits | Each submit carries an idempotency key, unique in the database |
| Local limit | 90 calls a minute, reserved in the database so simultaneous requests share it. One list of up to 100 may run by itself |

Every call is logged to `ApiUsageLog`: operation, status, duration, attempts. The usage page counts every attempt, and separately the Pricemend calls used. Logs are kept for 180 days. Never keys, headers or bodies.

## Pricemend's terms

- **30-day limit.** A record may be cached for up to 30 days. A daily job clears findings, list results, sources and assistant answers at 29 days, and reads refuse anything over 30 even if the job has not run. What you typed and retailer ids stay.
- **When a plan ends,** cached records must be deleted. Use Settings, "Clear Pricemend data".
- **No redistribution.** The app shows records only to its signed-in user and has no public pages, export or feed. Test fixtures use an invented store.

Terms change. Read them before relying on this summary.

## Known limits

- **The recall list's field name, `recalls`, is not documented.** If it changes, `interpret/recall.ts` looks for the list by its contents.
- **UK and EU preference details** are listed under Pricemend's own names, not laid out specially.
- **Category windows are lightly tested.** The shape of `categories_available` is documented by name only.
- **Delivery dates.** Worked-out dates count from purchase. Some stores count from delivery, which would be later. `POST /v1/purchases/evaluate` accepts a delivery date and may replace this calculation once its answer has been checked live.
- **Product exceptions** such as shorter windows for electronics are shown as text, not applied to the date.
- **Recall coverage is Pricemend's.** It lists meat and poultry (USDA FSIS), boats, aircraft parts, mining gear and respirators as not covered.
- **Lists hold 100 products,** the most one Pricemend request takes. Excel files must be saved as CSV.
- **Margins** are selling price minus cost. Duty, fees and shipping are not included.
- **Single workspace.** One password and one owner. The schema has a `User` table, but there is no sign-up.
