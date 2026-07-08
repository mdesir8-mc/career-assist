# Career Assist — Technical Design

First written: 2026-07-06
Last updated: 2026-07-06 (build order step 2 done: profile CRUD + parse + UI)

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
- **Backend** — Express + Prisma, Postgres (Neon) with **pgvector**.
- **LLM** — `@anthropic-ai/sdk`. Sonnet for high-volume match scoring; Opus for
  on-demand artifact generation.
- **Deploy** — Railway. Releases via semantic-release + Conventional Commits.
- **Cron** — GitHub Action (or Railway cron) hits guarded job endpoints, same
  pattern as window-shopping's daily refresh.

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
- `Listing` — normalized posting (source, extId, title, company, jdText, url).
  Unique on `(source, extId)` for idempotent ingest.
- `Match` — fit / stretch / odds (0..100), rationale, gaps[]. One per listing.
- `Action` — type (resume/cover/quest/next_step), payload (JSON), status.

Embeddings live in `vector(1024)` columns on `Skill` and `Listing` (Voyage
`voyage-3.5`), managed via raw SQL (Prisma models the rest; the vector column is
set/queried outside the typed client). pgvector enabled once with
`CREATE EXTENSION vector;`.

## Decided

- **Profile bootstrap** — parse an existing resume PDF + LinkedIn export with Opus
  into skills + experience bullets + roles, then hand-edit. Kills the cold-start
  typing friction. See `services/profile-parse.ts` (TODO).
- **Match engine** — reuse **graphify** to build a skill-adjacency graph from the
  profile + saved JDs. `fit` = JD skills you already have; `stretch` = JD skills
  ~1 hop out (learnable adjacents); 3+ hops out = wrong-fit, not stretch. pgvector
  + Sonnet still do candidate prefilter and the prose rationale; graphify supplies
  the structured adjacency the three-axis score reasons over.
  - Graph refresh: **nightly after ingest** to start (reuses the daily cron);
    revisit incremental-per-listing if intra-day freshness matters.

## Pipeline

0. **Bootstrap** (`services/profile-parse.ts`, once) — Opus parses resume +
   LinkedIn export → Profile/Skill/ExperienceBullet rows for review.
1. **Ingest** (`jobs/pull-listings.ts`, daily) — each board adapter fetches a
   company's public ATS JSON, normalizes to `RawListing`, upserts. Embed each JD.
   v1 adapter: Ashby (`posting-api/job-board/{slug}`). Lever + Greenhouse share
   the shape and slot in behind the same `BoardAdapter` interface.
2. **Match** (`jobs/score-matches.ts`, after ingest) — for each unscored listing,
   Sonnet scores fit/stretch/odds and lists gaps; write a `Match`. Once volume
   grows, prefilter by embedding similarity (top-N nearest the profile) to bound
   spend.
3. **Act** (`services/actions.ts`, on-demand) — for a saved listing, Opus
   generates a tailored resume/cover from the bullet atoms, a skill-gap quest, or
   a next step. On-demand only, so Opus cost is bounded to listings I actually
   care about.

## Cost control

- Embeddings: cheap → run on every listing.
- Match scoring: Sonnet, only past an embedding threshold.
- Artifact generation: Opus, only on saved listings / explicit request.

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
- **Listing sources** — which companies' boards to seed first? Curated list of
  target employers, or a broader aggregator (Adzuna / USAJobs) as a second tier?
- **Staleness** — postings get filled. Reuse window-shopping's staleness-dot
  pattern to flag matches whose listing hasn't been re-seen in N pulls.

## Build order

1. Repo scaffold + db + migrations → server boots, migrate runs. ✅
2. Profile + skill/bullet CRUD → seed my real data. ✅ (CRUD + Opus parse + editor
   UI, verified end-to-end against local pgvector)
3. Ingest one board → rows land, embeddings set. ✅ (Ashby adapter + Voyage
   1024-d embeddings, verified vs local pgvector)
4. Match scorer → ranked list, rationale reads sane. ✅ Sonnet 3-axis scoring
   (`matcher.ts` + `score-matches.ts`), verified vs 24 local listings. TODO 4b:
   embedding prefilter + graphify skill-adjacency for structured stretch.
5. Action generation → draft uses my bullets. ✅ Opus on-demand resume/cover/
   quest/next_step (`services/actions.ts`), assembled from bullet atoms; verified
   the resume draws real bullets and the quest targets the match's skill gaps.

## Local dev

Throwaway pgvector container (mirrors window-shopping's `ws-throwaway` pattern):

```
docker run -d --name ca-throwaway -e POSTGRES_PASSWORD=ca -e POSTGRES_DB=career_assist \
  -p 5434:5432 pgvector/pgvector:pg16
```

`server/.env` points `DATABASE_URL` at it. `npm --prefix server run prisma:migrate`
then `npm --prefix server run dev`. Prod DB is Neon (set `DATABASE_URL` there).

## Relationship to window-shopping

Shares infra (stack, deploy, release rules) but is a separate repo and product.
Nothing is imported across; conventions are copied, not linked.
