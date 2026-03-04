# Sehmat Platform

Interactive experience analytics platform — embed SDK, ingest API, and analytics pipeline.

## Quick Start

```bash
pnpm install
pnpm build
pnpm dev:local
```

Open http://localhost:3100/examples/test-embed.html to test the embed.

## Testing

| Command | Description |
|---------|-------------|
| `pnpm test` | Unit tests (loader, exp-sdk, ingest) |
| `pnpm test:all` | Unit tests + E2E tests (requires ingest-api + ClickHouse; use `pnpm dev:ingest` first, or run in Docker) |
| `pnpm test:docker` | Full suite in Docker: starts Redis, ClickHouse, ingest-api, worker, runs all tests end-to-end |
| `pnpm test:docker:full` | Build stack, then run full test suite in Docker |
| `pnpm sanity` | Build + run all tests (local; E2E skipped if stack not running) |

### Running the Full Test Suite in Docker

One command to run unit tests, API tests, and E2E pipeline tests against the full platform:

```bash
docker compose run --rm test
```

This automatically starts `ingest-api`, `ingest-worker`, `redis`, and `clickhouse` as dependencies, then runs the test container. The test suite validates:

- Unit tests for loader, exp-sdk, and ingest packages
- API tests (health, auth, validation, rate limiting)
- E2E pipeline (POST events → Redis → Worker → ClickHouse)

For manual E2E verification, see [E2E-TEST-MATRIX.md](E2E-TEST-MATRIX.md).

## Docker Compose

```bash
# Start full stack (ingest API, worker, Redis, ClickHouse, Metabase, static)
docker compose up -d

# Verify deployment
pnpm verify:deploy
```

## Project Structure

- `packages/` — Loader SDK, Experience SDK, shared bridge types
- `services/ingest/` — Ingest API, worker, validation, exporters
- `middleware/` — Edge middleware for asset routing
- `tests/` — E2E tests (API + pipeline)
