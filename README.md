# Spanny Backend

NestJS **modular monolith** for the Spanny roadside assistance + car wash marketplace.
One codebase, two processes: **`api`** (REST + Socket.IO) and **`worker`** (BullMQ jobs).
See `ARCHITECTURE.md` for the full design.

## Layout

```
apps/
  api/                 HTTP + WebSocket process
    src/main.ts          helmet, CORS, /v1 URI versioning, validation, Swagger (/docs), raw body for webhooks
    src/health/          GET /health  (DB + Redis check for the ALB)
    src/realtime/        Socket.IO gateway (JWT handshake, user rooms) + Redis adapter
  worker/              BullMQ consumers only (no HTTP)
    src/processors/      one processor per queue (bookings, dispatch, payments, invoices, ...)
    src/schedules.service.ts  repeating jobs (payment reconciliation every 10 min)
libs/
  core/                infrastructure shared by both processes  → import from '@spanny/core'
    config/              zod-validated env + typed AppConfigService
    prisma/              PrismaService (use $queryRaw for PostGIS / FOR UPDATE)
    redis/               shared ioredis client (REDIS token) + all key builders (§5)
    queue/               BullMQ connection, queue + job names
    auth/                global JWT guard, @Public / @ForAudience / @Roles / @CurrentUser
    http/                global exception filter, @IdempotencyKey()
    money/               paise helpers (money is always BIGINT paise)
  modules/             business modules (§3)          → import from '@spanny/modules'
    auth, customers, addresses, vehicles, catalog, pricing, providers, availability,
    bookings, dispatch, tracking, payments, wallets, invoices, reviews, referrals,
    notifications, support, admin
prisma/schema.prisma   generated from the DB by `prisma db pull`
db/init/               SQL run by docker-compose on first DB start
```

Each business module is currently an empty `XModule` + `XService`. Build the APIs by adding
controllers inside each module, using the route prefixes below.

| Prefix | Guard | Example |
|---|---|---|
| `/v1/c/*` | `@ForAudience('customer')` | `@Controller('c/bookings')` |
| `/v1/p/*` | `@ForAudience('provider')` | `@Controller('p/jobs')` |
| `/v1/admin/*` | `@ForAudience('admin')` + `@Roles(...)` | `@Controller('admin/config')` |
| `/v1/public/*` | `@Public()` | `@Controller('public/faqs')` |
| `/webhooks/*` | `@Public()` + HMAC check, `version: VERSION_NEUTRAL` | `@Controller({ path: 'webhooks', version: VERSION_NEUTRAL })` |

Every route requires a JWT unless it is marked `@Public()`.

## Getting started (Windows, no Docker)

Requires Node 22, PostgreSQL 16 (service `postgresql-x64-16`) and Memurai (Redis for Windows).
One-time, as the `postgres` superuser (e.g. in pgAdmin's Query Tool):

```sql
CREATE ROLE spanny LOGIN PASSWORD 'spanny' CREATEDB;
CREATE DATABASE spanny OWNER spanny;
```

```bash
npm install
npm run db:setup        # applies db/init/01-schema.sql, then prisma pull + generate
npm run start:api       # http://localhost:3000/health, /docs
npm run docs:export     # (api running) writes docs/openapi.json for the frontend
```

PostGIS is not installed locally yet (not needed for auth). Add it with Stack Builder before the
map and dispatch features. Login API docs for the apps: [docs/API-LOGIN.md](docs/API-LOGIN.md).

## Getting started (Docker)

Requires Node 22 and Docker.

```bash
npm install                      # also runs prisma generate
cp .env.example .env             # already done once; edit as needed

# 1. Database: put the schema in place, then start Postgres+PostGIS and Redis
cp path/to/schema.sql db/init/01-schema.sql
npm run db:up

# 2. Generate Prisma models from the live schema
npm run prisma:pull && npm run prisma:generate

# 3. Run (two terminals)
npm run start:api                # http://localhost:3000/health, /docs
npm run start:worker
```

`db/init` only runs on an **empty** volume. To reload the schema, run `docker compose down -v` and then `npm run db:up`.

## Scripts

| Script | What it does |
|---|---|
| `start:api` / `start:worker` | watch mode |
| `build` | webpack bundles to `dist/apps/{api,worker}/main.js` |
| `start:api:prod` / `start:worker:prod` | run built bundles |
| `typecheck`, `lint`, `format`, `test` | quality checks |
| `prisma:pull`, `prisma:generate` | sync Prisma with the database |

## Deploy

One Docker image serves both ECS services. `CMD` defaults to the api. For the worker service, override the command with `node dist/apps/worker/main.js`.
