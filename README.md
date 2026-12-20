# rushikesh-portfolio

Phase A monorepo and static-first Next.js web shell.

## Workspace layout

- `apps/web` — Next.js (App Router), TypeScript (strict), Tailwind CSS, Framer Motion
- `apps/api` — Backend placeholder (`.gitkeep`) for upcoming phases
- `packages/shared` — Shared Zod schemas and TypeScript types (`@portfolio/shared`)

## Design tokens

- Background: `#0B0B0C` (`--color-bg`)
- Surface: `#151517` (`--color-surface`)
- Text: `#ECE8E1` (`--color-text`)
- Racing Red accent: `#E8352B` (`--color-accent`)
- Gold accent: `#D9A441` (`--color-gold`)
- Fonts via `next/font/google`: `Barlow Condensed` (headings), `DM Sans` (body), `JetBrains Mono` (labels)

## Data layer

All UI content is loaded through a single data-access module (`apps/web/src/lib/content.ts`), which reads JSON from `apps/web/content/`, validates payloads with `@portfolio/shared` Zod schemas, and falls back to the last good validated snapshot on error.

## Environment variables

Copy `.env.example` to `.env.local` (or `.env`) and populate values locally as needed. Never commit secrets.

- `PORTFOLIO_CONTENT_DIR` — Optional override path for the local JSON content directory
- `NEXT_PUBLIC_SITE_URL` — Public site base URL
- `API_BASE_URL` — Backend API base URL (reserved for later phases)

## Commands

Run from the repository root:

```bash
npm install
npm run dev
npm run typecheck
npm run lint
npm run build
npm run start
```

## Admin panel (local)

To test the owner Admin panel locally against the API:

1. Generate an Argon2id password hash with `npm run hash-password --workspace=@portfolio/api` and set `OWNER_PASSWORD_HASH='<hash>'` (single-quoted because it contains `$`) in `apps/api/.env`.
2. Set `API_ORIGIN=http://localhost:4000` in `apps/web/.env.local` so Next.js proxies `/api/*` requests to the local API.
3. Run the API and web app together:

```bash
npm run dev:api
npm run dev --workspace=@portfolio/web
```

## Instant refresh

When the owner saves or restores content in the Admin panel, the API notifies `POST ${SITE_ORIGIN}/revalidate` so the public Vercel site refreshes within a few seconds instead of waiting up to 60 seconds:

1. Generate a secret (never commit it):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Set the exact same `REVALIDATE_SECRET` value in both the **Render** dashboard (with `SITE_ORIGIN`) and the **Vercel** project environment variables (**Production**).
3. Redeploy both Render and Vercel.
4. **Verify:** Save an edit in the Admin panel and reload the public page after a few seconds to see the change live.

## GitHub sync

Shows up to 6 pinned repositories and your contribution heatmap in the **On GitHub** block (rendered server-side; hidden when unconfigured or unavailable):

- **Create a read-only token:**
  - **Option A (recommended):** Classic personal access token with only the `read:user` scope (no `repo` scopes).
  - **Option B:** Fine-grained personal access token with **Public repositories (read-only)** and no extra permissions (may omit the contribution calendar; if so, switch to Option A).
  - Private contributions are included only if **Include private contributions on my profile** is enabled on GitHub, and only as aggregate counts.
- **Where to set it:** Add `GITHUB_TOKEN` only in the **Render** dashboard environment for the API (never commit it or add it to Vercel/web).
- **How to sync:** Use **Sync now** inside the Admin panel (accessible from the footer or menu), or let cached snapshots refresh automatically in the background when older than `GITHUB_SYNC_TTL_MINUTES` (default `360`).
- **If the heatmap is empty:** Verify `GITHUB_TOKEN` and `GITHUB_USERNAME` in Render, use Option A (`read:user`) if using a fine-grained token, and check GitHub's **Include private contributions on my profile** setting.

