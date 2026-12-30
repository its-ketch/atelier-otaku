# Atelier Otaku

Portfolio, catalog and link-in-bio site for Atelier Otaku, built as a local-first pnpm workspace on Cloudflare's free tiers. `docs/DESIGN.md` is the source of truth; read it before changing architecture, dependencies or security behaviour.

## Current status

Implemented locally (Phases 0–2 local scope; production Cloudflare provisioning/QA pending):

- pnpm workspace with exact, allowlisted pinned dependencies and supply-chain settings.
- Shared TypeScript/Zod package: schemas, snapshot builder/revision hashing, price/slug/URL rules, catalog sorting, image header/width rules, contact normalisation, commission anti-abuse/Turnstile/Resend helpers, forms parsing and category/content schemas.
- Public Astro static site: homepage, collection and static category/status filter routes, product pages with gallery/share/JSON-LD, Sobre mí, Encargos form, legal drafts, 404, sitemap, robots and static `build.json` manifest.
- Public commission Worker (`apps/public`): Hono `POST /api/commissions` with bounded multipart parsing, honeypot, timing, Zod/contact validation, Turnstile verification (test mode only in development; production rejects test keys), D1 HMAC IP rate limiting, private R2 reference images, D1 storage, Resend notifications via `fetch`, generic success, and local `dev-outbox/` storage instead of real email.
- Admin React SPA + Hono Worker: local D1/R2 bindings, migrations (`0001_init.sql`, `0002_rate_limits.sql`), fixture seed + media upload, localhost-only dev identity with fail-closed production auth guard, protected API, product/content CRUD, content-image uploads with required alt text, category management, JSON catalog/content export, commission inbox + notification retry + delete, revisioned publish to local R2, publish confirmation state from `build.json`, manual maintenance run and daily Cron backup/snapshot retention.
- Wallapop link assist in the admin product editor (D35): explicit “Rellenar desde Wallapop” for validated `https://es.wallapop.com/item/<slug>` URLs, authenticated bounded preview (`POST /api/wallapop/preview`), fill-empty fields with confirmed overwrite, and authenticated allowlisted CDN image proxy (`GET /api/wallapop/image`) feeding the existing browser image pipeline; never auto-publishes or syncs in the background.
- Optional temporary `workers.dev` demo preview tooling (`scripts/preview.mjs`, `preview.config.example.json`, `apps/public/wrangler.preview.jsonc`): isolated preview D1/R2, Access-protected admin preview, same-origin preview `/media/*` route, `PUBLIC_DEMO_MODE` to hide the commission form, local→preview sync of current D1 catalog/content and referenced public media only, noindex public preview; no domain or production secrets needed. Verified working on `yamatcg.workers.dev` (2026-12-30) with the real local catalog; **next step: teardown/cleanup** of the preview resources.
- Local HTTP security headers files for both apps; the public Worker returns API no-store/nosniff headers.
- Dev-runner startup port preflight (`4321`/`8788`) with fail-fast Spanish message and cross-platform process-tree cleanup.
- Local real-catalog seed (`pnpm seed:wallapop`) from the owner's public Wallapop profile SSR/pagination into gitignored `.wrangler/state`, using dev-only `sharp@0.35.6` for WebP variants; committed synthetic fixtures/tests stay unchanged.

Not implemented/deferred (later phases; see `docs/DESIGN.md` §20.2):

- Production Cloudflare resources/custom domains, Access policy, real Turnstile/Resend secrets, Workers Builds deploy hook and production `PUBLIC_BUILD_MANIFEST_URL` wiring.
- Automatic orphan-image sweeping in public R2 and automated >12-month commission retention report (trimmed v1 maintenance covers backups/snapshot retention; use admin deletion + periodic manual review until then).
- Full 43-item Wallapop seed/import, real copy, logo/original photos, legal review and final visual refinements.

## Requirements

- Node.js 24 LTS (tested with v24.15.0).
- pnpm 11 (pinned in `package.json` as `pnpm@11.1.2`).

No Docker, global Wrangler install or database server is needed. Wrangler is a project dev dependency.

## Quick start (local)

```powershell
pnpm install
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

- Public site: http://127.0.0.1:4321
- Public commission API Worker (started by the public dev runner): http://127.0.0.1:8788; Astro dev proxies `/api/*` to it.
- Admin panel: http://127.0.0.1:8787 (local dev identity `dev@localhost`, shown with an "Entorno local" badge)
- Style lab: http://127.0.0.1:4321/laboratorio/estilo-1/ … `/estilo-4/`

Local D1 and both local R2 simulations live in `.wrangler/state` (gitignored) and are shared by public and admin Workers. Fixtures are deterministic, synthetic and safe to reset; no production data or secrets are used locally.

### Local data and publishing

- `pnpm db:migrate:local` applies plain SQL migrations from `apps/admin/migrations/`.
- `pnpm db:seed:local` loads fixture catalog/content and uploads fixture media into local R2.
- `pnpm db:reset:local` deletes local `.wrangler` state and re-runs migrations + fixtures.
- Fixtures live in `data/fixtures/fixtures.json`; media in `data/fixtures/media/`; committed fallback snapshot is `data/fixtures/snapshot.json` (regenerate with `node scripts/fixture-snapshot.mjs` after editing fixtures).
- In local dev the public site reads the latest snapshot from the admin Worker at `/dev/snapshot` on each request and images from `/dev/media/...`. If the admin server is not running, it falls back to the committed fixture snapshot (images may not load).
- Admin "Publicar cambios" writes `snapshots/<revision>.json` and `current.json` to local R2 and records a `publish_events` row. No deploy hook is called locally. Local builds write a fixture-based `apps/public/dist/build.json` (`snapshotKey: "fixture"`, `buildCommit: "local"`); production builds require a validated pointer/snapshot and fail otherwise.
- Local commission submissions (`/encargos/`) are accepted when the public API Worker is running; set `PUBLIC_TURNSTILE_SITE_KEY` in the environment if you want to render the real test widget. `apps/public/wrangler.dev.jsonc` supplies local-only Turnstile/Resend/rate-limit placeholder values. Notifications are never emailed in development: payloads are written to private local R2 `dev-outbox/<id>.json`, listed in Solicitudes and `/dev/outbox`, and the "Reenviar aviso por email" action rewrites the outbox locally.
- Manual maintenance trigger (developer check): authenticated `POST http://127.0.0.1:8787/api/maintenance/run`; it writes a full operational D1 JSON backup to local private R2 `backups/d1/...`, prunes backups older than 30 days, and keeps the latest 20 snapshots plus the current pointer snapshot. Daily cron is configured in `apps/admin/wrangler.jsonc` (`0 3 * * *`).
- Optional real local catalog: stop dev servers, run `pnpm db:reset:local`, then `pnpm seed:wallapop` (add `--refresh` to ignore `.wrangler/wallapop/cache`). It reads the public Wallapop profile SSR (`__NEXT_DATA__` `publishedItems`) plus the profile's paginated `api/v3/users/<id>/items` endpoint, normalises 42 items (no automatic sync/cron), maps `Pendientes`/`Llaveros`/`Otros`, applies the shared 480/960/1600 no-upscale variant widths (medium W640 sources yield 480/640) as WebP with the same limits as the browser pipeline, uploads them to local R2 and replaces local catalog rows while keeping fixture site content/categories. Raw cache, source images, processed variants, `overrides.json`, `review.json` and generated SQL live only under gitignored `.wrangler/wallapop` and `.wrangler/generated`; real data/images are never committed. `overrides.json` accepts per Wallapop ID: `categorySlug`, `availability`, `isFeatured`, `exclude`, `altText` (object `{ "items": { "<id>": { ... } } }`). Review the result in admin and click “Publicar cambios”; the 3 listings with 10 photos import the first 8 per product (MAX 8) and a warning is written to `review.json`.

## Scripts

| Command                                 | Purpose                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------- |
| `pnpm dev`                              | Start public dev runner (Astro 4321 + API Worker 8788) and admin (8787) in parallel         |
| `pnpm dev:public`                       | Public runner: Astro `http://127.0.0.1:4321` + API Worker `http://127.0.0.1:8788`           |
| `pnpm dev:admin`                        | Admin only at `http://127.0.0.1:8787`                                                       |
| `pnpm --filter @atelier/public dev:api` | Public commission API Worker only on `127.0.0.1:8788`                                       |
| `pnpm build`                            | Build static public site (incl. `dist/build.json`) + admin Worker/SPA                       |
| `pnpm preview`                          | Preview the built public site locally                                                       |
| `pnpm typecheck`                        | Strict TypeScript, `astro check`, and public/admin Worker typechecks                        |
| `pnpm lint` / `pnpm lint:fix`           | Biome check / format+fix (`.astro` files are checked by `astro check`)                      |
| `pnpm test`                             | Node built-in test runner for shared, admin and public tests                                |
| `pnpm validate:snapshot`                | Validate and verify the committed fixture snapshot                                          |
| `pnpm verify`                           | Typecheck, Biome, tests, snapshot validation and build (CI command)                         |
| `pnpm check:deps`                       | `pnpm audit --audit-level high` and `pnpm audit signatures`                                 |
| `pnpm db:migrate:local`                 | Apply migrations to local D1                                                                |
| `pnpm db:seed:local`                    | Seed local D1 + local R2 fixture media                                                      |
| `pnpm db:reset:local`                   | Reset local `.wrangler` state, migrate and seed                                             |
| `pnpm seed:wallapop`                    | Import the real public Wallapop catalog into local D1/R2 (local-only, `--refresh` optional) |
| `pnpm preview:admin:deploy`             | Build and deploy the Access-protected admin preview Worker on `workers.dev`                 |
| `pnpm preview:sync`                     | Copy current local D1 catalog/content + referenced public media to preview D1/R2            |
| `pnpm preview:public:deploy`            | Build and deploy the noindex public preview Worker (demo mode, form hidden)                 |

After changing `apps/admin/wrangler.jsonc`, regenerate binding types from `apps/admin` with `pnpm exec wrangler types`. After changing `apps/public/wrangler.jsonc`, regenerate from `apps/public` with `pnpm exec wrangler types --config wrangler.jsonc worker-configuration.d.ts`.

The public dev runner passes `--inspector-port 0` to Wrangler to avoid the concurrent inspector-port race (9229) when the admin Vite Workerd process starts at the same time. In dev the commission script posts to `/api/commissions/` because Astro's `trailingSlash: always` middleware runs before the Vite proxy; the proxy strips the slash before forwarding to port 8788. Production uses `/api/commissions`.

Only one `pnpm dev` session can run at a time because ports `4321`, `8787`, and `8788` are fixed. The public dev runner now preflights `4321` and `8788` before spawning: a second session fails fast with a Spanish message without disturbing the first, and stopping a session kills child process trees so `astro`/`wrangler`/`workerd` do not orphan (Vite already enforces `strictPort` on `8787`). If an old process still holds a port, inspect it with `Get-NetTCPConnection -LocalPort 4321,8787,8788` and stop its pnpm process tree, then retry.

### Local real catalog seed

The default local seed remains synthetic fixtures (`pnpm db:seed:local`). For owner/developer review with the real catalog:

1. Stop `pnpm dev` (the seed refuses to run while `4321/8787/8788` are busy).
2. `pnpm db:reset:local` wipes local test state and seeds fixture content/categories.
3. `pnpm seed:wallapop` fetches/caches the public profile + pagination + listing images under `.wrangler/wallapop/`, generates and uploads variants, and replaces local products/images. It leaves committed fixtures/tests untouched; see `.wrangler/wallapop/review.json` for mapping and warnings.
4. Review/edit `.wrangler/wallapop/overrides.json` (created empty), re-run `pnpm seed:wallapop` if needed (cache avoids re-downloading; `--refresh` refetches).
5. Start `pnpm dev`, review Productos/Ajustes, click “Publicar cambios”, verify the local public site, then review featured flags/copy/original photos.

The script is a one-time explicit developer/owner action, not an automatic sync; it respects Wallapop blocking/terms and never commits real images/data or uses production secrets. `sharp@0.35.6` is a root devDependency used only by this script (never imported by runtime Worker/SPA code); it can be removed after seeding if no longer needed.

### Temporary demo preview (`workers.dev`, no domain)

Before production/domain setup, an isolated public+admin demo can run on Cloudflare `workers.dev`. It uses separate preview resources, copies the current local catalog/content/public media (never commissions, private R2, audit logs or backups), hides the commission form behind a demo notice on `/encargos/`, and serves preview media same-origin at `/media/...` with `noindex` on public responses.

**Current status (2026-12-30):** verified working on `yamatcg.workers.dev` — public preview `https://atelier-public-web-preview.yamatcg.workers.dev/` and Access-protected admin preview `https://atelier-admin-preview.yamatcg.workers.dev/`, synced from the real local catalog. Preview resources are still live. **Next step before any other work: teardown/cleanup below.**

### Next step: teardown / cleanup (do this before anything else)

1. Cloudflare → **Workers & Pages** → delete `atelier-public-web-preview` and `atelier-admin-preview`.
2. Cloudflare → **Zero Trust → Access controls → Applications** → delete the `atelier-admin-preview` Access application. Confirm no account-wide Access rule blocks the future public production Worker.
3. Cloudflare → **D1** → delete `atelier-otaku-preview`.
4. Cloudflare → **R2** → for each of `atelier-otaku-media-preview-public` and `atelier-otaku-media-preview-private`: **Danger Zone → Empty Bucket → Delete bucket**. Deleting the public bucket also removes its temporary Public Development `r2.dev` URL.
5. Local cleanup (ignored files only; keep local dev state):

   ```powershell
   Remove-Item .wrangler\preview.json -ErrorAction SilentlyContinue
   Remove-Item apps\admin\wrangler.preview.jsonc -ErrorAction SilentlyContinue
   Remove-Item .wrangler\generated\preview-seed.sql -ErrorAction SilentlyContinue
   Remove-Item apps\admin\dist\atelier_admin_preview -Recurse -ErrorAction SilentlyContinue
   ```

   Do **not** delete `.wrangler\state` or `.wrangler\wallapop` — those hold the local catalog/content.
6. Verify: both preview `workers.dev` URLs no longer resolve/return 404, the preview Access application, D1 and R2 buckets are gone, `git status --short` is clean, and no preview files/secrets remain under `.wrangler/` or `apps/admin/`.

### Preview setup (reference for future demos)

Prerequisites (owner, in your Cloudflare account):

1. `pnpm exec wrangler login` and confirm `pnpm exec wrangler whoami` shows the right account; enable the account `workers.dev` subdomain.
2. Activate Zero Trust Free (One-time PIN login). Avoid account-wide Access rules that would block the public preview; only protect the admin preview Worker.
3. Create isolated resources:

   ```powershell
   pnpm exec wrangler d1 create atelier-otaku-preview
   pnpm exec wrangler r2 bucket create atelier-otaku-media-preview-public
   pnpm exec wrangler r2 bucket create atelier-otaku-media-preview-private
   ```
4. Copy `preview.config.example.json` to `.wrangler/preview.json` (gitignored) and fill the preview D1 id, admin allowlist emails, Access team domain (`https://<team>.cloudflareaccess.com`) and AUD. `workersDevSubdomain` defaults to `yamatcg`; adjust to your account subdomain.
5. First admin deploy (Access can be empty initially; the API fails closed until configured):

   ```powershell
   pnpm preview:admin:deploy
   ```

   In Cloudflare, protect the `atelier-admin-preview` Worker with Worker-scoped Access (email allowlist), copy the team domain/AUD into `.wrangler/preview.json`, then run `pnpm preview:admin:deploy` again. Verify incognito login, non-allowlisted denial, `/api/*` blocked without Access, and `/dev/*` returning 404 before seeding.
6. Enable the temporary public `r2.dev` URL on `atelier-otaku-media-preview-public` and put it in `.wrangler/preview.json` as `publicR2DevUrl` (used only at build time to read `current.json`/snapshots; all demo bucket data is public).
7. Stop `pnpm dev`, then:

   ```powershell
   pnpm preview:sync
   ```

   Log in to `https://atelier-admin-preview.<sub>.workers.dev/`, review, click “Publicar cambios” (a deploy-hook warning is expected; snapshot/current are written), then:

   ```powershell
   pnpm preview:public:deploy
   ```

   Public demo: `https://atelier-public-web-preview.<sub>.workers.dev/`.
8. Updates: preview-admin edits → “Publicar cambios” → `pnpm preview:public:deploy`. Local-dev changes → stop dev → `pnpm preview:sync` (overwrites preview D1 with local) → admin publish → `pnpm preview:public:deploy`.

Security notes: preview uses separate D1/R2, no production secrets/domain, no Turnstile/Resend, admin behind Access + JWT verification, public noindex/robots disallow and commission API not routed. Use the teardown/cleanup checklist above after the demo; preview resources are disposable and must not be reused for production.

## Runtime configuration

Names only are listed in `.env.example`; never commit real values.

- **Admin Worker (`apps/admin`)**: production requires `ENVIRONMENT=production`, `ADMIN_EMAILS`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`; secrets `DEPLOY_HOOK_URL`, `PUBLIC_BUILD_MANIFEST_URL`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `COMMISSION_NOTIFICATION_EMAIL`. Local dev uses `wrangler.jsonc` vars and the localhost-only `dev@localhost` identity, compiled out of production builds.
- **Public API Worker (`apps/public`)**: production requires `ENVIRONMENT=production`, bindings `DB`/`MEDIA_PRIVATE`, and secrets/vars `TURNSTILE_SECRET_KEY`, `RATE_LIMIT_SALT`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `COMMISSION_NOTIFICATION_EMAIL`. Development uses test mode with `wrangler.dev.jsonc` (official Turnstile test secret, local outbox); production refuses Turnstile test secrets and missing verification tokens.
- **Public site build (`apps/public`)**: `SNAPSHOT_POINTER_URL` (production build fetches `current.json` then snapshot; local builds fall back to the fixture snapshot), `PUBLIC_SNAPSHOT_URL` (direct snapshot override), `PUBLIC_MEDIA_BASE_URL` (defaults to local admin media in dev and `https://media.atelierotaku.es` in production), `PUBLIC_TURNSTILE_SITE_KEY`; optional `WORKERS_CI_COMMIT_SHA`/`GITHUB_SHA` for `build.json`.
- Local secrets belong in `.dev.vars` (gitignored); production secrets in Cloudflare Worker secrets.

## Assets and fonts

- Self-hosted WOFF2 fonts in `apps/public/public/fonts/` with their SIL Open Font License files: Fraunces, Outfit, Bangers and Baloo 2. No runtime font/CDN requests.
- Inline SVG icons and the provided logo at `apps/public/public/brand/logo.jpg` and `apps/admin/public/brand/logo.jpg`, with generated `favicon.png` in both apps. A higher-resolution or vector logo is still preferred for launch.
- The fixture hero uses a 640×853 px product photo (`images/hero.webp`, fixture content image `e1000001-…/640.webp`, 480/640 WebP variants); a higher-resolution original is still preferred; variants are never upscaled.
- Legal pages are drafts with bracketed placeholders pending owner details and legal review.

## Dependency and supply-chain policy

Direct dependencies are exact-pinned and limited to the `docs/DESIGN.md` §10.10 allowlist. `pnpm-workspace.yaml` enables `minimumReleaseAge` (3 days), `trustPolicy: no-downgrade`, `blockExoticSubdeps` and `strictDepBuilds` with explicit build approvals for `esbuild` and `workerd`. Do not add a package unless a platform/browser/Node API cannot do the job; see `AGENTS.md`.

Notes from installs:

- `@cloudflare/vite-plugin` is pinned to `1.72.3`; 2.x no longer reads `wrangler.jsonc` and requires a different config format not used by this design.
- `typescript` is pinned to `6.0.3` because `@astrojs/check` 0.9.12 accepts TypeScript `^5 || ^6`, not 7.
- `hono` 5.0.3 (already allowlisted) is now a direct dependency of both `@atelier/admin` and `@atelier/public` for the public commission Worker; no new package version was added.
- `sharp@0.35.6` is now a root devDependency used only by the local Wallapop seed script (added 2026-12-28 after re-verifying registry provenance, Apache-2.0 license, no install script and unchanged `allowBuilds`; lockfile package count stayed 516). It must never be imported by runtime Worker/SPA code and can be removed after seeding if no longer needed.
- `pnpm-workspace.yaml` overrides `css-select@7.0.0` and `css-what@8.1.0` (same maintainer/BSD-2-Clause/provenanced releases) to remediate late-2026 advisories in the build-time Astro/SVGO chain; they resolve `domutils@4.1.2`. `pnpm audit` reports no known vulnerabilities and `pnpm audit signatures` verifies all 516 packages. Revisit/remove overrides when Astro/SVGO updates its ranges.
