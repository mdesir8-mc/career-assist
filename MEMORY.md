# Career Assist — Session Memory / Handoff

Point-in-time handoff for a fresh session rooted in this repo. Last updated 2026-07-14.
Verify code claims against the actual tree before relying on them.

## What this is

Personal career agent for a long-term job search. Feed it your profile once
(skills, experience, preferences); it pulls job listings on a schedule, ranks each
by **fit / stretch / odds**, and generates **suggested actions** (tailored resume +
cover drafts, skill-gap quests, concrete next steps). Not a job board — a
wishlist-style agent, same posture as the `window-shopping` project but for jobs.

v1 is **single-user** (just me). Auth, multi-user, mobile, digest, tracker = later.

Separate repo from window-shopping. Nothing imported across; conventions copied.

## Stack (forked from window-shopping)

- Frontend: React + Vite + TypeScript, React Query, Zustand. Root `src/`.
- Backend: Express + Prisma, Postgres (Railway in prod) with **pgvector**. `server/`.
- LLM: `@anthropic-ai/sdk` — Sonnet (`claude-sonnet-5`) for match scoring,
  Opus (`claude-opus-4-5`) for artifact generation + profile parse.
- Embeddings: Voyage (`voyage-3.5`, 1024-d) for listing/profile prefilter.
- Deploy target: Railway. Releases: semantic-release + Conventional Commits.

## Repo layout

```
src/            React frontend (ProfilePage live; Matches/Listings/Actions UI TODO)
  api/          axios client + React Query hooks (profile.ts only so far)
  pages/        ProfilePage.tsx dossier/intake/editor UI
server/
  src/routes    profile, listings, matches, actions, jobs (all live)
  src/services  ingest/ (ashby, lever, greenhouse, workable, smartrecruiters,
                recruitee, personio, teamtailor, usajobs, adzuna, muse, jobicy,
                remoteok — SourceAdapter interface w/ tier + cross-source dedup
                via fingerprint + canonicalUrl), embeddings (Voyage), matcher
                (Sonnet), actions + profile-parse (Opus), profile-summary
  src/jobs      pull-listings, score-matches (cron entrypoints; live)
  prisma        schema.prisma + migrations/ (pgvector + embeddings applied)
.github/        daily-jobs workflow calls guarded cron endpoints
shared/types.ts shared frontend<->server types
docs/technical-design.md   full design (source of truth for decisions)
```

## State (2026-07-14)

- Git: `main` tracks `origin/main` at `08169d5` (`feat(ingest): add teamtailor
  adapter`). Remote: `https://github.com/mdesir8-mc/career-assist.git`.
- Working tree: auth hardening / roadmap cleanup changes are uncommitted
  (`auth-proxy/`, `server/src/middleware/auth.ts`, `server/src/index.ts`,
  `server/src/services/matcher.ts`, `server/.env.example`, docs). Existing
  `.railway-config-pull-16097/` and `AGENTS.md` are untracked — do not touch
  unless asked.
- Build order (all done):
  1. Scaffold + db + migrations ✅
  2. Profile CRUD + Opus parse + editor UI ✅
  3. Ingest one Ashby board → listings land + embeddings ✅
  4. Match scorer → ranked fit/stretch/odds ✅ (Sonnet 3-axis + pgvector prefilter)
  5. Action generation → resume/cover/quest/next_step from bullet atoms ✅
- Prod (Railway): api + web + auth-proxy + Postgres+pgvector live. Public
  entrypoint is `https://auth-proxy-production-be09.up.railway.app` (nginx Basic
  Auth). Direct API `https://api-production-6a38.up.railway.app` still exists
  for proxy/cron, but private routes now return 401 without Basic Auth; `/api/jobs/*`
  remains guarded by `CRON_SECRET`. Daily-jobs GitHub Action cron live. Prod DB
  seeded with Michael Desir profile (21 skills / 10 bullets / DMV+80k prefs).
  Prefilter+scorer verified end-to-end.
- Ingest sources expansion (Codex-implemented, docs/plan-listing-sources.md):
  9 commits from 213d7b8 to 08169d5. 13 adapters total across 3 tiers with
  fingerprint + canonicalUrl cross-source dedup. Prod pull 2026-07-14 landed
  2013 upserts / 1954 embeddings; scored 50 top-prefilter matches, top hit
  Caterpillar Junior Data Analyst fit=78 odds=55.
- Prod aggregator keys still unset (USAJOBS_API_KEY, MUSE_API_KEY,
  ADZUNA_APP_ID+KEY, TEAMTAILOR_TOKEN). Silent-skip logs them; no ingest until
  keys are added on Railway api service.
- Frontend live in prod through auth-proxy with dossier intake + resume studio;
  matches/actions UI further along than 2026-07-10 note suggested (see git log
  for details). Action Markdown download links and resume PDF downloads are live.
- Type checks pass: `npm run typecheck` and `npx tsc -p server/tsconfig.json --noEmit`.

## Local dev

Throwaway pgvector container (mirrors window-shopping's `ws-throwaway`):

```
docker run -d --name ca-throwaway -e POSTGRES_PASSWORD=ca -e POSTGRES_DB=career_assist \
  -p 5434:5432 pgvector/pgvector:pg16
```

`server/.env` (gitignored) points `DATABASE_URL` at it. Key env vars:
`DATABASE_URL`, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `CRON_SECRET`,
`APP_BASE_URL`, plus one `<SOURCE>_BOARDS` per direct ATS adapter and one
key set per aggregator (see `server/.env.example`). Every source silently
skips when its env is unset — activate what you have keys/slugs for.

Boot:

```
npm install && npm --prefix server install
npm --prefix server run prisma:migrate   # or prisma migrate dev on schema change
npm --prefix server run dev               # API on :3000
npm run dev                               # frontend on :5173 (proxies /api -> :3000)
```

Container `ca-throwaway` may still be running from prior sessions.

## Decisions locked (see docs/technical-design.md)

- **Profile bootstrap** — Opus parses resume PDF text + LinkedIn export into
  skills + atomic experience bullets, then hand-edit. `POST /api/profile/parse`
  (code done; needs `ANTHROPIC_API_KEY` set to run).
- **Embeddings** — Voyage (`voyage-3.5`, 1024-d). Prisma does not model vector
  fields; migrations add raw `vector(1024)` columns on `Listing` and `Skill`,
  then services read/write them with raw SQL.
- **Match engine** — pgvector prefilters unscored listings by profile-summary
  similarity, then Sonnet scores fit/stretch/odds holistically with prose
  rationale and gaps. The earlier graphify skill-adjacency idea was tried and
  reverted; whole-JD skill cosine made fit worse on wrong-fit roles.
- **Three-axis score** — keep fit/stretch/odds separate (badges/radar), never averaged.
- **Ingest sources** — `SourceAdapter { source, tier, fetchAll }` in
  `server/src/services/ingest/`. Tier 1 = direct ATS JSON (ashby, lever,
  greenhouse, workable, smartrecruiters, recruitee, personio, teamtailor).
  Tier 2 = curated aggregators (usajobs, muse). Tier 3 = broad aggregators
  (adzuna, jobicy, remoteok). Cross-source dedup via unique `fingerprint`
  (sha1 company|title|location) + unique `canonicalUrl`; lower tier replaces
  higher on collision. Registry sorted tier-ascending so direct ATS lands
  first. Details in `docs/plan-listing-sources.md`.
- **Actions** — on-demand Opus only (bounded spend). resume/cover/quest/next_step in v1.
- **Cron** — GitHub Actions workflow POSTs `/api/jobs/pull`, then
  `/api/jobs/score`, guarded by `x-cron-secret`.

## Open questions (unresolved)

- **Staleness** — reuse window-shopping's staleness-dot pattern for filled postings.
- **Resume/cover download** — actions API returns text JSON; frontend renders it,
  no download button. Copy-to-clipboard or download-as-md would close the loop.
- **Matcher parse retries** — ~1/56 Sonnet responses non-JSON; try/catch skips
  cleanly but a smarter retry-on-parse-fail would recover them.

## Conventions

- Conventional Commits enforced (semantic-release): `fix: feat: feat!: docs:
  refactor: test: chore:`. Specific subjects, never vague.
- Commit messages end with a `Co-Authored-By:` trailer for the model that
  drove the change (e.g. `Claude Opus 4.7 <noreply@anthropic.com>`).
- Don't push/merge unprompted.

## Notion mirror

Own hub, separate from window-shopping's. Rule: important new `.md` here →
titled child page under the hub; keep edits + Last-updated synced.
- Hub "🎯 Career Assist": page id `395c2a34-81e9-81fc-a03c-e37e45ed4284`
- Technical Design child: page id `395c2a34-81e9-81df-b7f6-fc187bd0069b`
  (mirrors docs/technical-design.md)
- Notion connector sees only shared pages. `plugin:Notion:notion` server needs
  auth; the working connector was used instead.
