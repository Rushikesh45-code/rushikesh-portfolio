# `@portfolio/api`

Backend API foundation for the Rushikesh Shedage portfolio monorepo (`Express 5` + `Mongoose` + `Zod` + `Pino`).

Currently exposes health and readiness endpoints only (`/api/health` and `/api/ready`). Authentication, admin workflows, and feature endpoints are added in later phases.

## Scripts

Run from `apps/api` or via workspace flags from the repository root:

| Script | Command | Description |
| --- | --- | --- |
| `dev` | `tsx watch src/index.ts` | Start API in watch mode with `pino-pretty` logs |
| `build` | `tsc -p tsconfig.build.json` | Compile TypeScript to `dist/` |
| `start` | `node dist/index.js` | Run compiled production server |
| `typecheck` | `tsc --noEmit` | Run strict TypeScript type-check |
| `test` | `vitest run` | Run Vitest + Supertest suite (no live MongoDB required) |

## Environment Variables

Copy `apps/api/.env.example` to `apps/api/.env` for local overrides (never commit `.env`).

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `4000` | HTTP port (`Render` sets `PORT` automatically) |
| `LOG_LEVEL` | No | `debug` in dev, `info` otherwise | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`) |
| `MONGODB_URI` | Production only | — | MongoDB connection string; optional in dev/test |
| `TRUST_PROXY` | No | `1` | Express `trust proxy` hop count |
| `ALLOWED_ORIGIN` | No | — | Single origin for local dev CORS (e.g. `http://localhost:3000`); ignored in production |

## Health vs Readiness

- **`GET /api/health`** — Liveness check (`200 { "status": "ok", "uptimeSeconds": number }`). Process-only; never touches MongoDB.
- **`GET /api/ready`** — Readiness check (`200 { "status": "ready" }` when MongoDB is connected and `admin().ping()` succeeds; otherwise `503 { "status": "not_ready" }`).

## Running Locally

From the repository root:

```bash
npm install
npm run build --workspace=@portfolio/shared
npm run dev:api
```

In development without `MONGODB_URI`, the server boots normally: `/api/health` returns `200` and `/api/ready` returns `503`.

## Deploy on Render

Configured via the root [render.yaml](../../render.yaml) blueprint:

- **Service:** `portfolio-api` (`runtime: node`, `plan: free`, `region: singapore`)
- **Build command:** `npm ci && npm run build --workspace=@portfolio/shared && npm run build --workspace=@portfolio/api`
- **Start command:** `npm run start --workspace=@portfolio/api`
- **Health check path:** `/api/health`
- **Secret env var:** Set `MONGODB_URI` (`sync: false`) directly in the Render dashboard.

Note on Render's free plan: the service sleeps after periods of inactivity, so the first request after sleep can take roughly a minute to wake up. The public static website (`apps/web`) does not depend on the API being awake because all public portfolio content is statically rendered.
