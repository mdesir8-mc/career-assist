# Career Assist — Technical Design

First written: 2026-07-06
Last updated: 2026-07-14 (13 listing sources live, USAJobs added, model versions
pinned, score pipeline notes brought in sync)

## Summary

Career Assist is a personal career agent. You feed it your profile once — skills,
experience, preferences — and it works your long-term job search for you: pulls
listings on a schedule, ranks each by **fit / stretch / odds**, and generates
**suggested actions** (tailored resume + cover drafts, skill-gap quests, concrete
next steps). It is not a job board; it is a wishlist-style agent, the same posture
as `window-shopping` but pointed at jobs instead of products.

v1 is single-user (just me). Auth, multi-user, and mobile come later.

## Goals (v1)

- Structured profile richer than a resume: skills (weighted), experience bullets
  (reusable atoms), preferences (hard + soft).
- Ingest listings from public ATS boards (no scraping).
- LLM matching that scores three axes and surfaces concrete skill gaps.
- Suggested actions generated from the profile's bullet atoms.

Explicitly out of scope for v1: auth/multi-user, application-tracker kanban,
daily email digest, network/warm-path finder, mobile app. All are phase 2+.

## Architecture

Forked from `window-shopping` conventions so the infra is familiar:

- **Frontend** — React + Vite + TypeScript, React Query, Zustand.
- **Backend** — Express + Prisma, Postgres with **pgvector**. v1 uses Railway's
  managed Postgres (single-vendor personal build; pgvector 0.8.4 available). The
  design originally called for Neon; Neon is still fine, but not necessary for v1.
- **LLM** — `@anthropic-ai/sdk`. Sonnet (`claude-sonnet-5`) for high-volume
  match scoring via the **Message Batches API** (50% discount) with prompt
  caching on the system + profile blocks. Opus (`claude-opus-4-5`) for
  on-demand artifact generation and one-time resume parse.
- **Deploy** — Railway. Releases via semantic-release + Conventional Commits.
- **Cron** — GitHub Action (`.github/workflows/daily-jobs.yml`) POSTs
  `/api/jobs/pull` then `/api/jobs/score` daily, guarded by `CRON_SECRET` via
  `x-cron-secret` header. Same in-process pattern as window-shopping's daily
  refresh (no separate worker container).
- **Auth (v1)** — public app entrypoint is `auth-proxy` with nginx Basic Auth.
  The proxy serves the private `web` service and forwards `/api/*` to the API;
  `/api/jobs/*` bypasses Basic Auth but still requires `CRON_SECRET`. The API
  also enforces Basic Auth on private data routes when `AUTH_USER` +
  `AUTH_PASSWORD` are configured, so the direct API domain does not expose
  profile/listing/action data unauthenticated.

```
src/            React frontend (Profile, Matches feed, Actions)
server/
  src/routes    profile, listings, matches, actions
  src/services  ingest/ (board adapters), embeddings, matcher, actions
  src/jobs      pull-listings, score-matches  (cron entrypoints)
  prisma        schema + migrations
shared/         types shared frontend <-> server
```

## Data model

See `server/prisma/schema.prisma`. Core tables:

- `Profile` — one row. Has `Skill[]`, `ExperienceBullet[]`, one `Preference`.
- `Skill` — name, level (learning/working/expert), weight (0..1), evidenceUrl.
- `ExperienceBullet` — role, text, tags. **Atoms** reused when generating resumes.
- `Preference` — remote mode, comp floor, industries, company sizes, dealbreakers.
- `Listing` — normalized posting (source, extId, title, company, jdText, url,
  location, tier, fingerprint, canonicalUrl, firstSeenAt, pulledAt). Unique on
  `(source, extId)` for idempotent same-source ingest; `fingerprint` and
  `canonicalUrl` unique for cross-source dedup (see Pipeline / Ingest).
- `Match` — fit / stretch / odds (0..100), rationale, gaps[]. One per listing.
- `Action` — type (resume/cover/quest/next_step), payload (JSON), status.
- `BatchRun` — one row per kicked Anthropic Message Batch (batchId, purpose,
  requestCount, status, endedAt). Lets the next cron harvest a still-pending
  batch from the prior run before kicking a new one.

Embeddings live in `vector(1024)` columns on `Skill` and `Listing` (Voyage
`voyage-3.5`), managed via raw SQL (Prisma models the rest; the vector column
is set/queried outside the typed client). Extensions: `CREATE EXTENSION vector;`
and `CREATE EXTENSION pgcrypto;` (fingerprint backfill uses `digest(...)`).

## Decided

- **Profile bootstrap** — parse an existing resume PDF + LinkedIn export with
  Opus into skills + experience bullets + roles, then hand-edit. Kills the
  cold-start typing friction. Implemented in `services/profile-parse.ts`;
  exposed via `POST /api/profile/parse`.
- **Match engine** — Sonnet scores fit/stretch/odds holistically from the profile
  summary + JD; pgvector prefilters candidates. `fit` = JD skills you already have;
  `stretch` = skills ~1 hop out (learnable adjacents); 3+ hops = wrong-fit.
  - **Prefilter (shipped, 4b-1):** embed the profile as a query vector, score the
    `SCORE_LIMIT` listings nearest it in pgvector first — bounds Sonnet spend on a
    large feed.
  - **Structured skill-adjacency (tried + reverted, 4b-2):** the original plan was
    to reuse **graphify** for a skill-adjacency graph feeding stretch. graphify
    turned out to be a batch KG tool (offline pipeline → `graphify-out/graph.json`),
    a poor fit for per-listing runtime scoring. Tried a lightweight substitute —
    cosine of each profile skill to the JD vector, fed to the matcher as a
    have/near/far block. **Reverted: it regressed quality.** Whole-JD embeddings are
    dominated by generic posting language, so every skill lands in a narrow
    ~0.55-0.71 band that all reads "aligned", which inflated `fit` on wrong-fit
    roles (Linear Product Support 15→25). Sonnet-holistic stretch already captures
    the one real signal (e.g. Airflow standing out for an Airflow role). Revisit
    only with per-JD-skill extraction (needs its own LLM step) or for cross-listing
    gap aggregation (quests). `Skill.embedding` column stays for that future work.

## Pipeline

0. **Bootstrap** (`services/profile-parse.ts`, once) — Opus parses resume +
   LinkedIn export → Profile/Skill/ExperienceBullet rows for review.
1. **Ingest** (`jobs/pull-listings.ts`, daily) — each `SourceAdapter` fetches
   its source and normalizes to `RawListing`; `upsertOne` writes with tri-tiered
   dedup (source+extId → canonicalUrl → fingerprint → insert). Embed each new
   JD via Voyage. Registry sorted tier-ascending so direct-ATS lands before
   aggregators; lower tier wins on collision.
   - **Tier 1 (direct ATS, keyless slug-per-company):** ashby, lever,
     greenhouse, workable, smartrecruiters, recruitee, personio, teamtailor.
     Each reads its own `<SOURCE>_BOARDS` env (Teamtailor also needs
     `TEAMTAILOR_TOKEN`).
   - **Tier 2 (curated aggregators):** usajobs (`USAJOBS_API_KEY` +
     `USAJOBS_UA`), muse (`MUSE_API_KEY`).
   - **Tier 3 (broad aggregators):** adzuna (`ADZUNA_APP_ID` + `ADZUNA_APP_KEY`,
     free tier 250/day), jobicy (`JOBICY_TAG`, no key), remoteok
     (`REMOTEOK_TAG`, no key).
   - Missing env for any source → silent `[source]: skipped — <reason>`; the
     pull continues with whatever's configured.
   - See `docs/plan-listing-sources.md` for the source-by-source rationale and
     dedup design.
2. **Match** (`jobs/score-matches.ts`, after ingest) — two-phase per run.
   Phase 1: harvest any pending Anthropic Message Batch from a prior run
   (`BatchRun.status = "pending"`). Phase 2: prefilter unscored listings by
   cosine similarity to the profile query-vector, cap at `SCORE_LIMIT` (env,
   default 50, prod=300), kick a new batch, persist a `BatchRun` row, inline-
   poll until it ends or the timeout, then harvest results into `Match` rows.
   Batches API = 50% off; prompt caching on the shared system+profile blocks
   keeps repeat cost low.
3. **Act** (`services/actions.ts`, on-demand) — for a saved listing, Opus
   generates a tailored resume/cover from the bullet atoms, a skill-gap quest, or
   a next step. On-demand only, so Opus cost is bounded to listings I actually
   care about.

## Cost control

- **Embeddings**: cheap → run on every new listing. Voyage-3.5 free tier
  covers current volume with a payment method on file.
- **Match scoring**: Sonnet via Message Batches API (50% off), prompt-cached
  system + profile blocks (further ~50% off repeat input tokens). Prefilter
  caps per-run Sonnet spend at `SCORE_LIMIT` listings — top-N nearest the
  profile in embedding space, so a large feed spends the budget on the most
  profile-relevant postings.
- **Artifact generation**: Opus, only on saved listings / explicit request.

Never blind-spend Opus across the whole feed.

## The three-axis score

One blended number hides the interesting signal, so we keep three:

- **fit** — can I do this job today? (skills ∩ requirements)
- **stretch** — does it move me toward where I want to be in ~2 years?
- **odds** — realistically, would I get an interview? (seniority, comp, location)

Rendered as separate badges/radar, not averaged. A high-stretch / medium-fit role
is a *learning target*; a high-fit / low-stretch role is a *safe fallback*.

## Suggested actions taxonomy (v1 + roadmap)

- `resume` / `cover` — tailored drafts from bullet atoms. (v1)
- `next_step` — the single most useful move for this listing. (v1)
- `quest` — a recurring gap across saved listings → a learning suggestion. (v1)
- `warm_path` — someone I know at the company. (phase 2, needs contacts import)
- `prep` — likely interview questions from JD × my gaps. (phase 2)

## Open questions

- ~~**Embedding provider**~~ — resolved: **Voyage** (`voyage-3.5`, 1024-d),
  Anthropic's recommended partner. `EMBED_DIM` = 1024; `vector(1024)` columns on
  `Listing` + `Skill` (migration `add_embeddings`), HNSW cosine indexes.
- ~~**Listing sources**~~ — resolved: layered curated + aggregator. 13 adapters
  across 3 tiers (see Pipeline / Ingest). Cross-source dedup via
  `fingerprint` + `canonicalUrl`; direct-ATS beats aggregator on collision.
  Details in `docs/plan-listing-sources.md`.
- **Staleness** — postings get filled. Reuse window-shopping's staleness-dot
  pattern to flag matches whose listing hasn't been re-seen in N pulls.
- **Long-pull edge timeout** — Railway's HTTP edge times out around 5 min. A
  big first-time pull across all sources can exceed that; the api process keeps
  going server-side but the workflow curl 502s. Idempotent re-fire finishes
  the tail. Split-per-source endpoints or a fire-and-forget kickoff would
  eliminate the false alarm.

## Build order

1. Repo scaffold + db + migrations → server boots, migrate runs. ✅
2. Profile + skill/bullet CRUD → seed my real data. ✅ (CRUD + Opus parse + editor
   UI, verified end-to-end against local pgvector)
3. Ingest one board → rows land, embeddings set. ✅ (Ashby adapter + Voyage
   1024-d embeddings, verified vs local pgvector)
4. Match scorer → ranked list, rationale reads sane. ✅ Sonnet 3-axis scoring
   (`matcher.ts` + `score-matches.ts`). 4b-1 embedding prefilter ✅ (bounds spend).
   4b-2 embedding skill-adjacency tried + reverted (regressed fit — see Decided).
5. Action generation → draft uses my bullets. ✅ Opus on-demand resume/cover/
   quest/next_step (`services/actions.ts`), assembled from bullet atoms; verified
   the resume draws real bullets and the quest targets the match's skill gaps.

## Roadmap

Living list. Grouped by scope, not calendar. Each entry belongs somewhere in
this doc already; the roadmap just orders the "not yet built" side.

### Now — small, unfinished

No small cleanup items currently. Next work starts in v1 product features.

### Product features — v1 scope

- **Staleness dots** — see Open Questions. Flag matches whose listing hasn't
  been re-seen in N pulls; postings get filled and the feed rots otherwise.
- **Match rescoring on profile change** — profile edits leave existing
  matches stale. Provide a "rescore" action that clears matches and lets the
  next cron pick them up, or auto-invalidate on any profile update.
- **Batch API for actions** — only relevant if the user ever generates
  artifacts across many listings at once. Currently on-demand, single-shot.
  Opus batch discount is 50%; not urgent at hand-picked volume.

### Data quality

- **SmartRecruiters count mismatch** — adapter pulls 99 in prod vs 419 upstream.
  Pagination or intentional cap; audit `services/ingest/smartrecruiters.ts`.
- **Aggregator tuning** — Jobicy defaults to `count=50` per call. Bump if you
  want more per source.
- **Dedup effectiveness** — `fingerprint` + `canonicalUrl` uniqueness added;
  worth periodic sanity-check that cross-source duplicates fold.

### Reliability / ops

- **Cron failure alerting** — GitHub Actions failures are silent. Slack or
  email hook when `daily-jobs` fails.
- **Listing retention** — DB grows monotonically. Prune listings not re-seen
  in N days (ties into Staleness dots — same signal).
- **BatchRun cleanup** — one row per daily batch. Auto-prune `ended` rows
  older than 30 days.
- **Observability** — score-matches logs cache/token usage per run to stdout.
  Consider persisting per-run stats (matches scored, tokens spent) to a small
  table for cost trend visibility.

### Phase 2 (out of scope for v1 by design)

Listed in Goals for context; do not build without a scope reset:

- Auth + multi-user
- Application-tracker kanban
- Daily email digest
- `warm_path` action (needs contacts import)
- `prep` action (interview questions from JD × gaps)
- Mobile app

## Local dev

Throwaway pgvector container (mirrors window-shopping's `ws-throwaway` pattern):

```
docker run -d --name ca-throwaway -e POSTGRES_PASSWORD=ca -e POSTGRES_DB=career_assist \
  -p 5434:5432 pgvector/pgvector:pg16
```

`server/.env` points `DATABASE_URL` at it. `npm --prefix server run prisma:migrate`
then `npm --prefix server run dev`. Prod DB is Railway Postgres (linked as a
service, `DATABASE_URL` set via `${{Postgres.DATABASE_URL}}` on the api service).

## Relationship to window-shopping

Shares infra (stack, deploy, release rules) but is a separate repo and product.
Nothing is imported across; conventions are copied, not linked.
