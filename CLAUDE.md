# Career Assist

Personal career agent. See [docs/technical-design.md](docs/technical-design.md).

**Start here:** read [MEMORY.md](MEMORY.md) for current state, decisions, dev setup,
and the next task (build order step 3: ingest one Ashby board).

## release automation

All commits and PR titles follow Conventional Commits (semantic-release decides
patch/minor/major from them).

Allowed types: `fix:` `feat:` `feat!:` `docs:` `refactor:` `test:` `chore:`

Use specific subjects (`feat(matcher): score three axes`), never vague ones.

## conventions

Forked from `window-shopping`: React/Vite frontend, Express/Prisma server, Postgres
+ pgvector, `@anthropic-ai/sdk` (Sonnet scoring / Opus artifacts), Railway deploy.
