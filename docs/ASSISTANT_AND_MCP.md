# Assistant and MCP

## Connection

Pricemend's MCP server is `https://pricemend.com/mcp`, over Streamable HTTP, with an optional `Authorization: Bearer` key. There is nothing to install. The app uses `PRICEMEND_API_KEY`.

Pricemend ignores a wrong key on MCP instead of rejecting it, so a bad key looks like limited data. Test the key with Settings, "Test connections", which uses the REST API.

`src/server/mcp/client.ts` uses the official MCP TypeScript SDK and nothing else from the app, so it can be run alone.

## Why the app calls MCP, not OpenAI

OpenAI can connect to MCP servers itself. This app keeps that on its own server so that:

- your Pricemend key never goes to OpenAI
- only an approved list of 13 lookups is offered (`ALLOWED_TOOLS`); tools that draft claims or notices are left out
- each lookup is logged, and its result is there to check the answer against

Tool names and schemas come from the server at run time.

## How an answer is checked

1. **Facts are read by code.** `facts.ts` turns eligibility, recall and duty lookups into cards using the same code as the other pages. Recall status always comes from the lookup, never the model.
2. The model must return structured output, and must agree with those cards.
3. An "answer" without any successful lookup is sent back once with a lookup required, then refused.
4. `grounding.ts` checks every date, amount, percentage, length of time and tariff code. Each must be in the lookups **as the same kind of figure**: the 20 in a date does not support "20 days". A length of time typed by the user is not evidence.
5. It also rejects calling a product safe, denying or overstating a recall, and claiming no restocking fee or free return shipping when the lookup doesn't say so.
6. The model gets two corrections. After that the wording is withheld and only the cards are shown.
7. Links are shown only if Pricemend returned them. If the model cited none, they are labelled "Links from the lookup".

**What this does not catch:** a real figure of the right kind used for the wrong thing, or a wrong statement in words the checks don't cover. The cards beside the answer are there for that.

Requests use `store: false`. OpenAI still receives the question and the lookup results.

## Model

`OPENAI_MODEL` defaults to `gpt-5.6-terra`. Any model that supports function calling and structured outputs in the Responses API should work.
