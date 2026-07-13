# Plan — Additional Listing Sources

Author: 2026-07-10 (Opus 4.7 handoff to Codex)
Target: extend ingest beyond Ashby to Lever, Greenhouse, SmartRecruiters,
Workable, Recruitee, Personio, Teamtailor, USAJobs, Adzuna, Muse, Jobicy, RemoteOK.

Existing pattern to preserve:

- `server/src/services/ingest/index.ts` — `BoardAdapter` interface, adapters registry.
- `server/src/services/ingest/ashby.ts` — reference implementation.
- `server/src/jobs/pull-listings.ts` — iterates adapters, upserts via
  `(source, extId)` unique, backfills embeddings via `embedPending()`.
- `server/prisma/schema.prisma` — `Listing` (source, extId, title, company,
  jdText, url, location, pulledAt, embedding).

## 1. Adapter shape refactor

Current `BoardAdapter { source, fetchBoard(slug) }` assumes one company per fetch.
Aggregators query the whole feed at once. Widen the interface:

```ts
// server/src/services/ingest/index.ts
export interface SourceAdapter {
  source: string;                    // matches Listing.source ("ashby", "lever", ...)
  tier: 1 | 2 | 3;                   // 1 = direct ATS, 2 = curated aggregator, 3 = broad aggregator
  fetchAll(): Promise<RawListing[]>; // adapter reads its own env for slugs/queries/keys
}
```

Each adapter file owns its env parsing. `pull-listings.ts` becomes:

```ts
for (const adapter of adapters) {
  const rows = await adapter.fetchAll();
  for (const r of rows) upsertOne(r);   // dedup happens inside upsertOne — see §3
}
```

Keep the existing `BoardAdapter`/`fetchBoard` pattern used by Ashby by having
`fetchAll()` internally split `ASHBY_BOARDS` by comma and call `fetchBoard`.
The registry stays a plain array.

## 2. Adapters to add

Each adapter = one file `server/src/services/ingest/<source>.ts`. All output
`RawListing` (`{ source, extId, title, company, url, location?, jdText }`).

### Direct ATS (tier 1) — public JSON, no key, `<SOURCE>_BOARDS` env

| Source | Endpoint | Notes |
|---|---|---|
| `lever` | `https://api.lever.co/v0/postings/{slug}?mode=json` | Array of postings. `id`, `text` (title), `descriptionPlain`, `hostedUrl`, `categories.location`. |
| `greenhouse` | `https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true` | `jobs[]`, each has `id`, `title`, `content` (HTML — strip), `absolute_url`, `location.name`. |
| `smartrecruiters` | `https://api.smartrecruiters.com/v1/companies/{slug}/postings` | `content[]` — need a second GET per posting for full JD (`/postings/{postingId}`); rate-limit friendly if we lazy-load only when embedding is null. Batch OK. |
| `workable` | `https://apply.workable.com/api/v3/accounts/{slug}/jobs?state=published` | `results[]`. `id`, `title`, `description` (HTML — strip), `application_url`, `location.city/country`. |
| `recruitee` | `https://{slug}.recruitee.com/api/offers/` | `offers[]`. `id`, `title`, `description` (HTML — strip), `careers_url`, `location`. |
| `personio` | `https://{slug}.jobs.personio.de/xml` | XML feed — parse with a light XML parser (add `fast-xml-parser`). `<position>` elements. |
| `teamtailor` | `https://api.teamtailor.com/v1/jobs?filter[company][slug]={slug}` | Requires a public read token via `Authorization: Token token=…` — Teamtailor issues a free "public" one on request. If Codex wants to skip the key path, use per-board public-site scraping. **Marked optional — implement last.** |

Env: `LEVER_BOARDS`, `GREENHOUSE_BOARDS`, `SMARTRECRUITERS_BOARDS`,
`WORKABLE_BOARDS`, `RECRUITEE_BOARDS`, `PERSONIO_BOARDS`, `TEAMTAILOR_BOARDS`
(+ `TEAMTAILOR_TOKEN` if kept). Add each to `server/.env.example` with a one-line
comment and an example slug.

**HTML → text:** several ATSes return HTML. Add a shared helper
`server/src/services/ingest/lib/html-to-text.ts` — small, dependency-free
(strip tags, collapse whitespace). Do not pull `jsdom`.

### Aggregators (tier 2/3) — one endpoint, config-driven, most need a key

| Source | Tier | Auth | Endpoint | Notes |
|---|---|---|---|---|
| `usajobs` | 2 | header `Authorization-Key` + `User-Agent` (email) | `https://data.usajobs.gov/api/search?Keyword={q}&LocationName={loc}&ResultsPerPage=250` | Federal data/analytics gold for a DMV DS candidate. Paginate `Page=1..N` until empty. Env: `USAJOBS_API_KEY`, `USAJOBS_UA`, `USAJOBS_QUERY` (default `"data analyst"`), `USAJOBS_LOCATION` (default `"Washington, DC"`). |
| `adzuna` | 3 | query params `app_id`, `app_key` | `https://api.adzuna.com/v1/api/jobs/us/search/{page}?what={q}&where={loc}&results_per_page=50` | Free 250 calls/day. Env: `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_QUERY`, `ADZUNA_LOCATION`. Track a call counter in-memory per run to stay under the cap. |
| `muse` | 2 | query param `api_key` | `https://www.themuse.com/api/public/jobs?category={cat}&page={n}` | Curated tech companies. Env: `MUSE_API_KEY`, `MUSE_CATEGORIES` (comma list, e.g. `"Data Science,Data and Analytics"`). |
| `jobicy` | 3 | none | `https://jobicy.com/api/v2/remote-jobs?tag=data-science&count=50` | Remote-only. Env: `JOBICY_TAG` (default `"data-science"`). |
| `remoteok` | 3 | none | `https://remoteok.com/api?tags=data` | Public JSON — first array element is metadata, skip. `User-Agent` header required. Env: `REMOTEOK_TAG` (default `"data"`). |

For each aggregator, `extId` = the source-provided id (string-cast). `company`
= the field the source exposes (`companyName` in USAJobs, `company.display_name`
in Adzuna, `company.name` in Muse, `companyName` in Jobicy, `company` in
RemoteOK). Preserve casing but lowercase into the fingerprint (§3).

### `tier: 3` env behavior

An adapter with **empty env / missing key** must return `[]` silently, log a
one-liner `"[source]: skipped — <REASON>"`, and not throw. That way a partial
env only activates the sources it has credentials for.

## 3. Cross-source deduplication

The same posting will hit multiple adapters (Adzuna often re-lists an Ashby
role). `(source, extId)` blocks within-source dupes only.

### Schema additions

Add to `Listing`:

```
fingerprint  String?   @unique              // sha1(lower(company)|lower(title)|lower(location ?? ""))
canonicalUrl String?   @unique              // resolved ATS URL when detectable, else url
tier         Int       @default(3)          // 1/2/3 — from adapter.tier
firstSeenAt  DateTime  @default(now())
```

Both `fingerprint` and `canonicalUrl` are `@unique` so upsert-on-conflict is
atomic. Migration `add_dedup_fields`.

### URL canonicalization

Add `server/src/services/ingest/lib/canonicalize-url.ts`:

- Strip query strings and trailing slashes.
- If the URL host matches an ATS pattern (`jobs.ashbyhq.com`, `jobs.lever.co`,
  `boards.greenhouse.io`, `jobs.smartrecruiters.com`, `apply.workable.com`,
  `*.recruitee.com`, `*.personio.de`), return that URL as canonical.
- Else return null (the aggregator has no direct link → fall back to
  fingerprint dedup).

Adzuna, Jobicy, and RemoteOK usually expose the underlying ATS URL. Follow it
one HTTP HEAD hop if the immediate URL is a redirect wrapper (Adzuna wraps in
`adzuna.com/details/…`).

### Fingerprint

```
fingerprint = sha1(lower(trim(company)) + "|" + lower(trim(title)) + "|" + lower(trim(location ?? "")))
```

Store on every row on insert. Location is included because otherwise a
multi-city posting collapses to one row and loses the DMV-vs-remote distinction
that matters for `odds`.

### Insert logic (`upsertOne`)

Ordered checks per incoming row:

1. **Same source, same extId** → existing upsert path (touch `pulledAt`, no
   embedding re-spend).
2. **`canonicalUrl` match** → row exists on another source. Only overwrite
   fields if the incoming row's `tier` is *lower* than the stored row's
   (direct ATS beats aggregator). Otherwise skip. Do not create a duplicate.
3. **`fingerprint` match** → same posting, no shared URL. Same tier rule as (2).
4. **Otherwise** → insert new row with `firstSeenAt = now()`.

Adapter iteration order in the registry is **tier 1 first, then tier 2, then
tier 3**, so the direct-ATS row lands first and aggregator dupes get filtered.

### Handling schema migration for existing rows

Backfill in the migration:

```sql
ALTER TABLE "Listing" ADD COLUMN "fingerprint" text;
ALTER TABLE "Listing" ADD COLUMN "canonicalUrl" text;
ALTER TABLE "Listing" ADD COLUMN "tier" int NOT NULL DEFAULT 3;
ALTER TABLE "Listing" ADD COLUMN "firstSeenAt" timestamptz NOT NULL DEFAULT now();

-- Backfill fingerprint via a raw SQL function; ok to leave canonicalUrl null.
UPDATE "Listing"
SET "fingerprint" = encode(
  digest(
    lower(trim(company)) || '|' || lower(trim(title)) || '|' || lower(coalesce(trim(location), '')),
    'sha1'
  ),
  'hex'
);
CREATE UNIQUE INDEX "Listing_fingerprint_key" ON "Listing"("fingerprint");
CREATE UNIQUE INDEX "Listing_canonicalUrl_key" ON "Listing"("canonicalUrl") WHERE "canonicalUrl" IS NOT NULL;
```

`pgcrypto` is needed for `digest()` — add
`CREATE EXTENSION IF NOT EXISTS pgcrypto;` at the top of the migration.

## 4. Job runner changes

`server/src/jobs/pull-listings.ts`:

- Replace the double loop with a per-adapter loop that calls `fetchAll()`.
- Collect per-source counts: `{ source, fetched, inserted, deduped, skipped }`.
- Log summary line at the end.
- Order matters — respect tier order; iterate registry in tier-asc order.
- Rate-limit handling: aggregators pass through the existing 429/5xx backoff
  helper (share it with embeddings — extract to `server/src/lib/http-backoff.ts`).

`score-matches.ts`: no change — still picks unscored rows via the prefilter.

## 5. Prod / config hygiene

- `.env.example` gains all new vars, each with a one-line comment.
- `docs/technical-design.md` "Pipeline / Ingest" line updates to name the
  new adapters and tiers. "Listing sources" open question resolves.
- `README` (if it exists at repo root) unchanged; server README optional.

## 6. Tests

For each adapter, add `server/src/services/ingest/__tests__/<source>.test.ts`:

- **Contract test:** hit the real endpoint with a known slug/query and assert
  the response contains at least one `RawListing` with `title`, `company`,
  `extId`, `jdText`. Skip when env missing (`test.skip`).
- **Shape test:** feed a canned response fixture (JSON in
  `__tests__/fixtures/`) and assert the adapter maps fields correctly and
  strips HTML.

For dedup, add `server/src/services/ingest/__tests__/dedup.test.ts`:

- Insert an Ashby row, then a synthesized Adzuna row with the same
  `canonicalUrl` → assert 1 row remains, tier stays 1.
- Same title/company/location, different URL, different source → assert
  `fingerprint` catches it, single row.
- Same title, different location → assert 2 rows.

Run against local pgvector container (`ca-throwaway`).

## 7. Order of implementation for Codex

1. Interface refactor — introduce `SourceAdapter { source, tier, fetchAll }`
   without changing behavior. Migrate Ashby to it. Ship.
2. Add `Listing.fingerprint` + `canonicalUrl` + `tier` migration, backfill,
   update Ashby adapter to populate them. Ship.
3. Add `html-to-text.ts`, `canonicalize-url.ts`, `http-backoff.ts` shared libs. Ship.
4. Add Lever + Greenhouse + Workable adapters (structurally identical to
   Ashby). Ship.
5. Add SmartRecruiters + Recruitee + Personio adapters. Ship.
6. Add USAJobs + Adzuna + Muse adapters. Ship.
7. Add Jobicy + RemoteOK adapters. Ship.
8. Teamtailor last (optional / behind a token). Ship.

Each step is one PR; each step keeps the pipeline runnable end-to-end so
Michael can seed new boards as they land without waiting for the full set.

## 8. Non-goals

- No scraping of Workday, LinkedIn, Indeed, iCIMS, WellFound.
- No dedup by fuzzy JD similarity — cost/benefit doesn't clear for v1. The
  prefilter and matcher already suppress near-dupes downstream.
- No listing-source UI toggle. `ASHBY_BOARDS` and its cousins are personal
  env; toggle at the env level.
