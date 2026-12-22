# rushikesh-portfolio

An F1-racing-themed, minimalist dark personal portfolio live at <https://rushikesh-portfolio-virid.vercel.app/>. Built by a B.Tech Computer Science student as a full-stack TypeScript monorepo with static-first public rendering, MongoDB-backed content storage, and an owner-only Admin panel.

## Features

- **Single-page sections:**
  - **Home (`#top`):** Animated `TechText` canvas wordmark over an adaptive WebGL2 `GradientASCII` horizon shader (`dpr={1}`, deferred until `load` + idle with a 600 ms fade-in). On `prefers-reduced-motion: reduce`, `saveData`, low RAM/CPU (`<= 2`), or when the runtime governor sees a median `draw()` + commit cost above 12 ms across 8 frames after 2 warm-up frames, it falls back to a single static finished frame.
  - **About (`#about`):** Bio paragraphs with inline gold highlights (`HighlightedText`).
  - **Projects (`#projects`):** Featured and supporting `BorderGlow` cards opening a centered detail modal (`ProjectModal`) with problem/architecture/contribution notes, external links, a Play-Store-style media gallery and viewer for Google Drive and YouTube IDs, and an optional `"Language · stars"` chip matched from cached GitHub data.
  - **Arsenal (`#technologies`):** Core skills grouped by category, a `ProjectTechFolder` (`FolderFloat`) listing project-specific tools, and an **On GitHub** interactive contribution heatmap (pinned repos are not shown as cards; they only supply repo language/star metadata in project modals).
  - **Journey (`#education`):** Interactive SVG contour-mountain climb (`Base` / `Mid` / `Summit`) with keyboard-navigable checkpoints.
  - **Certifications (`#certifications`):** `BorderGlow` cards opening a detail modal with an optional click-to-load embedded Google Drive preview.
  - **Contact (`#contact`) & Feedback (`#feedback`):** Obfuscated email reveal/copy, social links, and a visitor feedback form with live character count, plain-text email notification, and 180-day automatic deletion.
- **Navigation (`StaggeredMenu`):** Fixed `RS.` monogram and staggered drawer menu synced to scroll position, plus a footer/menu **Admin** trigger.
- **Owner-only Admin panel:** Sign in to edit `Site text`, `Projects`, `Certificates`, `Skills`, and `Journey` with live Zod validation, 20-revision history and restore, manual GitHub **Sync now**, instant page refresh via `/revalidate`, and a Feedback inbox (unread badge, read/unread toggle, delete).
- **SEO & error routes:** Local `opengraph-image`, `icon`, and `apple-icon` PNG generation via `next/og`, `robots.txt`, `sitemap.xml`, `<head>` `Person` JSON-LD, and custom `not-found`, `error`, and `global-error` views.

## Architecture

```mermaid
flowchart LR
  Browser["Browser"] -->|HTTPS| Vercel["Vercel (Next.js App Router, ISR)"]
  Vercel -->|"/api/* rewrite (same-origin)"| Render["Render (Express 5 API)"]
  Render --> Mongo["MongoDB Atlas"]
  Render -->|"GraphQL (GITHUB_TOKEN)"| GitHub["GitHub API"]
  Render -->|"HTTPS email (RESEND_API_KEY)"| Resend["Resend API"]
  Render -->|"POST /revalidate (REVALIDATE_SECRET)"| Vercel
  Actions["GitHub Actions (every 10 min)"] -->|"GET /api/health"| Render
  Browser -->|"Direct iframes & Drive media"| Media["Google Drive / YouTube"]
```

### How a request flows

1. **Public page load:** Vercel serves the cached static/ISR page (`revalidate = 60` s). Content loads server-side from `API_ORIGIN` (`/api/content`, one retry on transient failures) and falls back to `apps/web/content/*.json` during build/dev; during runtime revalidation errors, Next keeps serving the last good cached page.
2. **Owner edit & instant refresh:** Clicking **Admin** checks `/api/auth/me` through Next's same-origin `/api/*` rewrite. After sign-in, edits `PUT /api/content/:key` (version-checked with a 20-revision history) and the API calls `POST /revalidate` on Vercel so `/` updates immediately.
3. **Visitor feedback:** `POST /api/feedback` validates input, discards honeypot or fast (`< 2.5` s) bot submissions silently, enforces rate limits and keyed IP hashing, saves to MongoDB, and sends a best-effort plain-text email via Resend.

## Tech Stack

| Area | Technology | Version |
| --- | --- | --- |
| Web framework | Next.js (App Router) & React | `^15.2.4` / `^19.1.0` |
| Language & validation | TypeScript (strict) & Zod | `^5.8.2` / `^4.0.0` |
| Styling & motion | Tailwind CSS, Framer Motion, GSAP | `^4.0.15` / `^12.6.2` / `^3.15.1` |
| API server | Express, Helmet, `express-rate-limit`, Pino | `^5.1.0` / `^8.1.0` / `^7.5.0` / `^9.6.0` |
| Database & auth | Mongoose & Argon2 (`argon2`) | `^9.13.6` / `^0.43.0` |
| Testing | Vitest & Supertest | `^3.1.1` / `^7.1.0` |
| Hosting & services | Vercel, Render (free), MongoDB Atlas (free), Resend, GitHub Actions | — |

## Key Decisions and Why

- **npm workspaces + `@portfolio/shared`:** One Zod schema map validates form inputs, API writes, and JSON fallback files, reducing drift at the cost of building `@portfolio/shared` before `@portfolio/api` typechecks.
- **MongoDB content + ISR fallback:** Storing editable documents in MongoDB with a 20-revision cap allows live edits via the Admin UI, while `apps/web/content/*.json` and ISR stale-while-error keep the public site up if the free API sleeps or restarts.
- **Same-origin `/api/*` rewrite:** Next.js proxies `/api/*` to `API_ORIGIN`, keeping the session cookie first-party and removing cross-origin CORS complexity in production.
- **Single-owner auth over user accounts:** Uses one Argon2id hash in `OWNER_PASSWORD_HASH`, server-side sessions stored hashed in MongoDB, `__Host-` cookies in production, CSRF header, `Origin` checks, and login rate/backoff limits—simpler to audit when there is only one editor.
- **Free-tier accommodations:** Render free instances sleep after idle periods, so [keep-warm.yml](.github/workflows/keep-warm.yml) pings `/api/health`; Render also blocks outbound SMTP on free services, so feedback alerts use Resend's HTTPS API.
- **ID-based Drive & YouTube media:** Media links are parsed into validated IDs rather than running an image upload/storage bucket, paired with calm fallback links/messages if remote Drive images or embeds fail to load.
- **Feedback abuse & privacy controls:** Honeypot field, 2.5 s minimum elapsed time, duplicate detection, per-IP and global daily caps, visitor IPs stored only as a keyed HMAC-SHA256 hash (`32` hex chars), and a 180-day MongoDB TTL index.
- **Self-measuring hero WebGL governor:** Audits run without hardware GPUs (`SwiftShader`), blocking Chromium's main thread during `Commit`. Timing `draw()` + post-commit latency lets GPU users keep full 60/20 fps animation while software-GL browsers degrade cleanly to one static frame.
- **Self-hosted fonts & scoped security headers:** Local `.woff2`/`.woff` fonts eliminate build-time Google Font failures; Next sets `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`, and a minimal CSP (`frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'`), deferring strict script/img/frame CSP rules because of third-party embeds.

## Repository Layout

```text
.
├── apps/
│   ├── web/                # Next.js App Router frontend, JSON fallback content, tests
│   └── api/                # Express 5 API, Mongoose models/stores, scripts, tests
├── packages/
│   └── shared/             # Shared Zod 4 schemas, media link parser, constants
├── scripts/                # Repo content validation script (content:check)
├── .github/workflows/      # Keep-warm scheduled ping workflow
├── .node-version           # Node 22 pin for Render
└── render.yaml             # Render API service specification
```

## Getting Started (Local)

**Prerequisites:** Node `>= 20.19.0` (see [.node-version](.node-version)), npm `>= 10.0.0`, and a MongoDB connection string (only if running the API).

```bash
npm ci
```

### Web only (JSON fallback, no API needed)

```bash
npm run dev
```

Open <http://localhost:3000>. Public pages read directly from [apps/web/content](apps/web/content).

### Full stack (API + Web)

1. Copy [apps/api/.env.example](apps/api/.env.example) to `apps/api/.env` and [apps/web/.env.example](apps/web/.env.example) to `apps/web/.env.local`. Never commit `.env` files.
2. Generate an Argon2id owner password hash and paste it into `apps/api/.env` inside single quotes (required locally because PHC hashes contain `$`):
   ```bash
   npm run hash-password --workspace=@portfolio/api
   ```
3. Set `MONGODB_URI`, `SESSION_SECRET` (32+ chars), and `OWNER_PASSWORD_HASH` in `apps/api/.env`, and ensure `API_ORIGIN=http://localhost:4000` is in `apps/web/.env.local`.
4. Seed MongoDB from the JSON files:
   ```bash
   npm run seed-content --workspace=@portfolio/api
   ```
5. Start both apps in separate terminals and sign in via the footer or menu **Admin** button:
   ```bash
   npm run dev:api
   npm run dev
   ```

## Environment Variables

Secrets live only in the **Render** and **Vercel** dashboards and git-ignored local `.env` files.

### Web (`apps/web`)

| Name | Where | Required | Purpose |
| --- | --- | --- | --- |
| `API_ORIGIN` | Vercel / `apps/web/.env.local` | Production (optional in local JSON mode) | Backend origin for `/api/*` rewrites and ISR content/GitHub fetches |
| `NEXT_PUBLIC_SITE_URL` | Vercel / root [`.env.example`](.env.example) | No | Overrides canonical/OG URL (falls back to `https://<VERCEL_PROJECT_PRODUCTION_URL>`, then `http://localhost:3000`) |
| `PORTFOLIO_CONTENT_DIR` | Root [`.env.example`](.env.example) | No | Overrides local JSON content folder path |

### API (`apps/api`)

| Name | Where | Required | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | Render / `apps/api/.env` | No (`development`) | `development`, `test`, or `production` |
| `PORT` | Render / `apps/api/.env` | No (`4000`) | HTTP listen port (injected by Render) |
| `LOG_LEVEL` | Render / `apps/api/.env` | No (`info` / `debug`) | Pino log verbosity |
| `MONGODB_URI` | Render / `apps/api/.env` (**Secret**) | In `production` | MongoDB connection string |
| `TRUST_PROXY` | Render / `apps/api/.env` | No (`1`) | Reverse-proxy hop count for `req.ip` rate limiting |
| `ALLOWED_ORIGIN` | `apps/api/.env` | No | Optional single dev origin for local CORS |
| `OWNER_PASSWORD_HASH` | Render / `apps/api/.env` (**Secret**) | For Admin login | Argon2id PHC hash from `hash-password` |
| `SESSION_SECRET` | Render / `apps/api/.env` (**Secret**) | With login in `production` | 32+ char key signing sessions and feedback IP hashes |
| `SESSION_IDLE_MINUTES` | Render / `apps/api/.env` | No (`120`) | Session idle timeout in minutes |
| `SESSION_ABSOLUTE_HOURS` | Render / `apps/api/.env` | No (`24`) | Maximum session lifetime in hours |
| `GITHUB_TOKEN` | Render (**Secret**) | No | Read-only GitHub token (`read:user`) for GraphQL heatmap sync |
| `GITHUB_USERNAME` | Render / `apps/api/.env` | No (`Rushikesh45-code`) | GitHub handle queried during sync |
| `GITHUB_SYNC_TTL_MINUTES` | Render / `apps/api/.env` | No (`360`) | Cache TTL before stale background refresh |
| `RESEND_API_KEY` | Render (**Secret**) | With `NOTIFY_EMAIL_TO` | Resend HTTPS API key for feedback email alerts |
| `NOTIFY_EMAIL_TO` | Render / `apps/api/.env` | With `RESEND_API_KEY` | Recipient email for feedback notifications |
| `NOTIFY_EMAIL_FROM` | Render / `apps/api/.env` | No | Sender address (defaults to Resend onboarding sender) |

### Shared across Render and Vercel

| Name | Where | Required | Purpose |
| --- | --- | --- | --- |
| `SITE_ORIGIN` | Render / `apps/api/.env` | With login in `production` | Deployed web origin allowed by `Origin` checks and targeted by `/revalidate` |
| `REVALIDATE_SECRET` | Render & Vercel (**Secret**) | For instant refresh | 32+ char shared secret authenticating `POST /revalidate` |

## Deployment

- **Vercel (`apps/web`):** Set Root Directory to `apps/web`. Configure `API_ORIGIN` and `REVALIDATE_SECRET` in Production env vars (`NEXT_PUBLIC_SITE_URL` is optional thanks to `VERCEL_PROJECT_PRODUCTION_URL`).
- **Render (`apps/api`):** Configured via [render.yaml](render.yaml) (Node `22` via `.node-version`, builds `@portfolio/shared` then `@portfolio/api`, health check `/api/health`). Set all secret variables (`MONGODB_URI`, `OWNER_PASSWORD_HASH`, `SITE_ORIGIN`, `REVALIDATE_SECRET`, optional `GITHUB_TOKEN` / `RESEND_API_KEY` / `NOTIFY_EMAIL_TO`).
- **MongoDB Atlas:** Allow Render's outbound IPs (or `0.0.0.0/0` with strong DB credentials) in Network Access and set `MONGODB_URI`.
- **Keep-warm (GitHub Actions):** [keep-warm.yml](.github/workflows/keep-warm.yml) pings `/api/health` every 10 minutes. Optionally set repository variable `API_HEALTH_URL` (falls back to `https://portfolio-api-z556.onrender.com/api/health`). After pushing, run **Keep API warm** once manually from the Actions tab.
- **Instant refresh:** Set the exact same `REVALIDATE_SECRET` on both Render and Vercel (along with `SITE_ORIGIN` on Render) and redeploy both so content saves trigger `POST /revalidate`.
- **GitHub sync:** Add a classic `read:user` `GITHUB_TOKEN` in Render only (never Vercel). Use **Sync now** in the Admin panel; cached data updates only the **On GitHub** contribution heatmap and modal repo chips.
- **Resend email alerts:** Set `RESEND_API_KEY` and `NOTIFY_EMAIL_TO` in Render. Without a verified custom domain, Resend delivers only to the Resend account's own email address.

## Admin Panel

Visitors can open the **Admin** modal from the footer button or `StaggeredMenu`; while signed out it displays locked section rows and a sign-in form without calling protected API endpoints. Once signed in, the owner can edit `Site text`, `Projects`, `Certificates`, `Skills`, and `Journey`, inspect or restore from the last 20 revisions, trigger GitHub **Sync now**, and read, mark read/unread, or delete entries in the **Feedback** inbox.

## Scripts

| Command | Scope | Description |
| --- | --- | --- |
| `npm run dev` | Root -> Web | Run Next.js development server |
| `npm run dev:api` | Root -> API | Run Express API with `tsx watch` |
| `npm run build` | All workspaces | Build `@portfolio/shared`, `@portfolio/api`, and `@portfolio/web` |
| `npm run start` | Root -> Web | Serve production Next.js build |
| `npm run typecheck` | All + scripts | Run `tsc --noEmit` across all workspaces and `scripts/` |
| `npm run lint` | Workspaces | Run Next.js ESLint checks |
| `npm test` | Workspaces | Run Vitest suites in `@portfolio/api` and `@portfolio/web` |
| `npm run content:check` | Root | Build shared schemas and validate `apps/web/content/*.json` |
| `npm run hash-password --workspace=@portfolio/api` | API | Interactively generate an Argon2id `OWNER_PASSWORD_HASH` |
| `npm run seed-content --workspace=@portfolio/api` | API | Seed MongoDB from `apps/web/content/*.json` (`--force` overwrites) |

## Testing and Quality

Vitest + Supertest cover API routes (auth, content revisions, GitHub sync, feedback rules, env validation) using in-memory stores, shared Zod schemas and media link parsing, and pure frontend helpers. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run content:check` before deploying. The only GitHub Actions workflow in this repository is `keep-warm.yml`; there is no automated CI pipeline.

## Security Notes

- Owner login uses Argon2id password verification, HMAC-SHA256 hashed session tokens stored in MongoDB, `HttpOnly`/`SameSite=Lax`/`__Host-` session cookies in production, per-session CSRF tokens, `Origin` verification, and rate-limited + backed-off login attempts.
- The Express API runs `helmet()`, JSON content-type enforcement, body size limits (`8kb` on feedback, `100kb` elsewhere), and `Cache-Control: no-store` on auth/owner/feedback endpoints; the Next app sends `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and a framing/base/form `Content-Security-Policy`.
- Visitor feedback hashes IPs via keyed HMAC-SHA256 (`32` hex chars), strips IPs/headers from HTTP request logs, and relies on a 180-day MongoDB TTL index. No secrets or `.env` files are committed.

## Credits and Licenses

- UI components adapted from [React Bits](https://reactbits.dev/): `TechText`, `GradientASCII`, `FolderFloat`, `StaggeredMenu`, and `BorderGlow`.
- Self-hosted fonts (`Barlow Condensed`, `DM Sans`, and `JetBrains Mono`) are licensed under the SIL Open Font License 1.1; see [FONTS.md](apps/web/src/fonts/FONTS.md) and the bundled license files.
- OpenGraph social card, favicon (`icon`), and Apple touch icon artwork are original code rendered via `next/og` `ImageResponse` using self-hosted `Barlow Condensed`.
