# Career Assist

Personal career agent. Feed it your profile once (skills, experience, preferences);
it pulls job listings on a schedule, ranks them by fit/stretch/odds, and generates
suggested actions — tailored resume + cover drafts, skill-gap quests, concrete next steps.

Not a job board. A wishlist-style agent that works your search for you.

## Stack

Forked from `window-shopping` conventions:

- Frontend: React + Vite + TypeScript (React Query, Zustand)
- Backend: Express + Prisma, Postgres (Neon) with pgvector for embeddings
- LLM: `@anthropic-ai/sdk` (Sonnet for scoring, Opus for artifact generation)
- Deploy: Railway, releases via semantic-release + Conventional Commits

## Layout

```
src/            React frontend
server/         Express API + Prisma + jobs
  src/routes    profile, listings, matches, actions
  src/services  ingest (board adapters), embeddings, matcher, actions
  src/jobs      pull-listings, score-matches (cron entrypoints)
  prisma        schema + migrations
shared/         types shared between frontend and server
docs/           technical-design.md
```

## Getting started

```bash
npm install
npm --prefix server install
cp .env.example .env
cp server/.env.example server/.env
# set DATABASE_URL + ANTHROPIC_API_KEY
npm --prefix server run prisma:generate
npm run dev            # frontend
npm --prefix server run dev   # api
```

See [docs/technical-design.md](docs/technical-design.md) for the full design.
