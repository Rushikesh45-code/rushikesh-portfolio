# `@portfolio/api`

Backend API foundation for the Rushikesh Shedage portfolio monorepo (`Express 5` + `Mongoose` + `Zod` + `Pino`).

Currently exposes health, readiness, and single-owner authentication endpoints. Admin UI and feature endpoints are added in later phases.

## Scripts

Run from `apps/api` or via workspace flags from the repository root:

| Script | Command | Description |
| --- | --- | --- |
| `dev` | `tsx watch src/index.ts` | Start API in watch mode with `pino-pretty` logs |
| `build` | `tsc -p tsconfig.build.json` | Compile TypeScript to `dist/` |
| `start` | `node dist/index.js` | Run compiled production server |
| `typecheck` | `tsc --noEmit` | Run strict TypeScript type-check |
| `test` | `vitest run` | Run Vitest + Supertest suite (no live MongoDB required) |
| `hash-password` | `tsx scripts/hash-password.ts` | Prompt for a password on stdin and output an Argon2id PHC hash |
| `seed-content` | `tsx scripts/seed-content.ts` | Seed `apps/web/content/*.json` into MongoDB (`--force` overwrites after confirmation) |

## Environment Variables

Copy `apps/api/.env.example` to `apps/api/.env` for local overrides (never commit `.env`). Wrap `OWNER_PASSWORD_HASH` in single quotes in local `.env` files because the PHC string contains `$`.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `4000` | HTTP port (`Render` sets `PORT` automatically) |
| `LOG_LEVEL` | No | `debug` in dev, `info` otherwise | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`) |
| `MONGODB_URI` | Production only | — | MongoDB connection string; optional in dev/test |
| `TRUST_PROXY` | No | `1` | Express `trust proxy` hop count |
| `ALLOWED_ORIGIN` | No | — | Single origin for local dev CORS (e.g. `http://localhost:3000`); ignored in production |
| `OWNER_PASSWORD_HASH` | No | — | Argon2id PHC hash (`$argon2id$...`); if omitted, login returns `503 AUTH_NOT_CONFIGURED` |
| `SESSION_SECRET` | Prod if auth enabled | Dev fallback in non-prod | HMAC signing secret for session tokens (minimum 32 characters) |
| `SITE_ORIGIN` | Prod if auth enabled | — | Public site origin (e.g. `https://rushikesh-portfolio-virid.vercel.app`) for Origin validation and instant refresh |
| `REVALIDATE_SECRET` | No | — | Shared secret (minimum 32 characters) for instant site refresh; must match the web app's `REVALIDATE_SECRET` |
| `GITHUB_TOKEN` | No | — | Read-only GitHub token (minimum 20 characters); when omitted, GitHub sync is disabled |
| `GITHUB_USERNAME` | No | `Rushikesh45-code` | GitHub username queried by GitHub sync (`^[A-Za-z0-9-]{1,39}$`) |
| `GITHUB_SYNC_TTL_MINUTES` | No | `360` | Cache TTL in minutes before background refresh triggers on `GET /api/github` |
| `SESSION_IDLE_MINUTES` | No | `120` | Sliding idle session timeout in minutes |
| `SESSION_ABSOLUTE_HOURS` | No | `24` | Absolute session lifetime in hours |

## Health vs Readiness

- **`GET /api/health`** — Liveness check (`200 { "status": "ok", "uptimeSeconds": number }`). Process-only; never touches MongoDB.
- **`GET /api/ready`** — Readiness check (`200 { "status": "ready" }` when MongoDB is connected and `admin().ping()` succeeds; otherwise `503 { "status": "not_ready" }`).

## Owner Authentication

Single-owner authentication uses Argon2id password verification and opaque server-side sessions stored in MongoDB (capped at 5 active sessions):

1. **Generate a password hash:** Run `npm run hash-password --workspace=@portfolio/api` from the repository root. It prompts with hidden input, requires at least 12 characters, and prints the `$argon2id$...` hash.
2. **Store secrets safely:** Put `OWNER_PASSWORD_HASH`, `SESSION_SECRET`, and `SITE_ORIGIN` in the Render dashboard for production or in your untracked local `apps/api/.env` (wrapping `OWNER_PASSWORD_HASH` in single quotes). Never commit `.env` or secret values.
3. **Security model (cookie + CSRF + Origin):**
   - On login, the server issues a 32-byte random token in an `HttpOnly`, `SameSite=Strict`, `Path=/` cookie (`__Host-session` with `Secure` in production; `session` in dev/test). Only its `HMAC-SHA256` digest is stored in MongoDB.
   - State-changing requests (`POST`/`PUT`/`PATCH`/`DELETE`) validate the `Origin` header against `SITE_ORIGIN` (plus `http://localhost:3000` / `ALLOWED_ORIGIN` in dev) and require a matching `x-csrf-token` header for authenticated actions.
4. **Password rotation & revocation:** Generate a new hash with `hash-password`, update `OWNER_PASSWORD_HASH` in Render/local `.env`, and redeploy. To revoke all active sessions immediately, drop/clear the `sessions` collection in MongoDB.
5. **No password recovery:** There is intentionally no forgot-password or reset flow for the single owner account.

## Content API

Portfolio content is stored as 5 keyed documents in MongoDB (`site`, `projects`, `technologies`, `certificates`, `education`) validated against `@portfolio/shared` schemas.

- **Public read:** `GET /api/content` (`Cache-Control: no-cache`) returns `{ content, versions, source: "database" }`, or `503 CONTENT_NOT_READY` if any document is missing or invalid (never partial data).
- **Owner routes** (`requireOwner`, plus `checkOrigin`, `requireCsrf`, `Cache-Control: no-store`, and a `60 / 15 min / IP` write rate limit on `PUT`/`POST`):
  - `GET /api/content/:key` — fetch raw `{ key, data, version, updatedAt }` (`404 NOT_FOUND` if missing).
  - `PUT /api/content/:key` — body `{ data, expectedVersion }`; validates with the key's Zod schema (`400 VALIDATION_FAILED` with up to 20 `{ path, message }` details), checks `expectedVersion` (`409 VERSION_CONFLICT` with `currentVersion`), atomically bumps `version`, and saves the previous document as a revision.
  - `GET /api/content/:key/revisions` — list up to the latest 20 `{ version, savedAt }` entries (newest first). Older revisions beyond 20 are pruned automatically on write.
  - `POST /api/content/:key/restore` — body `{ version, expectedVersion }`; loads the revision, re-validates it with the current schema, and writes it linearly as a new version.

### Seeding & Web Fallback

- **Deploy order:** After deploying `apps/api`, run the seed script locally once (with `MONGODB_URI` in local `apps/api/.env` pointing at the same Atlas database):
  ```bash
  npm run seed-content --workspace=@portfolio/api
  ```
  Existing documents are skipped by default; pass `--force` (requires typing `overwrite`) to replace existing documents while preserving revisions.
- **Website fallback (`apps/web`):** When `API_ORIGIN` is set, `getPortfolioSnapshot()` fetches `${API_ORIGIN}/api/content` server-side (`revalidate: 60`, `10 s` timeout, tagged `portfolio-content`). If the API is asleep or unreachable during a production build or in development, it falls back to `apps/web/content/*.json`. If a production runtime ISR revalidation fails, it throws so Next.js keeps serving the last good static page rather than reverting to older JSON files.

## Instant Refresh

When `SITE_ORIGIN` and `REVALIDATE_SECRET` are set on the API, saving or restoring content sends a fire-and-forget `POST ${SITE_ORIGIN}/revalidate` request with `x-revalidate-secret` so the public page updates within a few seconds instead of waiting up to 60 seconds:

1. Generate a random 64-character hex secret:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Set that exact `REVALIDATE_SECRET` value in both the **Render** dashboard (on `portfolio-api`, alongside `SITE_ORIGIN`) and the **Vercel** project environment variables (`Production`). Never commit the secret.
3. Redeploy both services so both read the new environment variable.
4. **Verify:** Sign in to the Admin panel, save a small change, and reload the public page after a few seconds — the update should appear immediately.

## GitHub Sync

Displays up to 6 pinned repositories and the contribution calendar on the portfolio via server-side sync:

- **Create a read-only token:**
  - **Option A (recommended):** Classic personal access token with only the `read:user` scope (no `repo` scopes).
  - **Option B:** Fine-grained personal access token with **Public repositories (read-only)** and no extra permissions. (Some fine-grained tokens omit contribution calendar data; if the heatmap stays empty, use Option A.)
  - Private contributions are counted only if **Include private contributions on my profile** is enabled in your GitHub profile settings, and only as aggregate numbers (private repositories are always skipped).
- **Where to store it:** Set `GITHUB_TOKEN` only in the **Render** dashboard environment (never in the repository, web app, or Vercel). Optionally configure `GITHUB_USERNAME` (default `Rushikesh45-code`) and `GITHUB_SYNC_TTL_MINUTES` (default `360`).
- **How it syncs:** Click **Sync now** in the Admin panel (owner only, rate-limited to 5 per 15 minutes), or let `GET /api/github` automatically perform an initial sync and background refresh (single-flight, 5-minute floor) when data exceeds `GITHUB_SYNC_TTL_MINUTES`.
- **If the heatmap is empty:** Confirm `GITHUB_TOKEN` is saved on Render and valid, switch from Option B to a classic `read:user` token (Option A) if calendar weeks are missing, verify `GITHUB_USERNAME`, and check **Include private contributions on my profile** on GitHub if needed.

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
- **Build command:** `npm ci --include=dev && npm run build --workspace=@portfolio/shared && npm run build --workspace=@portfolio/api`
- **Start command:** `npm run start --workspace=@portfolio/api`
- **Health check path:** `/api/health`
- **Secret env vars:** Set `MONGODB_URI`, `OWNER_PASSWORD_HASH`, and `SITE_ORIGIN` (`sync: false`) directly in the Render dashboard (`SESSION_SECRET` uses `generateValue: true`).

Note on Render's free plan: the service sleeps after periods of inactivity, so the first request after sleep can take roughly a minute to wake up. The public static website (`apps/web`) does not depend on the API being awake because all public portfolio content is statically rendered.
