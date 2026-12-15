# AI search: design for the owner's approval

Tracker 4.3 and step 26, decision 9 (7 Dec 2026): build real AI search before go-live, easy to use, effective and accurate, very high priority. This is the short design the decision asks for:
- what it understands;
- how accuracy is measured;
- the model and its running cost;
- the decisions only the owner can make (section 9).

Nothing here is built yet.

## 1. Where it stands today

`/ai-search` takes a sentence and runs it through `lib/ai-concierge.ts`. That file is a keyword parser, not AI:
- it looks for words like "rent", "buy" and "pool";
- it matches a fixed list of about 20 place names;
- it reads prices like "R2.5m" or "R15k pm".

It then scores the whole catalogue in the browser. It works for tidy sentences and misses everything else:
- suburbs that are not on its list;
- misspellings and nicknames ("PTA", "Jozi", "Umhlanga Rocks");
- ranges ("between 1.8 and 2.2 million");
- negations ("no stairs");
- comparisons ("at least 200 m²");
- Afrikaans.

The page's wording is honest (2.2): it does not claim more than it does.

## 2. What it will understand

One sentence or a few, in English or Afrikaans, typed or pasted. Each part maps to the filters the site already has (`lib/search-criteria.ts`) or to soft preferences.

| People write | It becomes |
| --- | --- |
| "to rent", "huur", "per month", "R15k pm" | Rent or buy (a monthly figure means rent) |
| "under 2.5 mil", "R1.8m to R2.2m", "max 15k" | Price range |
| "Waterkloof", "PTA east", "near Menlyn", "southern suburbs, Cape Town", misspelt names | Known suburbs, cities and provinces (`lib/location-data.ts`). If a name is ambiguous it asks which one; if it is unknown it says so |
| "3 bed 2 bath", "double garage", "at least 200 m²" | Bedrooms, bathrooms, parking, floor size |
| "townhouse", "flat", "freehold house", "in an estate" | Home type |
| "pool", "pet friendly", "solar", "inverter", "borehole", "fibre", "furnished" | Features the listing form records |
| "quiet street", "close to schools", "sea views" | **Soft preferences.** They only rank homes whose own description says so, and they never filter or invent |
| "levies under R2,000" | Living-cost limits, once the fields from 3.10 exist; until then it says it can't check them |

It never answers from anything but the live listings. No home, price, distance or fact is made up.

## 3. How it works

1. **Understand.** The server route `POST /api/ai-search` sends the sentence to the model with a fixed system prompt. The prompt holds:
   - the filter schema;
   - the list of known places;
   - examples.

   Structured outputs (`output_config.format` with a JSON schema) guarantee the reply is valid filters plus soft preferences. The fixed part of the prompt is cached, so only the sentence is paid at full price.
2. **Filter.** The filters run on the catalogue with the same `matchesCriteria` that `/search` and the saved-search e-mails use. "AI found it" and "search found it" can therefore never disagree.
3. **Rank and explain.** For the top 8 homes the model gets only the listings' own fields and writes one line on why each fits, citing those fields. It reports which of the person's wishes each home does not meet. The listing text is treated as data, never as instructions: the output is checked against the schema and against the listing ids that were sent, and anything else is dropped.
4. **Show.** The page shows what it understood as chips ("For sale · Pretoria east · up to R2.5m · 3+ beds · pool"). The person can remove or change any chip, which re-runs step 2 only, at no model cost. Then the results with their reasons, and "show this on the normal search" keeps the same filters.
5. **Nothing found.** It says which filter emptied the list and offers to relax it ("12 homes if the price goes to R2.8m").

**Fallbacks.**
- If the model is unavailable, slow (over 4 s) or over budget, the current keyword parser answers. The page says the answer is "basic search".
- If the safety system declines a request (rare for property searches), the same fallback applies.

## 4. Model and running cost

The Claude API, through the official TypeScript SDK (`@anthropic-ai/sdk`). The key is an App Hosting secret like the e-mail key, and nothing reaches the browser. Prices are Anthropic's published API rates in US dollars per million tokens; rand amounts assume R18 to the dollar.

| Model | Input / output | Cached input | Estimated cost per search | 10,000 searches a month | 50,000 a month |
| --- | --- | --- | --- | --- | --- |
| Claude Opus 5.5 (most accurate) | $4 / $20 | $0.20 | about $0.03 (R0.55) | about R5,400 | about R27,000 |
| Claude Sonnet 5.5 | $2 / $10 | $0.10 | about $0.015 (R0.27) | about R2,700 | about R13,500 |
| Claude Haiku 5.5 (fastest, cheapest) | $0.10 / $0.50 | n/a | about $0.0015 (R0.03) | about R270 | about R1,350 |

**How the estimate is built**, per search:
- **The understanding call:** about 3,000 cached prompt tokens, 50 tokens of question, and about 500 output tokens. Thinking can't be switched off on these models, so it is run at low effort, and its tokens are billed as output.
- **The explaining call:** about 2,000 tokens of listing fields, a cached prompt, and about 600 output tokens.
- **Chip edits** cost nothing.
- **Repeated sentences** cost nothing: the understanding is cached for a day under the normalised sentence.

These are estimates. The evaluation in section 5 measures the real token counts, and those replace this table before anything goes live.

**Keeping cost bounded:**
- 20 searches a minute per visitor;
- 300 characters per question;
- a monthly spend cap. When it is reached the site switches to basic search and the Resolution Center raises an issue.
- the existing site switch `aiSearch` turns the feature off at once.

## 5. How accuracy is measured (the go-live bar)

An evaluation set kept in the repo:
- **Understanding:** 200 sentences, written the way South Africans search, each with the filters it should produce:
  - 30 in Afrikaans;
  - 30 with misspellings or nicknames;
  - 20 that should ask for clarification;
  - 20 that ask for something the site can't check.
- **Ranking:** 40 sentences run against a fixed test catalogue of about 60 listings, each marked with the homes that should come first. This is the emulator seed (`scripts/seed-emulators.mjs`, #48) extended with realistic listings. It runs on the emulators, never on live data.

**Go-live bar**, measured per model:

| Measure | Bar |
| --- | --- |
| Rent or buy, price, bedrooms right | 97% of sentences |
| Place resolved to the right suburb, city or province (or a clarifying question asked) | 93% |
| Features right | 90% |
| Homes that should be found appear in the first 8 | 90% |
| A reason states a fact the listing doesn't contain | **0 cases** |
| Time to results (95th percentile) | under 2.5 s |

The cheapest model that clears the bar is the one that ships. Running the set once on all three models costs about $10 (R180), and it runs only with the owner's OK. After launch, the console shows:
- searches a day;
- the share with no results;
- the share of chips people removed (a sign the understanding was wrong);
- spend against the cap.

## 6. Privacy (POPIA)

- **Cross-border processing.** The search sentence is sent to Anthropic's API, which is outside South Africa. The privacy notice must say so (cross-border transfer, POPIA section 72), so this needs the POPIA reviewer (2.4).
- **Not stored with who asked.** The sentence is never stored with the account or the IP address.
- **Kept for improvement only with the owner's OK** (section 9): anonymised sentences for 30 days, for the evaluation set.
- **Terms to confirm.** Before go-live, confirm the API account's data-retention and no-training terms in writing. This design does not assume them.
- **People are told** under the search box that typing personal details is not needed.

## 7. Security

- **Server route only.** The key stays on the server; the route is rate-limited, and App Check is added when 2.9 lands.
- **Prompt injection.** A listing's description can contain anything, so the model's output is limited to:
  - known listing ids;
  - the schema's fields;
  - short reason text.

  Free text that names homes not sent is discarded.
- **No actions.** The model has no tools and cannot act: it only reads a sentence and listing fields and returns JSON.

## 8. Build plan (one pull request each, after approval)

1. **Evaluation set and harness.** No model calls until the owner approves the R180 run.
2. **Server route with understanding,** behind the site switch, with the keyword-parser fallback and the spend cap.
3. **Explanations,** plus the honesty check from section 5.
4. **The page:** chips, results and reasons, "nothing found" help, phone layout, keyboard and screen reader.
5. **Console:** usage, spend and the no-result share, and the cap setting in Maintenance.

## 9. Decisions for the owner

1. **Model.** Let the evaluation pick the cheapest model that clears the bar (recommended), or fix one now (table in section 4).
2. **Monthly spend cap** for AI search, for example R3,000. Above it, the site falls back to basic search for the rest of the month.
3. **Anonymised search sentences:** keep them for 30 days to improve the evaluation set (yes / no).
4. **Languages at launch:** English and Afrikaans (recommended), or English only.
5. **API account:** who opens the Anthropic API account and holds its billing. The key becomes an App Hosting secret, set by the owner, as with the e-mail key.
