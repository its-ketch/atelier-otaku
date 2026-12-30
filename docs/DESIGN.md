# Atelier Otaku — Design Document

| Field                    | Value                                                                                                                                                                                                                                                       |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status                   | Draft v1.7 — Phase 0 local foundation, Phase 1 style lab/Mahou base style, Phase 2 local implementation and temporary `workers.dev` demo preview verified; pending: demo teardown/cleanup first, then manual QA and production Cloudflare setup (see §20.2) |
| Date                     | 2026-12-30                                                                                                                                                                                                                                                  |
| Product                  | Atelier Otaku — portfolio, catalog and link-in-bio hub                                                                                                                                                                                                      |
| Domain target            | `atelierotaku.es`                                                                                                                                                                                                                                           |
| Primary language         | Spanish (Spain)                                                                                                                                                                                                                                             |
| Recurring hosting budget | €0/month (domain is an annual cost)                                                                                                                                                                                                                         |

---

## 1. Executive summary

Atelier Otaku is a handmade studio that sells earrings, keychains and geeky treasures through Wallapop and shares its work on Instagram, TikTok and X. Today the public entry point is a Linktree page that only contains links.

This project replaces that Linktree with a proper Spanish-language site that works as a portfolio, catalog and hub. Visitors can browse every available piece, see its price and status, and go to Wallapop to buy it. Visitors who want a custom piece can send a commission request. The site does not process payments or orders in v1.

The site is designed to run entirely on Cloudflare's free tiers: Astro static pages for visitors, a small React admin application for catalog management, D1 for data, R2 for images, and Cloudflare Access for admin authentication. The only expected cash cost is the annual domain registration.

The first visual milestone is four distinct homepage concepts. One is selected and applied consistently to the rest of the site.

---

## 2. Context

### 2.1 Existing presence

| Channel   | Link                                                | Notes                                                  |
| --------- | --------------------------------------------------- | ------------------------------------------------------ |
| Instagram | https://www.instagram.com/otaku.atelier/            | Primary social channel                                 |
| Wallapop  | https://es.wallapop.com/user/atelierotaku-460902760 | Main sales channel; ~43 active items at time of review |
| Linktree  | https://linktr.ee/AtelierOtaku                      | Current link-in-bio hub                                |
| TikTok    | https://www.tiktok.com/@atelierotaku                | Listed on Linktree                                     |
| X         | https://x.com/AtelierOtaku                          | Listed on Linktree                                     |

Linktree description: “Handmade treasures & hobby collector. Discover my creations!” The brand is publicly named **Atelier Otaku**, while the Instagram handle is `otaku.atelier`.

Wallapop observations (18 December 2026):

- 43 items for sale, prices roughly €6–17.
- Mix of earrings and keychains, including geek/anime/game-inspired pieces.
- Seller location shown as 28013, Madrid.
- Images on the public profile are approximately 640 px wide.
- The profile is manually managed; there is no public API or reliable sync mechanism to use for this project.

### 2.2 Assets available now

- Brand colors: primary `#00007e` (deep navy), accent `#fbde22` (bright yellow).
- Logo image exists on Linktree (transparent PNG); the owner supplied a 150 px JPG logo in Phase 0, and a higher-quality/vector version is still requested for launch.
- Product photos exist on Wallapop; original phone photos will be requested for featured pieces. A temporary 640×853 px hero photo (fixture content image `e1000001-…/640.webp`, 480/640 WebP variants) is in place until higher-resolution originals are provided.
- No final copy, legal details or notification email addresses have been supplied yet.

---

## 3. Goals, non-goals and success criteria

### 3.1 Goals (v1)

1. Replace Linktree as the single “link in bio” destination.
2. Show all current pieces in a mobile-first catalog with photos, price, status and a Wallapop purchase link.
3. Let the owner manage the catalog from her phone, with simple photo upload and an explicit publish action.
4. Accept commission requests with clear expectations and an Instagram fallback.
5. Run at €0/month recurring cost without compromising reliability for the expected traffic.
6. Build a clean foundation for a future direct shop without implementing it now.

### 3.2 Non-goals (v1)

- Shopping cart, checkout, payment collection, invoices or shipping calculations.
- Customer accounts, favourites, reviews or public user-generated content.
- Automatic Wallapop synchronization (scraping or unofficial APIs).
- Live Instagram feed embedding.
- Multi-language content. Structure may allow English later.
- Blog, newsletter or visitor analytics in v1 (no cookies/consent banner required).
- Product variants, stock quantities, discount codes or made-to-order inventory.
- Native mobile applications.

### 3.3 Success criteria

- A visitor arriving from Instagram can reach a specific piece in two taps.
- The owner can publish a new piece from her phone in under three minutes excluding photo-taking.
- Published changes appear on the public site within a few minutes, and a failed build never takes the previous site offline.
- The public site scores Lighthouse ≥ 95 in Performance, Accessibility, Best Practices and SEO on mobile for representative pages.
- Monthly recurring infrastructure bill remains €0; only the domain renewal is paid.
- No security issue in the pre-launch checklist allows unauthenticated catalog writes or access to commission data.

---

## 4. Decisions

### 4.1 Locked decisions

| #   | Decision                                          | Choice                                                                                                                                                                                                                                                                                                          | Rationale                                                                                                                                                                                 |
| --- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Brand name                                        | Atelier Otaku                                                                                                                                                                                                                                                                                                   | Matches Linktree and Wallapop; domain target matches                                                                                                                                      |
| D2  | Domain                                            | `atelierotaku.es`                                                                                                                                                                                                                                                                                               | Spanish audience; `.com` variants were taken; `.es` appeared available at check time                                                                                                      |
| D3  | Languages                                         | Spanish only                                                                                                                                                                                                                                                                                                    | Fastest launch; matches Wallapop audience                                                                                                                                                 |
| D4  | Sales model                                       | Wallapop link per piece, Instagram DM fallback                                                                                                                                                                                                                                                                  | No payment/legal complexity while not registered for online sales                                                                                                                         |
| D5  | Product model                                     | Unique one-off pieces                                                                                                                                                                                                                                                                                           | Each piece is either available, reserved, sold or archived                                                                                                                                |
| D6  | Catalog scope at launch                           | All 43 current Wallapop items                                                                                                                                                                                                                                                                                   | Complete inventory from day one                                                                                                                                                           |
| D7  | Launch photos                                     | Originals for 5–8 featured pieces; Wallapop images for the rest                                                                                                                                                                                                                                                 | Best visual quality where it matters; fast seeding elsewhere                                                                                                                              |
| D8  | Categories                                        | Pendientes, Llaveros, Otros                                                                                                                                                                                                                                                                                     | Matches current inventory; manageable in admin                                                                                                                                            |
| D9  | Commission intake                                 | Form + Instagram fallback                                                                                                                                                                                                                                                                                       | Structured enquiries and an option for people without email                                                                                                                               |
| D10 | Admin users                                       | Owner (phone-first) and developer                                                                                                                                                                                                                                                                               | Two named admin emails; no shared passwords                                                                                                                                               |
| D11 | Visual selection                                  | Four distinct homepage concepts, choose one                                                                                                                                                                                                                                                                     | User wants to compare directions before committing                                                                                                                                        |
| D12 | Hosting                                           | Cloudflare free tiers only (no paid plan)                                                                                                                                                                                                                                                                       | Meets €0/month requirement                                                                                                                                                                |
| D13 | Public rendering                                  | Static Astro build, no database at visitor runtime                                                                                                                                                                                                                                                              | Avoids Workers Free CPU limits; robust under traffic                                                                                                                                      |
| D14 | Admin architecture                                | React SPA + Hono API on a separate admin hostname                                                                                                                                                                                                                                                               | First-class Cloudflare/Vite support; clean security boundary                                                                                                                              |
| D15 | Authentication                                    | Cloudflare Access one-time PIN                                                                                                                                                                                                                                                                                  | No password storage or reset flow to maintain                                                                                                                                             |
| D16 | Database                                          | Cloudflare D1 with typed prepared SQL statements and plain SQL migrations                                                                                                                                                                                                                                       | Native, free, sufficient for ≤150 pieces and low traffic; avoids ORM dependencies                                                                                                         |
| D17 | Media                                             | R2 public bucket via custom domain; private bucket for sensitive uploads                                                                                                                                                                                                                                        | Free egress, clear public/private separation                                                                                                                                              |
| D18 | Publishing                                        | Explicit “Publicar cambios” → revisioned JSON snapshot → rebuild deploy hook → public build manifest check                                                                                                                                                                                                      | Batching avoids unnecessary builds and accidental live edits; manifest confirms the requested revision is live                                                                            |
| D19 | Email                                             | Resend free tier                                                                                                                                                                                                                                                                                                | Commission notifications without running an email server                                                                                                                                  |
| D20 | Visitor analytics                                 | None in v1                                                                                                                                                                                                                                                                                                      | Cloudflare Web Analytics’ third-party beacon conflicts with the strict CSP and no-third-party-script rule; admin summary stays first-party from D1; revisit later with privacy/CSP review |
| D21 | Legal stance                                      | No online sales/payments in v1                                                                                                                                                                                                                                                                                  | Owner is not registered yet; sales remain on Wallapop                                                                                                                                     |
| D22 | Linktree                                          | Replaced by the new site; not linked from it                                                                                                                                                                                                                                                                    | The site itself is the hub                                                                                                                                                                |
| D23 | Styling                                           | Modern plain CSS with custom properties/design tokens; no Tailwind                                                                                                                                                                                                                                              | Zero extra styling dependencies; full control of four distinct themes; Astro scoped styles + CSS Modules in admin                                                                         |
| D24 | Dependencies                                      | Minimal allowlist; browser, Node and platform APIs first                                                                                                                                                                                                                                                        | Reduces install size, maintenance and supply-chain surface                                                                                                                                |
| D25 | Local development                                 | Localhost-first with local D1/R2 via Wrangler; no Docker or global CLIs                                                                                                                                                                                                                                         | Reproducible development without extra infrastructure                                                                                                                                     |
| D26 | Package safety                                    | pnpm 11 supply-chain protections, registry-only packages, provenance/trust review, lockfile, audits                                                                                                                                                                                                             | Reduces risk of compromised or unnecessary dependencies                                                                                                                                   |
| D27 | Catalog filters                                   | Static pre-rendered category/status filter routes; JavaScript enhances to chips                                                                                                                                                                                                                                 | Filters work with JavaScript disabled and keep canonical/indexing rules clear                                                                                                             |
| D28 | Catalog default and states                        | `/coleccion` shows all published pieces; sold cards are greyed and placed last; status views are Todas, Disponibles, Reservados, Vendidos                                                                                                                                                                       | Keeps the sold portfolio visible without confusing what can be bought                                                                                                                     |
| D29 | Reserved/sold CTA                                 | Hide the Wallapop CTA for reserved and sold pieces; show the Instagram fallback and explanatory copy                                                                                                                                                                                                            | Avoids sending buyers to inactive listings                                                                                                                                                |
| D30 | Publish confirmation                              | Public `build.json` manifest compared by the admin Worker                                                                                                                                                                                                                                                       | Confirms the requested revision is live without adding a broader Cloudflare API token                                                                                                     |
| D31 | Content images                                    | Hero and Sobre mí images uploaded through the same image pipeline (`content_images`)                                                                                                                                                                                                                            | Keeps non-product imagery manageable from the phone without raw HTML                                                                                                                      |
| D32 | Product deletion                                  | Drafts are hard-deletable; published/sold pieces can only be archived                                                                                                                                                                                                                                           | Preserves history and avoids breaking external links or records                                                                                                                           |
| D33 | Upload formats                                    | Android Chrome target; JPEG/PNG/WebP only; HEIC rejected with a clear message; variant format/widths stored                                                                                                                                                                                                     | Matches the owner’s device and avoids an extra HEIC dependency                                                                                                                            |
| D34 | Commission deletion                               | Admin can delete a request together with its private reference image                                                                                                                                                                                                                                            | Supports erasure requests and the retention policy without developer intervention                                                                                                         |
| D35 | Wallapop link assist (implemented pre-production) | On explicit admin action for an entered Wallapop item URL, a bounded server-side preview fills missing title/description/price/category hints and optionally imports listing photos through the image pipeline; existing values require confirmation; never auto-publishes; manual fallback; not automatic sync | Speeds up adding a piece from a phone while keeping a strict URL allowlist, review step, no scraping automation and no silent data overwrite                                              |

### 4.2 Rejected alternatives

| Alternative                                                                                           | Why rejected                                                                                                                                                     |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Next.js on Vercel Pro                                                                                 | Vercel Hobby forbids commercial use; Pro is $20/month. Also not needed for a mostly static catalog.                                                              |
| Next.js on Cloudflare Workers                                                                         | Cloudflare recommends vinext (beta) for new Next.js apps; OpenNext is the maintenance path. Adapter churn is unnecessary risk for this project.                  |
| ASP.NET Core + React on a VPS                                                                         | Uses C# experience but adds a monthly server cost and operational work (updates, backups, TLS). No capability needed here justifies it.                          |
| Astro/React SSR reading D1 on every request                                                           | Workers Free has a 10 ms CPU limit per invocation. Static output is safer under the free plan.                                                                   |
| Supabase/Neon + separate auth provider                                                                | Extra vendors and accounts; D1 + Access already cover the needs within one platform.                                                                             |
| Full e-commerce platform (Shopify, WooCommerce, etc.)                                                 | Monthly cost and out-of-scope features; no online checkout in v1.                                                                                                |
| Git-based CMS (Decap, etc.)                                                                           | Weak phone experience and no commission inbox; a small purpose-built admin is better.                                                                            |
| Automatic Wallapop sync or scraping                                                                   | No public API; brittle, likely against platform terms, and unnecessary for 43 items.                                                                             |
| Live Instagram feed embedding                                                                         | Requires tokens, adds third-party scripts/cookies and tracking, and may break silently.                                                                          |
| Cloudflare Web Analytics or other visitor analytics in v1                                             | Adds a third-party beacon and CSP exceptions for little value at this scale; admin reporting comes from D1. Revisit later with a privacy/CSP review.             |
| JavaScript-only catalog filters                                                                       | Fails the no-JavaScript acceptance criterion; static category/status routes are small at this catalog size.                                                      |
| Hard-deleting published or sold products                                                              | Loses catalog history and can break external links; archive already removes them from the public site.                                                           |
| Heavy/optional tooling (Tailwind, ORM, Vitest/Jest, Playwright, UI kits, router/state/form libraries) | Not needed for this scope; replaced by plain CSS, prepared SQL, Node's built-in test runner and native browser/Node APIs. Less install and supply-chain surface. |

---

## 5. Users and use cases

### 5.1 Visitor

- Arrives from Instagram, TikTok, X, Linktree or a shared link, mostly on a phone.
- Wants to see what is available, view photos and price, and buy via Wallapop.
- May want to request a custom piece inspired by an idea, character or colour palette.
- May just browse and leave.

### 5.2 Owner (admin)

- Uses a phone as the primary admin device.
- Needs to add a piece quickly: select photos, enter title/price/category, paste the Wallapop URL, publish.
- Needs to mark pieces as reserved or sold promptly.
- Needs to read and answer commission requests and mark them handled.
- Is not a developer; destructive actions need confirmation and clear state.

### 5.3 Developer

- Maintains code, Cloudflare configuration, domain/DNS, backups and future releases.
- Has access to the admin through a separate allowlisted email.
- Must be able to restore service and data without relying on the owner's phone.

### 5.4 Primary user journeys

1. **Buy from Instagram:** bio link → home → featured piece or Colección → product page → “Comprar en Wallapop” → Wallapop listing.
2. **Browse by category:** home → Pendientes/Llaveros → filter → product page.
3. **Check sold pieces:** Colección (sold cards greyed) or Colección → “Vendidos” → product page shows “Vendido”, no Wallapop CTA, the Instagram fallback and related available pieces.
4. **Request a commission:** home or Encargos → form → success state; or “Prefiero escribir por Instagram” → Instagram DM.
5. **Owner adds a piece:** `admin.atelierotaku.es` → Access email PIN → Productos → Nuevo → add photos → fill details → Guardar → Publicar cambios → public site updates.
6. **Owner marks sold:** Productos → piece → Disponibilidad: Vendido → Guardar → Publicar cambios.
7. **Owner handles commission:** Solicitudes → open request → contact sender → mark “Respondida” or “Archivada”.

---

## 6. Information architecture

### 6.1 Public routes

| Route                                       | Page                                                         | Purpose                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `/`                                         | Inicio                                                       | Brand statement, featured pieces, category shortcuts, about teaser, commission CTA, social links              |
| `/coleccion`                                | Colección                                                    | All published pieces, including sold greyed; default browse view                                              |
| `/coleccion/categoria/[categoria]`          | Colección (categoría)                                        | Pre-rendered category view, all statuses                                                                      |
| `/coleccion/estado/[estado]`                | Colección (estado)                                           | Pre-rendered status view: `disponibles`, `reservados`, `vendidos`                                             |
| `/coleccion/categoria/[categoria]/[estado]` | Colección (categoría y estado)                               | Pre-rendered combined filter view                                                                             |
| `/coleccion/[slug]`                         | Ficha de pieza                                               | Gallery, price, availability, description, materials/care, Wallapop CTA or Instagram fallback, related pieces |
| `/sobre-mi`                                 | Sobre mí                                                     | Bio, process, materials, care                                                                                 |
| `/encargos`                                 | Encargos                                                     | Commission explanation, form, Instagram fallback                                                              |
| `/privacidad`                               | Privacidad                                                   | Privacy notice and commission-form data processing                                                            |
| `/aviso-legal`                              | Aviso legal                                                  | Site ownership/contact information                                                                            |
| `/404`                                      | No encontrada                                                | Friendly Spanish 404 with links back to Colección/Inicio                                                      |
| `/laboratorio/estilo-1..4`                  | Style lab (kept active, `noindex`, Access-protected preview) | Mahou base style adjustments plus comparison with concepts 2–4                                                |

Additional route behaviour:

- `/sitemap.xml`, `/robots.txt`.
- Filter routes use fixed `categoria`/`estado` path prefixes, so they do not collide with `/coleccion/[slug]` product URLs. They are generated statically for every category and status combination, are `noindex, follow`, canonicalise to `/coleccion`, and are excluded from the sitemap; product pages remain indexable.
- Trailing-slash policy chosen once and applied with canonical URLs.
- Unknown product slugs return HTTP 404 with the branded 404 page.
- The style-lab routes are Access-protected on a preview hostname whenever shared outside the owner/developer; `noindex` alone is not privacy. They remain active as the visual adjustment workspace (not linked from public navigation) rather than being removed after selection.
- No `/cookies` page is required while no non-essential cookies exist.

### 6.2 Global navigation

- **Header (mobile):** wordmark/logo left, menu button right; drawer with Inicio, Colección, Sobre mí, Encargos, Instagram, Wallapop.
- **Header (desktop):** wordmark left; nav centre/right; small Instagram and Wallapop icon links.
- **Footer:** short brand line, social links (Instagram, Wallapop, TikTok, X, email), legal links, copyright. No Linktree link.
- **Sticky mobile CTA on product page:** “Comprar en Wallapop” only when `availability = available` and a Wallapop URL exists. Reserved and sold pieces do not show it. It must not cover content or conflict with browser safe areas.

### 6.3 Public page specifications

#### Inicio

- Hero: editable optional kicker (“Hecho a mano en Madrid”), brand proposition title, supporting subtitle and optional caption under the visual (“✦ Colección hecha a mano · Piezas únicas ✦”), primary CTA “Ver la colección”, secondary “Encargos”. Featured visual uses the uploaded `hero` content image when set, otherwise the first available featured piece’s cover (preferring original photos), falling back to the newest available piece’s cover.
- “Destacados”: 3–6 pieces flagged as featured, available pieces first and sold pieces excluded. If fewer than 3 available pieces are flagged, fill remaining slots with the newest available pieces; if fewer than 3 published pieces exist, show what exists.
- Optional announcement line (site-wide bar) appears above the hero when configured in Contenido.
- Category cards/links: Pendientes, Llaveros, Otros.
- About teaser with link to Sobre mí.
- Commission banner with link to Encargos.
- Social row with Instagram, Wallapop, TikTok, X and email.
- No autoplaying carousel; no auto-rotating content.

#### Colección

- Default `/coleccion` shows all published pieces, including sold. Default order: available featured first, then remaining available, then reserved, then sold; newest first within each group.
- Sold cards are visually muted/greyed with a “Vendido” badge and readable text (the muted styling is never the only indicator); they remain browsable in every view and have a dedicated Vendidos view.
- Filters: category chips (Todas, Pendientes, Llaveros, Otros and any added categories) and status chips (Todas, Disponibles, Reservados, Vendidos). Status views map to `available`, `reserved` and `sold` respectively.
- Filtered views are pre-rendered static routes: category (`/coleccion/categoria/[categoria]`), status (`/coleccion/estado/[estado]`) and combined. Chips are plain links; JavaScript progressively enhances them to in-place filtering with the History API. They work fully with JavaScript disabled. Filter routes are `noindex, follow`, canonical to `/coleccion`, and excluded from the sitemap.
- Card: cover photo, title, price, availability badge (“Disponible”, “Reservado”, “Vendido”), category label.
- Archived pieces are never shown publicly.
- Empty states for categories/status views with no pieces.
- For 43 items, no search or pagination is required. If the catalog grows past ~100 pieces, add static pagination (preferred) or simple client-side filtering.

#### Ficha de pieza

- Breadcrumb: Inicio / Colección / [Title].
- Gallery: cover + thumbnails; keyboard-accessible lightbox with focus trap and Escape to close; swipe on touch; no autoplay.
- Title, price formatted in EUR (`es-ES`), availability badge.
- Description (plain text, line breaks preserved).
- Optional details: materials, approximate dimensions, care instructions.
- Primary CTA (only when `availability = available` and a Wallapop URL exists): “Comprar en Wallapop” → validated external Wallapop URL, opens in new tab with `rel="noopener noreferrer"`.
- Secondary CTA: “Preguntar por Instagram” → configured Instagram DM link (e.g. `https://ig.me/m/otaku.atelier`, editable in Contenido and validated to `ig.me`/`instagram.com`).
- If no Wallapop URL exists on an available piece, only the Instagram fallback is shown.
- Reserved/sold state: explanatory text (“Reservado”/“Vendido”); the Wallapop CTA and sticky mobile CTA are hidden and the Instagram fallback remains; related available pieces are shown.
- Related pieces: up to four from the same category, excluding the current piece; only available pieces are eligible.
- Share button uses the Web Share API when available, with copy-link fallback.
- Structured data (`Product` JSON-LD) only when data is complete and valid; price/availability must match the page (`InStock` for available, `LimitedAvailability` for reserved, `SoldOut` for sold).

#### Sobre mí

- Short hero with editable optional eyebrow (“El taller”), title, optional lead line, optional portrait/workshop image uploaded in Contenido (`about_portrait` content image, same pipeline as product images, with alt text).
- Bio, process, materials, care and “hecho a mano en Madrid” style copy. The process section (optional eyebrow “Cómo trabajo”, optional section title “Hecho a mano, pieza a pieza” and three cards with editable title and body each) is editable in Contenido as plain text.
- CTA to Colección and Encargos.
- Content comes from `site_content`, editable in admin (plain text with line breaks; no raw HTML). Optional decorative fields (hero kicker/caption, about eyebrow/lead, process eyebrow/title) render only when non-empty; legacy stored content without those keys falls back to the previous default copy. Content image references are stored as `content_images` IDs; image metadata and URLs are included in the snapshot.

#### Encargos

- Explanation of the commission process: idea → budget/scope → acceptance → handmade creation → delivery via agreed channel.
- Clear note that v1 does not accept payments on the site; payment/delivery details are agreed directly.
- Form: nombre, email o Instagram, idea, presupuesto opcional, imagen de referencia opcional (one image), consent checkbox.
- Required privacy consent with link to `/privacidad`; form cannot submit without it.
- Visible alternative: “¿Prefieres Instagram? Escríbeme por DM” → Instagram link. This fallback is always available even if JavaScript, Turnstile or the API fails.
- The form itself requires JavaScript for Turnstile and client-side compression; without JavaScript the Instagram fallback is the supported path.
- Success state replaces the form and explains what happens next; no personal data is echoed beyond a first name.
- Error states are announced to assistive technology and preserve entered data.

#### Legal pages

- Spanish legal notice and privacy notice, linked in the footer from every page.
- Privacy notice covers: data controller identity/contact, purposes (answering commission requests), legal basis (consent/request), categories of data, recipients/processors (Cloudflare, Resend), international transfers if applicable, retention, rights (access, rectification, erasure, objection, portability, restriction), how to exercise them, and complaint right before the Spanish data protection authority (AEPD).
- Legal notice includes owner identity and effective contact as required; owner to confirm final wording.
- These texts are a product specification, not legal advice; they should be reviewed before launch.

### 6.4 Admin routes

| Route               | Screen               | Purpose                                                                                                                          |
| ------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `/`                 | Resumen              | Pending/live status from `build.json`, confirmation states/retry, latest commissions, quick actions                              |
| `/productos`        | Productos            | List/filter/search; status and availability badges                                                                               |
| `/productos/nuevo`  | Nuevo producto       | Create draft and upload photos                                                                                                   |
| `/productos/[id]`   | Editar producto      | Edit fields, photos, availability, publish state                                                                                 |
| `/solicitudes`      | Solicitudes          | Commission inbox by status; local dev outbox panel                                                                               |
| `/solicitudes/[id]` | Detalle de solicitud | Contact link, reference image, status changes, notification retry, delete with confirmation                                      |
| `/contenido`        | Contenido            | Editable hero/about/commission texts, announcement, content images (alt required) and social links                               |
| `/ajustes`          | Ajustes              | Category add/rename/reorder/delete guard, read-only identity, publish status, catalog/content JSON export (commissions excluded) |

Admin is mobile-first: wordmark links to Resumen; bottom navigation for Productos, Solicitudes, Contenido and Ajustes; a clear “Nuevo producto” action; large tap targets; forms usable one-handed.

---

## 7. Visual design

### 7.1 Brand foundations

- **Name:** Atelier Otaku.
- **Personality:** handmade, fandom-loving, playful, magical-girl sparkle, warm and trustworthy. Never corporate or generic template-like.
- **Core palette:**
  - Navy `#00007e` — primary brand anchor, headings, dark sections.
  - Yellow `#fbde22` — accent, highlights, stars, primary CTAs on navy.
  - Supporting neutrals per chosen style (cream/off-white, lavender, blush, etc.).
- **Typography:** self-hosted WOFF2 files committed to the repository with their licenses (no Fontsource package, no Google Fonts requests). Two families maximum: one display/heading face and one body/UI face. Body text minimum 16 px; line height 1.5+.
- **CSS approach:** modern plain CSS with custom properties/design tokens; Astro scoped styles for the public site and CSS Modules/plain CSS for admin. No Tailwind or CSS framework.
- **Shape language:** rounded corners, sparkles, stars, ribbons and moon motifs, applied with restraint so product photos remain the hero.
- **Imagery:** real product photos dominate; decorative graphics never obscure or compete with items. Featured hero uses original high-resolution photos only.
- **Icons:** inline SVG copied from a consistent open-source icon set (license noted); no icon package or icon font.

### 7.2 Accessibility and colour rules

- Target WCAG 2.2 AA.
- `#fbde22` is never used for small text on white/cream. Yellow text appears only on navy/dark backgrounds, or yellow is a background with navy text.
- Body copy uses navy `#00007e` on light surfaces or off-white on navy; check contrast >= 4.5:1 for body and >= 3:1 for large text/UI boundaries.
- Visible focus rings on all interactive elements; skip-to-content link; logical heading order; meaningful alt text; no keyboard traps; lightbox and mobile menu manage focus correctly.
- Respect `prefers-reduced-motion`; sparkle/twinkle animations are subtle, pauseable/disabled, and never required to understand content.
- Touch targets at least 44 × 44 px.
- Forms have persistent visible labels, not placeholder-only labels.

### 7.3 Four homepage concepts (style lab)

Each concept is a distinct homepage composition using the same real content and images. All are temporary `noindex` routes until one is selected, and are Access-protected on the preview hostname.

| Concept                    | Mood                                                             | Layout and decoration                                                                                                                                                            | Typography                                                       |
| -------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **1. Mahou Star Atelier**  | Playful otaku + celestial magical girl; dreamy but product-first | Navy night-sky hero with cream content sections, glowing yellow stars/moons, thin ribbon lines, sparkle details; product cards like collectible cards with subtle glossy borders | Expressive serif italic headings + clean humanist sans body      |
| **2. Retro Arcade Otaku**  | High-energy manga/arcade                                         | Navy + yellow dominant, hot pink/cyan small accents, halftone dots, pixel stars, speed lines, comic-panel/sticker badges (“NUEVO”, “ÚLTIMA UNIDAD”), chunky product frames       | Heavy condensed/rounded display + clean sans                     |
| **3. Pastel Ribbon Dream** | Soft kawaii magical girl; cute and handmade                      | Cream/lavender/blush washes, navy text, yellow ribbon and star accents, rounded cards, bows, hand-drawn doodles, soft gradients                                                  | Friendly rounded sans + handwritten accent for short labels only |
| **4. Moonlit Couture**     | Dark editorial magical girl; elegant and mysterious              | Deep navy canvas, jewel-like yellow highlights, sparse iridescent gradients, crescent/star details, thin rules, generous space, editorial photography                            | High-contrast fashion serif + minimal sans                       |

Selection outcome:

1. **Mahou Star Atelier (concept 1) is the selected base style** for the public site.
2. It is applied across all public pages and shared components; `/laboratorio/estilo-1/` renders the same shared home component so future visual adjustments can be previewed there.
3. `/laboratorio/estilo-1..4/` and the lab navigation stay active for comparison and adjustments; the lab is never linked from public navigation, stays `noindex`, and is Access-protected before sharing outside the owner/developer.
4. The other three concepts remain available only in the lab and are not applied to public pages.

### 7.4 Responsive behaviour

- Mobile-first breakpoints; primary target widths 360–430 px, then tablet and desktop.
- Catalog: 2 columns on typical phones, 3 on tablet, 4 on wide desktop. Featured hero never relies on stretched 640 px Wallapop images.
- Product gallery supports touch swipe and reduced-motion preferences.
- Admin: single-column forms on phone; two-column layout allowed on desktop.

### 7.5 Motion

- Small entrance/fade transitions and sparkle accents only; no parallax-heavy scrolling; no auto-playing video or carousel.
- `prefers-reduced-motion: reduce` disables decorative animation.
- Animations must not block input or delay LCP.

---

## 8. Functional requirements

### 8.1 Catalog management

- Create, edit, archive and delete drafts.
- Fields per product: title, slug (auto-generated from title, editable), description, price in EUR, category, availability, Wallapop URL, optional Instagram URL, featured flag, optional materials/dimensions/care, photos (up to 8).
- Photo management: add from camera/gallery, reorder, select cover, set alt text, remove. Upload progress and retry on failure.
- Photo acceptance and limits: JPEG, PNG and WebP only (Android Chrome is the primary upload target). HEIC/HEIF, SVG and other formats are rejected client-side with a clear message; source files must be ≤15 MB and ≤8000 × 8000 px. The server enforces max 8 images per product, max 3 variants per image, max 5 MB per uploaded variant and magic-byte validation.
- Client-side processing before upload:
  - Decode and correct EXIF orientation.
  - Create up to three widths: 480, 960, 1600 px. Never upscale; deduplicate target widths that exceed the source (e.g. a 640 px source yields 480 and 640) and always produce at least one variant.
  - Encode WebP by default; encode JPEG only when the browser cannot encode WebP. Record the format and actual variant widths per image.
  - Strip EXIF/GPS metadata.
- Product lifecycle:
  - `status`: `draft` (never public) → `published` (eligible for public site) → `archived` (hidden from public, kept for history).
  - `availability`: `available` → `reserved` → `sold` (sold pieces remain publicly visible but muted).
  - Drafts may be hard-deleted after confirmation. Published and sold pieces are never hard-deleted from the admin; archive them and publish to remove them from the public site while keeping history. Only a developer maintenance procedure may purge archived rows if ever required.
- Default slug uniqueness handled with suffix; changing a published slug creates a new URL (v1 has no redirect table; warn the admin when editing a published slug).
- Price stored as integer cents; published products require `price_cents > 0`; display formatted with `Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })`.
- URL validation: Wallapop URLs must be HTTPS and on an allowlisted Wallapop host; Instagram URLs must be HTTPS and on `instagram.com`/`instagr.am`; the Instagram DM CTA setting may also use `ig.me`; social links are limited to allowlisted hosts.
- **Wallapop link assist** (D35, implemented pre-production): in the product editor, pasting a valid `https://es.wallapop.com/item/<slug>` URL offers an explicit “Rellenar desde Wallapop” action. The authenticated admin endpoint (`POST /api/wallapop/preview`) validates the exact URL/host, performs a bounded fetch with timeout, manual redirects (3xx rejected) and response-size limit, parses the listing page's `__NEXT_DATA__` SSR payload into validated plain-text title, description, price in EUR cents, category hint and allowlisted CDN image URLs, and never returns raw HTML or seller data. It fills empty fields only; replacing populated fields requires explicit confirmation. Optional listing photos are fetched only from the allowlisted Wallapop image CDN through the authenticated `GET /api/wallapop/image` proxy and processed through the existing browser image pipeline/upload limits; the public site never hotlinks Wallapop images. It never auto-publishes, never overwrites silently and always falls back to manual entry with a clear generic message if Wallapop blocks, changes markup, returns CAPTCHA or fails the network. Automatic Wallapop synchronization remains a non-goal (§3.2).
- Categories: seed `Pendientes`, `Llaveros`, `Otros`; admin can rename/reorder/add categories; a category with products cannot be deleted without reassigning them.

### 8.2 Publishing workflow

1. Admin saves edits to D1. The public site is unchanged while there are unpublished changes.
2. A deterministic snapshot (`site.json`) is built from published products and current `site_content`, categories and image metadata. Its `revision` is the SHA-256 hash of the canonical payload. The admin API computes the same revision from D1 and shows a persistent “Cambios sin publicar” state whenever it differs from the last confirmed live revision (or when no publish has been confirmed yet), with a “Publicar cambios” button.
3. On publish, the admin API:
   - Validates all published products (required fields, valid category, `price_cents > 0`, at least one image, valid URLs) and content. Invalid data is rejected with a field-level error list; no snapshot or build is created.
   - Writes the immutable snapshot to `snapshots/<revision>.json` and updates the `current.json` pointer (`revision`, `snapshot_key`, `published_at`) in the public R2 bucket with `Cache-Control: no-store` semantics.
   - Calls the Workers Builds deploy hook for the public site.
   - Records the attempt in `publish_events` and `audit_log`.
4. The public build fetches the latest `current.json` with a cache-busting query, validates the snapshot schema, generates all static pages, filter routes, sitemap and feeds, and writes a public `build.json` manifest (`revision`, `snapshot_key`, `published_at`, `built_at`, `build_commit`; no secrets) into the output.
5. Cloudflare deploys the new build; the previous deployment stays live if the build fails.
6. The admin API server-side fetches the fixed public `build.json` URL with cache-busting and compares its `revision` with the latest publish request. A 5-minute confirmation window drives “En vivo” (confirmed), “Publicación solicitada” (pending) and “No confirmada” (unconfirmed/drift) states; confirmation is stored on the publish event. Manifest fetch/parse failures never report live. A failed deploy hook is surfaced immediately with a retry option; an unconfirmed or failed build is shown with instructions to check Workers Builds and retry.
7. Overlapping publishes do not rely on deploy-hook deduplication for correctness: builds always read the latest `current.json`, the UI disables the button while its request is in flight and polls while pending, and if `build.json` does not match the latest requested revision the admin shows unconfirmed/drift and allows retrying. Previous snapshots: latest 20 plus the current pointer snapshot are retained by the maintenance job.
8. Publishing does not delete previous R2 image objects immediately. Automatic orphan image sweeping is deferred post-launch (§13.1, §20.2); admin deletion remains the normal cleanup path and snapshots are pruned by retention.

### 8.3 Commission requests

- Public form posts JSON/multipart to `https://atelierotaku.es/api/commissions`. The form requires JavaScript for Turnstile and client compression; the Instagram fallback is always visible without JavaScript.
- Anti-abuse controls run before any database write: Turnstile verification, honeypot, timing check and rate limiting (see §11.7). Rate limiting uses a short-lived salted HMAC of the client IP in `commission_rate_limits` (10-minute window, max 5; rows pruned after 24 hours); raw IPs are never stored or logged.
- Validation: name (required, 2–80 chars), contact (required, 3–120 chars; either a valid email or an Instagram handle), message (required, 20–2000 chars), optional budget (≤80 chars), optional single reference image (JPEG/PNG/WebP, ≤5 MB after client compression), consent (must be true). Contacts are normalised and stored with `contact_type` (`email` or `instagram`); Instagram handles drop a leading `@`.
- On success:
  - Insert into `commission_requests` with `contact_type`, status `new` and consent timestamp.
  - If a reference image exists, store it in the private R2 bucket and save only its key.
  - Send a notification email to the configured admin address via Resend; the email contains request details, a deep link to the admin request and, when `contact_type = email`, `reply_to` set to the requester’s email. It never contains an unauthenticated private-image URL.
  - Response always uses a generic success message so attackers cannot enumerate configuration. No auto-reply is sent to the visitor in v1.
- If Resend fails, the request remains stored and the visitor still sees success; the admin inbox is the source of truth and the notification can be retried manually from the admin detail view (`POST /api/commissions/:id/notify`). In local development, notifications are never sent; the payload is written to private R2 under `dev-outbox/<id>.json` and shown in the Solicitudes screen.
- Admin inbox: list by status (`new`, `replied`, `archived`), detail view with contact link (email `mailto:` or Instagram profile/DM link), reference image via authenticated proxy, mark replied/archived, and delete a request with confirmation. Deletion removes the row and its private R2 reference image (immediate best-effort delete with scheduled cleanup fallback) and is recorded in `audit_log`.
- Requests older than 12 months are reviewed for deletion/archival per the privacy policy; the admin delete action is the normal way to honour erasure requests.
- No payment, account, or public reply is created from the form.

### 8.4 Content and settings

- Editable via admin as plain text (line breaks preserved, no raw HTML): home hero kicker/title/subtitle/caption, about eyebrow/title/lead/body, about process section eyebrow/title and three process cards (title and body), commission intro and process text, contact/social links (including the Instagram DM CTA URL), optional announcement line. The optional kicker/caption/eyebrow/lead/process heading fields hide when saved empty; stored legacy content without those keys keeps the previous default copy.
- The optional announcement line renders as a plain site-wide bar under the header on public pages and is hidden when empty.
- Content images are uploaded in Contenido through the same image pipeline as product images (JPEG/PNG/WebP, variants, alt text) and stored in `content_images`. Current slots: `hero` and `about` (`about_portrait`; Sobre mí, optional). `site_content` stores image IDs; replacing/removing an image is a normal unpublished content change. Content images require non-empty alt text; referenced images cannot be deleted until the reference is removed and saved.
- Alt text is required for informative content images; an empty alt is allowed only for purely decorative images (not used by current slots).
- The admin content API saves all `site_content` keys in one batch (validated with shared Zod schemas) and writes an audit entry. Category management validates unique names, keeps slugs stable on rename, auto-generates unique slugs for new categories, orders categories explicitly and refuses deletion while products reference them. Ajustes JSON export includes all categories, products/statuses, images and content but excludes commissions, audit logs and publish events.
- Social links are constrained to allowlisted hosts; invalid links are rejected.
- All text is rendered as escaped text; no `dangerouslySetInnerHTML`.
- Changes follow the same save → publish workflow.

### 8.5 Reporting

- No visitor analytics or public beacon is included in v1 (D20); the public CSP is limited to self and Turnstile.
- Admin summary: total products by status, pending/live publish revision, last publish time and confirmation state, new commission count.
- Outbound Wallapop click tracking is not required for v1. If analytics or click tracking is added later, prefer a privacy-preserving first-party approach and update CSP, privacy notice and this section first.

---

## 9. Data model

D1 (SQLite) accessed through small typed repository functions using prepared SQL statements. Schema changes are plain SQL migration files applied with Wrangler; there is no ORM. All timestamps are UTC ISO-8601 strings. IDs are UUIDv4 strings generated server-side with `crypto.randomUUID()`. Prices are integer cents.

### 9.1 Tables

**`categories`**

| Column                  | Type                       | Notes             |
| ----------------------- | -------------------------- | ----------------- |
| id                      | text PK                    |                   |
| slug                    | text unique not null       | e.g. `pendientes` |
| name                    | text not null              | e.g. `Pendientes` |
| position                | integer not null default 0 |                   |
| created_at / updated_at | text not null              |                   |

**`products`**

| Column                  | Type                               | Notes                            |
| ----------------------- | ---------------------------------- | -------------------------------- |
| id                      | text PK                            |                                  |
| slug                    | text unique not null               | URL segment                      |
| title                   | text not null                      |                                  |
| description             | text not null default ''           | Plain text                       |
| price_cents             | integer not null                   | >= 0                             |
| currency                | text not null default 'EUR'        |                                  |
| category_id             | text FK → categories.id            | restrict/not null                |
| status                  | text not null default 'draft'      | `draft`, `published`, `archived` |
| availability            | text not null default 'available'  | `available`, `reserved`, `sold`  |
| is_featured             | integer boolean not null default 0 |                                  |
| wallapop_url            | text nullable                      | Validated allowlisted URL        |
| instagram_url           | text nullable                      | Validated allowlisted URL        |
| materials               | text nullable                      |                                  |
| dimensions              | text nullable                      |                                  |
| care                    | text nullable                      |                                  |
| published_at            | text nullable                      |                                  |
| sold_at                 | text nullable                      |                                  |
| created_at / updated_at | text not null                      |                                  |

Indexes: `products(status, availability)`, `products(category_id)`, `products(is_featured)`, `products(updated_at)`.

**`product_images`**

| Column              | Type                                    | Notes                                                                            |
| ------------------- | --------------------------------------- | -------------------------------------------------------------------------------- |
| id                  | text PK                                 |                                                                                  |
| product_id          | text FK → products.id on delete cascade |                                                                                  |
| base_key            | text not null                           | e.g. `products/{productId}/{imageId}`; variants at `{base_key}/{width}.{format}` |
| alt_text            | text not null default ''                |                                                                                  |
| format              | text not null                           | `webp` or `jpeg`                                                                 |
| variant_widths_json | text not null                           | JSON array of actual output widths, e.g. `[480,640]`                             |
| width               | integer nullable                        | Original processed width (after orientation)                                     |
| height              | integer nullable                        | Original processed height (after orientation)                                    |
| position            | integer not null default 0              | Cover is the lowest position                                                     |
| created_at          | text not null                           |                                                                                  |

**`content_images`**

| Column              | Type                     | Notes                                                               |
| ------------------- | ------------------------ | ------------------------------------------------------------------- |
| id                  | text PK                  |                                                                     |
| base_key            | text not null            | e.g. `content/{imageId}`; variants at `{base_key}/{width}.{format}` |
| alt_text            | text not null default '' | Required for informative images                                     |
| format              | text not null            | `webp` or `jpeg`                                                    |
| variant_widths_json | text not null            | JSON array of actual output widths                                  |
| width               | integer nullable         | Original processed width                                            |
| height              | integer nullable         | Original processed height                                           |
| created_at          | text not null            |                                                                     |

**`site_content`**

| Column     | Type          | Notes                                                                  |
| ---------- | ------------- | ---------------------------------------------------------------------- |
| key        | text PK       | e.g. `hero`, `about`, `commission`, `social_links`, `announcement`     |
| value_json | text not null | JSON validated by shared Zod schema; may reference `content_images.id` |
| updated_at | text not null |                                                                        |

**`commission_requests`**

| Column                  | Type                        | Notes                                |
| ----------------------- | --------------------------- | ------------------------------------ |
| id                      | text PK                     |                                      |
| name                    | text not null               |                                      |
| contact                 | text not null               | Normalised email or Instagram handle |
| contact_type            | text not null               | `email` or `instagram`               |
| message                 | text not null               |                                      |
| budget                  | text nullable               | Free-form, short                     |
| reference_image_key     | text nullable               | Private R2 key only                  |
| status                  | text not null default 'new' | `new`, `replied`, `archived`         |
| consent_at              | text not null               | Timestamp of privacy consent         |
| created_at / updated_at | text not null               |                                      |

**`audit_log`**

| Column        | Type          | Notes                                                                              |
| ------------- | ------------- | ---------------------------------------------------------------------------------- |
| id            | text PK       |                                                                                    |
| actor_email   | text not null | From verified Access JWT                                                           |
| action        | text not null | e.g. `product.create`, `product.publish`, `commission.status`, `commission.delete` |
| entity_type   | text not null |                                                                                    |
| entity_id     | text nullable |                                                                                    |
| metadata_json | text nullable | No secrets or full PII copies                                                      |
| created_at    | text not null |                                                                                    |

**`publish_events`**

| Column            | Type          | Notes                                         |
| ----------------- | ------------- | --------------------------------------------- |
| id                | text PK       |                                               |
| actor_email       | text not null |                                               |
| snapshot_key      | text not null | Immutable snapshot R2 key                     |
| snapshot_revision | text not null | SHA-256 of canonical snapshot                 |
| requested_at      | text not null |                                               |
| status            | text not null | `requested`, `hook_failed`, `confirmed`       |
| confirmed_at      | text nullable | When public `build.json` matched the revision |
| note              | text nullable | Error summary                                 |

**`commission_rate_limits`** (migration `0002_rate_limits.sql`)

| Column       | Type          | Notes                                                   |
| ------------ | ------------- | ------------------------------------------------------- |
| key_hash     | text not null | Salted HMAC-SHA-256 of the client IP; never the raw IP  |
| window_start | text not null | UTC ISO start of the 10-minute window                   |
| count        | integer       | Submission count in the window (max 5 before rejection) |
| updated_at   | text not null | Last increment                                          |

Primary key: `(key_hash, window_start)`. Index on `window_start`; rows older than 24 hours are pruned opportunistically by the endpoint. Ephemeral counters are excluded from backups.

### 9.2 Product state rules

- Public snapshot includes only products where `status = 'published'`.
- `availability` controls the badge and CTAs: `available` shows the Wallapop CTA when a URL exists; `reserved` and `sold` hide it and show the Instagram fallback. All three states remain publicly visible; sold cards are greyed and sorted last.
- `archived` is excluded entirely.
- A product without a Wallapop URL can be published only with the Instagram fallback visible; admin warns if both are missing.
- Before publication a product requires title, slug, category, `price_cents > 0` and at least one image.
- Drafts can be hard-deleted; published and sold pieces can only be archived.
- Content images are referenced only from `site_content`; removing a reference makes the image eligible for orphan cleanup.

### 9.3 Future shop extension (not implemented in v1)

When online sales are added after registration and legal updates:

- `orders`: id, stripe_checkout_session_id, payment_status, customer_email, shipping_address_json, subtotal_cents, shipping_cents, total_cents, currency, created_at.
- `order_items`: id, order_id, product_id, title_snapshot, image_url_snapshot, price_cents_snapshot, quantity (always 1 for unique pieces).
- Optional `customers` only if needed; avoid creating accounts unless required.
- Unique products set `availability = 'sold'` atomically when payment is confirmed; Stripe webhook is the source of truth and must be idempotent.
- Existing product IDs, slugs and price fields remain valid.

---

## 10. Technical architecture

### 10.1 High-level diagram

```text
                         Social links / Linktree replacement
                                        │
                                        ▼
                        https://atelierotaku.es
                ┌────────────────────────────────────────────┐
                │ Worker: public-web                         │
                │  • Static Astro build (HTML/CSS/JS/images) │
                │  • /api/commissions (Hono + Turnstile)     │
                └───────────────┬────────────────────────────┘
                                │ (commission writes only)
                                ▼
    ┌──────────────────────┐    ┌──────────────────────────┐
    │ D1: atelier-otaku    │◄───┤ Worker: admin            │
    │ products, content,   │    │  https://admin.atelier…  │
    │ commissions, audit   │    │  Cloudflare Access (OTP) │
    └───────────┬──────────┘    │  React SPA + Hono API    │
                │               └──────────┬───────────────┘
                │                          │ write published snapshot
                │                          ▼
                │               ┌──────────────────────────┐
                └──────────────►│ R2 (private)             │
                                │  commission reference    │
                                │  images, DB backups      │
                                └──────────────────────────┘
                                           │
                                           ▼
                                ┌──────────────────────────┐
                                │ R2 (public)              │
                                │  media.atelierotaku.es   │
                                │  optimized images,       │
                                │  site snapshot history   │
                                └────────────┬─────────────┘
                                             │ build fetches snapshot
                                             ▼
                                Workers Builds deploy hook
                                             │
                                             ▼
                                Astro static rebuild → public-web
```

### 10.2 Stack

| Layer                 | Technology                                                       | Notes                                                                                      |
| --------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Public site           | Astro (current stable), TypeScript, modern plain CSS             | Static output; no runtime DB; CSS custom properties/design tokens; no Tailwind             |
| Admin UI              | React, Vite, TypeScript, CSS Modules/plain CSS                   | Client-side SPA served as static assets; native forms/state; no UI kit or router library   |
| Admin/public API      | Hono on Cloudflare Workers                                       | Tiny, low-CPU routes                                                                       |
| Shared package        | TypeScript, Zod                                                  | Snapshot schema, product/form validation, formatting helpers                               |
| Database              | Cloudflare D1 + typed prepared SQL statements                    | Plain SQL migrations applied with Wrangler; no ORM                                         |
| Object storage        | Cloudflare R2                                                    | Public and private buckets                                                                 |
| Auth                  | Cloudflare Access (one-time PIN) + `jose` JWT verification       | No app-managed passwords                                                                   |
| Email                 | Resend REST API via `fetch`                                      | From verified sending subdomain; no SDK                                                    |
| Anti-abuse            | Cloudflare Turnstile, honeypot, timing check, rate limits        | Commission form only                                                                       |
| Visitor analytics     | None in v1                                                       | No third-party beacon; admin reporting comes from D1                                       |
| CI/CD                 | GitHub + Workers Builds                                          | Deploy hooks for content rebuilds; public `build.json` manifest confirms the live revision |
| Scheduled maintenance | Cloudflare Cron Trigger in the admin Worker                      | Daily D1 export/retention and orphan cleanup                                               |
| Quality               | Biome, Node built-in test runner (`node --test`), GitHub Actions | Typecheck, lint, unit tests, audit; no Vitest/Playwright by default                        |
| Fonts/icons           | Self-hosted WOFF2 files + inline SVG                             | No external font/icon CDNs or packages                                                     |
| Dependencies          | Lean allowlist (see §10.10)                                      | Exact pins + pnpm 11 supply-chain protections                                              |

### 10.3 Hostnames and routing

| Hostname                                 | Worker / target                | Protection                                                                                               |
| ---------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `atelierotaku.es`, `www.atelierotaku.es` | `public-web`                   | Public; static assets + `/api/commissions`                                                               |
| `admin.atelierotaku.es`                  | `admin`                        | Cloudflare Access on the entire hostname; API also verifies JWT; `workers.dev` and preview URLs disabled |
| `media.atelierotaku.es`                  | R2 public bucket custom domain | Public read-only; no listings                                                                            |
| `send.atelierotaku.es` (or similar)      | Resend DNS records             | Sending only; SPF, DKIM and DMARC configured                                                             |
| `hola@atelierotaku.es` (optional)        | Cloudflare Email Routing       | Forward to owner's private inbox                                                                         |

`www` redirects permanently to the apex domain. The R2 public bucket does not use `r2.dev` in production.

The admin Worker's `workers.dev` hostname and preview URLs are disabled so Access cannot be bypassed by a second hostname. Preview deployments are Access-protected or isolated without production data; style-lab routes are never publicly exposed. The admin JWT verification remains defence in depth even when the hostname is protected.

### 10.4 Repository layout

```text
/
├─ apps/
│  ├─ public/        # Astro static site + Hono public commission Worker
│  └─ admin/         # React SPA + Hono admin Worker + scheduled backup
├─ packages/
│  └─ shared/        # Zod schemas, snapshot types, formatting, shared helpers
├─ data/
│  └─ fixtures/      # deterministic local catalog fixtures, media and fallback snapshot
├─ docs/
│  └─ DESIGN.md
├─ scripts/          # local seed/reset helpers and snapshot validation (not deployed)
├─ package.json
├─ pnpm-workspace.yaml # workspace + pnpm supply-chain settings
├─ pnpm-lock.yaml
├─ .npmrc              # registry + save-exact=true
└─ README.md
```

- One pnpm lockfile; CI installs with `--frozen-lockfile`.
- Public and admin are independent Workers deployed from their own app directories. `apps/public` contains both the Astro static site and the Workers Static Assets + Hono API Worker (`src/worker`, `wrangler.jsonc` production config, `wrangler.dev.jsonc` local API config, `scripts/dev.mjs`); `apps/public/test` holds public Worker tests. `apps/admin` contains the admin SPA/Worker and maintenance/publish-state modules.
- Environment-specific values are documented in-repo without secret values.
- The direct dependency allowlist is small and reviewed; see §10.10.

### 10.5 Request flows

**Visitor requesting a static page**

1. Cloudflare edge serves the prerendered asset from the Worker's static assets.
2. No Worker script execution and no D1/R2 query occur for HTML/CSS/JS.
3. Images load from `media.atelierotaku.es` through Cloudflare cache with long-lived cache headers.

**Commission submission**

1. Browser posts same-origin to `/api/commissions`.
2. Public Worker reads a byte-bounded multipart body, rejects unknown/duplicate fields, applies honeypot and timing checks, validates payload with Zod (including contact type/normalisation), verifies Turnstile server-side, then increments an HMAC-hashed IP rate-limit counter in D1 (10-minute window, max 5).
3. Worker validates the optional reference image headers/dimensions (JPEG/PNG/WebP, ≤5 MB), stores it in private R2 under `commissions/{id}/...`, and inserts the commission into D1.
4. Worker sends a Resend notification via `fetch` (API key as Worker secret) with `reply_to` when the contact is an email and returns a generic success response. In development/test mode with the official Turnstile test secret, verification runs without external calls; production refuses test secrets/missing tokens. Local development writes the notification to private R2 `dev-outbox/<id>.json` instead of sending email.
5. Email failure or unavailable Resend config leaves the stored request in the admin inbox; an authenticated retry endpoint (`POST /api/commissions/:id/notify`) resends or updates the local outbox.

**Admin request**

1. Request to `admin.atelierotaku.es` passes Cloudflare Access; unauthenticated users see the Access PIN screen.
2. Admin Worker verifies the `Cf-Access-Jwt-Assertion` JWT (signature, issuer, audience, expiry) and that the email is in the configured allowlist.
3. Static admin assets are served; API calls are same-origin and require the verified identity.
4. Mutations write D1; image uploads stream to the public/private R2 buckets without server-side image processing.

**Wallapop link assist (implemented pre-production, D35)**

1. Admin pastes a Wallapop item URL and triggers “Rellenar desde Wallapop” from the product editor.
2. Admin Worker requires an authenticated admin identity, validates the exact `https://es.wallapop.com/item/<slug>` URL shape/allowlist, and fetches only that URL with a timeout, bounded response size and redirects revalidated against the same allowlist (or disabled).
3. Worker parses the SSR/JSON data into a small typed preview (safe plain-text metadata, price in cents, category hints, allowlisted image URLs); it never returns raw upstream HTML, cookies, seller data or arbitrary URL content.
4. UI fills only empty fields after review; non-empty fields require explicit confirmation. Optional photos are imported via an authenticated allowlisted image-CDN proxy and the normal browser image pipeline; no auto-publish.
5. Any fetch/parse/CAPTCHA/blocking failure returns a generic error and keeps manual entry available; no automatic retries or background catalog sync.

**Publish**

1. Admin API validates published data, computes the deterministic snapshot revision and writes immutable `snapshots/<revision>.json` plus the no-cache `current.json` pointer to the public R2 bucket.
2. Admin API calls the Workers Builds deploy hook URL held as a Worker secret.
3. The public site build fetches `current.json` cache-busted, downloads and validates the snapshot, renders all routes/filter pages, and emits `build.json` through the static `/build.json` endpoint from the same loaded snapshot; invalid pointer/snapshot data fails the build.
4. A failed build leaves the previous deployment live.
5. Admin status requests compare the fixed public `build.json` revision with the latest `publish_events` request, use a 5-minute confirmation window for pending/unconfirmed states, and never report live if the manifest cannot be verified.

### 10.6 Image pipeline

- Browser decodes JPEG/PNG/WebP, applies orientation, strips metadata via canvas re-encoding, and produces variants at 480/960/1600 px. Widths are deduplicated against the source and never upscaled (a 640 px source yields 480 and 640); at least one variant is always produced.
- WebP is the default encoding; JPEG is used only when the browser cannot encode WebP. The format and actual variant widths are stored per image (`product_images`/`content_images`) and included in the snapshot.
- Accepted source types are JPEG, PNG and WebP; HEIC/HEIF, SVG and other formats are rejected with a clear admin message. Source limits: ≤15 MB and ≤8000 × 8000 px. The server enforces max 8 images per product, max 3 variants per image, max 5 MB per uploaded variant, magic-byte validation and count/size limits. Content images use the same pipeline and limits, one per content slot.
- Uploads go through the authenticated admin API as compressed bytes; Cloudflare Workers Free CPU is not used for image encoding.
- Public bucket keys are content-scoped: `products/{productId}/{imageId}/{width}.{format}` and `content/{imageId}/{width}.{format}` (`.webp` or `.jpg`). The public bucket contains only processed, non-sensitive images.
- Responsive `srcset` and `sizes` are generated at build from the stored variant widths; width/height attributes prevent layout shift; below-the-fold images lazy-load; only the LCP image is eager/high priority.
- Cache headers: immutable, one-year cache for versioned image and snapshot keys; `current.json` and `build.json` use no-store/revalidation so status checks are never stale; HTML uses appropriate no-cache/revalidation.
- Wallapop CDN images are fetched during the one-time local seed process for the owner's own listings, converted to variants (e.g. 640 px sources yield 480 and 640), and uploaded to R2. The public site never hotlinks Wallapop CDN URLs, so pages do not break when listings are removed.

### 10.7 Environments and configuration

| Environment | Purpose               | Data                                                                                                             |
| ----------- | --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Local       | Localhost development | Local D1/R2 simulations via Wrangler under `.wrangler/state`; fixtures only                                      |
| Preview     | PR/branch previews    | Isolated preview D1/R2 or read-only mock; never production PII; admin and style-lab previews protected by Access |
| Production  | Live site             | Production D1/R2, custom domains                                                                                 |

- No Docker, database server or global CLI installations are required. Node 24 LTS and pnpm 11 are the only machine prerequisites; Wrangler is a project dev dependency.
- No staging environment is required for v1; preview deployments cover review needs. Preview admin deployments never use production D1/R2 or production secrets, and preview URLs for the admin Worker are disabled or Access-protected (see §10.3).
- Local admin development must not bypass production Access. Any dev-auth bypass is compiled only in non-production builds and must fail closed if `ENVIRONMENT !== 'development'`.
- The admin Worker requires production `ENVIRONMENT=production`, `ADMIN_EMAILS`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `DEPLOY_HOOK_URL`, `PUBLIC_BUILD_MANIFEST_URL`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `COMMISSION_NOTIFICATION_EMAIL`. Local dev values live in `wrangler.jsonc`/`wrangler.dev.jsonc` placeholder vars and are excluded from production builds where applicable.
- The public API Worker requires `ENVIRONMENT`, `DB`, `MEDIA_PRIVATE`, `TURNSTILE_SECRET_KEY`, `RATE_LIMIT_SALT`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `COMMISSION_NOTIFICATION_EMAIL`. Secrets are set with `wrangler secret put` in production (never committed); `apps/public/wrangler.dev.jsonc` contains only local test values (official Turnstile test secret, local salt, local notification addresses).
- Public Astro build vars: `PUBLIC_TURNSTILE_SITE_KEY`, `SNAPSHOT_POINTER_URL` (or `PUBLIC_SNAPSHOT_URL` override), `PUBLIC_MEDIA_BASE_URL`; optional `WORKERS_CI_COMMIT_SHA`/`GITHUB_SHA` feed `build.json.buildCommit` (falls back to `local`).
- Secrets are stored with `wrangler secret put` (production) and `.dev.vars` (local, gitignored). No secrets are committed.
- See §10.9 for the complete localhost workflow, scripts, ports and service stubs.

### 10.8 Seed and migration strategy

- One-time local seed script reads a prepared JSON/CSV manifest of the 43 Wallapop items (title, description, price, category, Wallapop URL, image list/URLs, featured flag, optional original photo paths).
- Script downloads/converts images locally with `sharp` (dev-only; not deployed), applies the same 480/960/1600 deduplicated, never-upscaled width rules and WebP-first encoding, records `format` and `variant_widths_json`, uploads variants to R2 via scoped S3 credentials, and inserts rows into D1 via Wrangler or import SQL. Node 24 runs the TypeScript script directly via native type stripping; no `tsx`/`ts-node` dependency.
- `sharp` is the only non-runtime package installed solely for this one-time import; it is not part of the runtime deploy and may be removed once seeding is complete (or omitted if product photos are prepared manually).
- Featured pieces use original photo files instead of the Wallapop CDN versions.
- The script is idempotent by a stable source key and is not deployed or exposed as an API.
- From launch onward, the admin UI is the normal way to add or edit products.

**Local real-catalog seed (planned next step; local-only)**

- The local-only `pnpm seed:wallapop` script populates `.wrangler/state` (gitignored) with the owner's real active Wallapop catalog and photos, keeping committed synthetic fixtures/tests unchanged (implemented 2026-12-28; see §20.1/§20.2 item 3).
- Source: the owner's public Wallapop profile SSR payload (`__NEXT_DATA__` `publishedItems`) plus the profile's public pagination endpoint (`api/v3/users/<id>/items?since=`) and item pages when needed for fields/images. This is a one-time local import, not an automated sync or cron; respect Wallapop terms/blocking and run it with an identifying user agent only on explicit developer/owner action.
- Import maps Wallapop items into `Pendientes`, `Llaveros` and `Otros` (title/description keyword hints; unmatched/doubtful items default to `Otros` with an optional local override file for owner review). Reserved listings map to `reserved`; missing/deleted listings are not invented.
- A gitignored local manifest/media cache stays under `.wrangler/wallapop/` (never committed). Images are downloaded from the allowlisted Wallapop CDN only when needed, decoded/resized locally with dev-only exact-pinned `sharp@0.35.6` (prebuilt platform binary; no install script) under the same EXIF orientation, 480/960/1600 no-upscale/deduplicated, WebP-first/JPEG fallback, metadata-stripping and input-pixel/size limits as the browser pipeline.
- Workflow: stop dev servers → `pnpm db:reset:local` (wipes local-only test data) → `pnpm seed:wallapop` (optional `--refresh`) → review overrides/`review.json` and feature flags/category mapping in admin → publish locally → verify public pages/images/links. `sharp` is a root dev-only dependency (update §10.10, run `pnpm check:deps`/signatures); it must never be imported by runtime Worker/SPA code and may be removed after import if no longer needed.

### 10.9 Local development workflow (localhost)

Local development is a first-class, zero-cost workflow. It must work from a clean checkout on Windows, macOS and Linux using only Node.js 24 LTS and pnpm 11. No Docker, local database server, global Wrangler install or extra system tooling is required. Wrangler is a project dev dependency; D1 and R2 run locally through Wrangler/Miniflare.

**First run**

```powershell
pnpm install
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

**Scripts**

| Command                                 | Purpose                                                                                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                              | Starts the public dev runner (Astro 4321 + public commission API Worker 8788) and admin (8787) in parallel using pnpm's workspace runner; no `concurrently` |
| `pnpm dev:public`                       | Public runner: Astro dev server at `http://localhost:4321` plus API Worker at `http://localhost:8788` (Astro proxies `/api`)                                |
| `pnpm dev:admin`                        | Admin React SPA + Hono Worker at `http://localhost:8787` using the Cloudflare Vite plugin and local bindings                                                |
| `pnpm --filter @atelier/public dev:api` | Public commission API Worker only at `http://localhost:8788` against local D1/R2 state                                                                      |
| `pnpm db:migrate:local`                 | Applies plain SQL migrations to the local D1 database (including `0002_rate_limits.sql`)                                                                    |
| `pnpm db:seed:local`                    | Loads the small committed fixture dataset (categories, sample products and fixture media into local R2)                                                     |
| `pnpm db:reset:local`                   | Destructive helper that deletes `.wrangler/state` and re-runs migrations + fixtures (never touches production)                                              |
| `pnpm seed:full --manifest <path>`      | Optional one-time local import of the 43-item manifest using local images/URLs and local or explicitly configured dev resources; never runs automatically   |
| `pnpm build`                            | Builds the static public site (including `build.json`) and the admin Worker bundle                                                                          |
| `pnpm preview`                          | Serves the production build locally against local bindings for a production-like check                                                                      |
| `pnpm verify`                           | Runs typecheck, Biome check, Node unit tests, snapshot validation, build and snapshot checks; same commands CI uses                                         |

**Local servers and data**

- Public: `http://localhost:4321`; admin: `http://localhost:8787`; public commission API: `http://localhost:8788`. All bind to `127.0.0.1`/localhost by default; no `0.0.0.0` binding unless explicitly requested for LAN debugging.
- The public API Worker shares local D1 and both R2 simulations with the admin Worker via the root `.wrangler/state`; `apps/public/wrangler.dev.jsonc` supplies local-only bindings/vars. `apps/public/scripts/dev.mjs` starts Astro and Wrangler with Node built-ins; Astro proxies `/api/*` to `127.0.0.1:8788`. Because Astro `trailingSlash: always` runs before Vite's proxy in dev, the commission script posts to `/api/commissions/` in dev and the proxy strips the trailing slash before forwarding; production posts to `/api/commissions`. Wrangler is started with `--inspector-port 0` to avoid the known concurrent inspector-port 9229 race with the admin Vite Workerd process.
- **Single dev session:** only one `pnpm dev` session can use fixed ports `4321`, `8787` and `8788` at a time. Stop the existing session (`Ctrl+C`) before starting another; a second instance now fails fast in `apps/public/scripts/dev.mjs` because the public dev runner preflights `4321` and `8788` and exits with a clear Spanish message while leaving the first session untouched (Vite `strictPort` covers `8787`). Shutdown kills the full child process tree (`taskkill /T /F` on Windows, process groups on POSIX) so `astro`/`wrangler`/`workerd` do not orphan; stale processes can still be inspected via `Get-NetTCPConnection -LocalPort 4321,8787,8788` / `taskkill /PID <pnpm-pid> /T /F`.
- `pnpm seed:wallapop` writes local-only real catalog data/media under `.wrangler/state` after `pnpm db:reset:local` (see §10.8) without modifying committed fixtures.
- Local D1 and both R2 buckets (public/private simulations) are configured through Wrangler bindings and persisted in `.wrangler/state` (gitignored). Data survives restarts and is removed with `pnpm db:reset:local`.
- The public dev site reads the local published snapshot through a dev-only admin Worker endpoint (`http://localhost:8787/dev/snapshot`) and uses local media URLs served by the same Worker (`http://localhost:8787/dev/media/...`; production uses `https://media.atelierotaku.es`). The Astro dev loader re-reads the snapshot per request, so a local publish appears on the next page load without restarting either server. It never reads production R2/D1. Local builds without `SNAPSHOT_POINTER_URL` write a fixture-based `dist/build.json` (`snapshotKey: "fixture"`, `buildCommit: "local"`); production builds use the validated pointer/snapshot and fail otherwise.
- Local commission submissions are stored in D1 and, when a reference image is present, in private local R2; local notifications are written to private R2 `dev-outbox/<id>.json` and listed in the admin Solicitudes screen (and `/dev/outbox`). The authenticated notification retry writes the outbox locally in dev.
- Manual maintenance trigger for developer checks: authenticated `POST http://localhost:8787/api/maintenance/run` (same dev identity as admin); writes a local D1 backup to private R2 and prunes old backups/snapshots without deleting referenced data.
- `pnpm db:seed:local` also uploads the small committed fixture media set into local R2 so fixtures render with no network access.
- The default fixture seed is deterministic and uses no real personal data. `sharp` is used only by the optional local `seed:wallapop` script; normal fixture seeding does not need it.
- No production secrets are required or accepted for local work. Production-only secrets stay in Cloudflare; local config contains only local/test values and `.dev.vars` is gitignored.
- Scripts avoid shell-specific environment syntax (`ENVIRONMENT=...`). Configuration comes from `wrangler.jsonc`/`wrangler.dev.jsonc` vars and `.dev.vars`; Node scripts use `--env-file`/`process.env`, so the same commands work in PowerShell, cmd, bash and zsh without `cross-env`.

**Local authentication**

- Cloudflare Access cannot run on localhost. The admin Worker accepts a single development identity, `dev@localhost`, only when all of the following are true:
  - `ENVIRONMENT === 'development'`;
  - the request hostname is `localhost` or `127.0.0.1`;
  - the build is a development build (the bypass code is excluded from production builds).
- If dev auth is enabled outside those conditions, the Worker refuses to start or returns an error (fail closed). Production always verifies the `Cf-Access-Jwt-Assertion` and checks the email allowlist.
- The admin UI shows an “Entorno local” badge when using the dev identity.
- Tests cover that a production configuration with dev-auth enabled is rejected, and that protected API routes reject unauthenticated requests without the dev flag.

**Third-party stubs locally**

| Service                    | Local behaviour                                                                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cloudflare Turnstile       | `wrangler.dev.jsonc` uses Cloudflare's documented test secret; local development treats test mode as passed without network calls and no production key is needed. Production refuses test secrets/missing tokens and verifies real tokens via `fetch` to siteverify.          |
| Resend                     | Disabled in development; commission requests are stored in D1 and notification payloads are written to private local R2 `dev-outbox/<id>.json` (listed in Solicitudes and `/dev/outbox`). No real email is sent and no Resend key is needed; retry updates the outbox locally. |
| Workers Builds deploy hook | Disabled; “Publicar” writes a local snapshot to local R2, bumps `current.json` and records `publish_events`; no Cloudflare hook is called. The local public dev site picks it up on the next request; no deploy hook secret is needed.                                         |
| Cloudflare Access          | Replaced by the localhost-only development identity described above.                                                                                                                                                                                                           |
| R2 public/private buckets  | Local Miniflare simulations; public API and admin share the same root `.wrangler/state` bindings.                                                                                                                                                                              |

**Preview and phone testing**

- `pnpm build && pnpm preview` verifies the built output locally against local bindings.
- Real-device testing uses Cloudflare preview deployments (with admin and style-lab previews Access-protected and never using production PII) or manual LAN access to the public dev server only; never the admin surface. Localhost is never exposed through ngrok, Cloudflare Tunnel or similar.
- `pnpm db:seed:local` also seeds the local R2 fixture media, so a clean checkout needs no external image downloads for basic browsing.
- An optional “remote dev” mode may point Wrangler at dedicated development D1/R2 resources using separate non-production credentials and an explicit environment flag; it must never use production bindings by default.

**Clean-checkout exit criterion**

A new machine with Node 24 LTS and pnpm 11 can run `pnpm install`, `pnpm db:migrate:local`, `pnpm db:seed:local`, `pnpm dev` and use both localhost apps without Docker, global CLIs or production credentials.

### 10.10 Dependency minimization and package allowlist

**Policy**

- Prefer browser, Node and Cloudflare platform APIs before adding a package.
- Every direct dependency must have a concrete reason; no package for something that is a short native implementation.
- No new dependency without updating this section and reviewing it against §11.9.
- No UI component kits, CSS frameworks, utility libraries, icon packages, state managers, form libraries, date libraries, test frameworks or SDKs unless a documented need appears later.
- Direct versions are exact; all versions are resolved through `pnpm-lock.yaml`; nothing is installed globally except the package manager itself.
- The Node package manager is pnpm; no npm/yarn mix. `packageManager` pins the pnpm major/minor and `engines`/`.nvmrc` pins Node 24 LTS.

**Approved direct dependency allowlist (candidate)**

| Package                                                         | Area                  | Why it is needed                                                    | Notes                                                                              |
| --------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `astro`                                                         | Public site framework | Static site generation, routing, scoped styles, build               | Main framework; includes its own build toolchain                                   |
| `@astrojs/check`                                                | Dev/typecheck         | Typecheck `.astro` files                                            | Official Astro package                                                             |
| `react`, `react-dom`                                            | Admin UI              | Interactive admin SPA                                               | Public site does not hydrate React                                                 |
| `hono`                                                          | Worker API            | Small router/middleware for public commission and admin APIs        | Direct dependency of both public and admin Workers; zero/minimal runtime footprint |
| `zod`                                                           | Shared validation     | Validate API inputs, forms and published snapshot                   | Used client and server                                                             |
| `jose`                                                          | Admin security        | Verify Cloudflare Access JWT/JWKS signatures                        | Only in admin Worker                                                               |
| `vite`, `@vitejs/plugin-react`, `@cloudflare/vite-plugin`       | Admin build/dev       | React SPA build and local Worker bindings with HMR                  | Official Vite/Cloudflare packages                                                  |
| `typescript`, `@types/node`, `@types/react`, `@types/react-dom` | Dev/typecheck         | Strict TypeScript across workspace                                  | Dev only                                                                           |
| `wrangler`                                                      | Dev/deploy CLI        | Local D1/R2/Workers simulation, migrations, type generation, deploy | Project dev dependency, not global                                                 |
| `@biomejs/biome`                                                | Dev quality           | Lint + format in one tool                                           | Replaces ESLint + Prettier                                                         |
| `sharp`                                                         | One-time seed only    | Local decode/resize/encode of product photos for import             | Root dev-only (`0.35.6`); never imported by runtime code; removable after seeding  |

**Deliberately not installed**

- Tailwind CSS, PostCSS plugins, CSS-in-JS, UnoCSS, Bootstrap or component kits.
- Drizzle, Prisma, Kysely or any ORM/query builder.
- Vitest, Jest, Playwright, Cypress, jsdom, happy-dom or `@cloudflare/vitest-pool-workers` in the default toolchain.
- React Router, TanStack Query, Redux, Zustand, react-hook-form, formik or validation UI kits.
- Icon packages, font packages (Fontsource), date libraries, `lodash`, `axios`.
- Resend SDK, Turnstile wrapper packages, Google Analytics or any tag manager.
- `dotenv`, `tsx`, `ts-node`, `concurrently`, `nodemon`.
- ESLint, Prettier, Husky, lint-staged.
- `@cloudflare/workers-types` (use `wrangler types` to generate binding types).
- Docker or database client libraries.

**What replaces them**

| Need                    | Built-in replacement                                                       |
| ----------------------- | -------------------------------------------------------------------------- |
| CSS architecture/themes | Plain CSS custom properties, Astro scoped `<style>`, CSS Modules           |
| SQL access/migrations   | D1 prepared statements + plain `.sql` migrations applied via Wrangler      |
| Unit tests              | Node 24 built-in test runner (`node --test`) and `node:assert`             |
| Email                   | `fetch` to Resend REST API                                                 |
| Turnstile               | Cloudflare script + `fetch` siteverify call                                |
| Router (admin)          | Small typed History API hook / view state                                  |
| Forms/state             | Native React state + FormData + shared Zod schemas                         |
| IDs/date/currency       | `crypto.randomUUID()`, `Intl.NumberFormat`, `Intl.DateTimeFormat`          |
| Env loading             | Wrangler `.dev.vars`/`wrangler.jsonc`; Node `--env-file` for local scripts |
| Parallel dev scripts    | pnpm workspace parallel runner                                             |
| Icons/fonts             | Inline SVG + self-hosted WOFF2 files                                       |
| Sitemap                 | Small build-time route generator                                           |
| Worker types            | `wrangler types`                                                           |

**Registry verification at planning time (2026-12-18)**

Read-only checks against `registry.npmjs.org` showed provenance and trusted-publisher metadata for the latest stable versions of: `astro` 7.5.2, `@astrojs/check` 0.9.12, `react`/`react-dom` 19.3.1, `hono` 5.0.3, `zod` 4.6.7, `jose` 6.3.1, `vite` 8.4.4, `@vitejs/plugin-react` 6.3.1, `@cloudflare/vite-plugin` 2.2.0, `wrangler` 4.176.0, `@biomejs/biome` 2.6.11 and `sharp` 0.35.6. `typescript` 7.1.2 is the official Microsoft package (official repository) but did not expose npm provenance/trusted-publisher metadata at check time; it is a documented exception in the package review. These versions are a planning snapshot, not a lockfile: exact versions are re-verified against the registry and pinned at install time.

**Pinned at first implementation (2026-12-21)**

Installed exact versions: `astro` 7.5.2, `@astrojs/check` 0.9.12, `react`/`react-dom` 19.3.1, `hono` 5.0.3, `zod` 4.6.7, `jose` 6.3.1, `vite` 8.4.4, `@vitejs/plugin-react` 6.3.1, `@cloudflare/vite-plugin` 1.72.3, `wrangler` 4.176.0, `@biomejs/biome` 2.6.11, `typescript` 6.0.3, `@types/node` 24.19.5, `@types/react` 19.3.4, `@types/react-dom` 19.3.0; root dev-only `sharp` 0.35.6 added 2026-12-28 for the local Wallapop seed. Differences from the planning snapshot:

- `@cloudflare/vite-plugin` is pinned to 1.72.3 (released 2026-12-17, provenance verified) because 2.x no longer reads `wrangler.jsonc` and requires a new `cloudflare.config.ts` format; 1.72.3 keeps Wrangler configuration and local bindings consistent with the rest of this design.
- `typescript` is pinned to 6.0.3 because `@astrojs/check` 0.9.12 accepts `^5 || ^6`, not 7. The official Microsoft package remains the documented provenance exception.
- Newer patches published on 2026-12-21 (`hono` 5.0.4, `vite` 8.4.5, `wrangler` 4.176.1, `@cloudflare/vite-plugin` 2.2.1) were skipped because they were less than the 3-day `minimumReleaseAge`.
- `pnpm audit --audit-level high` passes and `pnpm audit signatures` verifies all installed packages. At initial pinning, `pnpm audit` reported three moderate advisories in the build-time transitive chain `astro > svgo > css-select > css-what`; as of 2026-12-26 the overrides recorded above resolve no known vulnerabilities across all severities. Review before launch.

**Dependency changes after Phase 2 local items (2026-12-26)**

- `hono@5.0.3` (already in the allowlist and lockfile for the admin Worker) was added as a direct dependency of `@atelier/public` for the public commission API Worker. No new package version or transitive dependency was added; `pnpm install` updated workspace import links and `pnpm check:deps` was re-run.
- New advisories for the existing build-time chain `astro > svgo > css-select > css-what/domutils` (2 high, 6 moderate in `domutils@3.2.2`/`css-what@7.0.0`) were remediated with `pnpm-workspace.yaml` overrides forcing `css-select@7.0.0` and `css-what@8.1.0`, which resolve `domutils@4.1.2`/`domhandler@6`/`dom-serializer@3`. These are the same maintainer (`fb55`), BSD-2-Clause, registry-provenanced releases older than the 3-day minimum (released March–December 2026); no direct dependency was added. `pnpm audit` (all severities) reports no known vulnerabilities and `pnpm audit signatures` verifies all 516 installed packages. `pnpm --filter @atelier/public build` passes with the overrides; keep this override under review and remove it when Astro/SVGO ships compatible ranges.

**Dependency changes after the Wallapop seed setup (2026-12-28)**

- `sharp@0.35.6` was added as a root devDependency for the local-only Wallapop seed (§10.8/§20.2 item 3). Re-verified against `registry.npmjs.org`: maintainer `lovell`, license Apache-2.0 (platform binaries `Apache-2.0 AND LGPL-3.0-or-later`), registry provenance/SLSA attestation, prebuilt optional binaries only and no install script; `allowBuilds` stayed unchanged and the lockfile package count stayed 516 because 0.35.6 was already resolved transitively via Astro. It must never be imported by runtime Worker/SPA code, must never be bundled/deployed, and can be removed once seeding is complete. `pnpm check:deps` passes (0 vulnerabilities, 516 verified signatures).

**Adding a package later**

1. Prove the platform/browser/Node API cannot reasonably do it.
2. Check registry metadata: official repository, maintainers, release age (≥3 days), provenance/trusted publisher, license, dependency count, open advisories, release history.
3. Prefer zero/small dependency packages; read the install scripts and source for small packages.
4. Add exact version; update this section and the lockfile; run `pnpm audit` and `pnpm audit signatures`.
5. If it needs install scripts, add it to `allowBuilds` only after review; otherwise leave blocked.

---

## 11. Security

Security is a first-class requirement even though the site is small. The design assumes the public internet is hostile, the commission form is the only public write surface, and the admin controls the business's catalog.

### 11.1 Assets to protect

- Admin capability: create/edit/archive/publish products, delete drafts, and edit site content.
- Commission requests: names, contact details, messages, optional reference images.
- Private R2 objects: commission reference images, backups.
- Cloudflare, GitHub, Resend, domain registrar and email accounts.
- Deploy hook URL and Cloudflare API tokens.
- Integrity of the public site and its content (no defacement, malicious redirects or injected scripts).

### 11.2 Threat model

| Threat                         | Examples                                                                                        | Mitigation                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unauthenticated admin access   | Guessing admin URL, stolen session, forged JWT header, bypass via `workers.dev` or preview URL  | Cloudflare Access on the entire admin hostname; `workers.dev`/preview URLs disabled for the admin Worker; previews protected by Access; API verifies JWT signature/audience/issuer/expiry; email allowlist; no admin app login form                                                                                                                                                                           |
| Credential theft               | Reused passwords, phishing                                                                      | No app passwords; OTP emails; Cloudflare and email accounts protected with strong unique passwords + MFA; short Access session duration                                                                                                                                                                                                                                                                       |
| XSS / injection                | Malicious text in product fields or commission form                                             | React escaping; no raw HTML rendering; plain-text fields; strict CSP; Zod validation; parameterised D1 prepared statements only                                                                                                                                                                                                                                                                               |
| Malicious uploads              | Script disguised as image, oversized file, decompression bomb, EXIF GPS leak, HEIC/SVG payloads | Client-side format rejection and re-encode; source limits (≤15 MB, ≤8000 × 8000 px); server checks counts, variant sizes, MIME/magic bytes; raster JPEG/PNG/WebP only; no SVG/HEIC uploads; private bucket; metadata stripped; `Content-Disposition`/nosniff on private downloads                                                                                                                             |
| Spam / abuse                   | Commission form flooding, phishing links                                                        | Turnstile, honeypot, timing check, size limits, Free-plan edge rate limit where available plus a privacy-preserving fallback, generic success responses                                                                                                                                                                                                                                                       |
| SSRF / open redirect           | Admin-entered URLs used as links or fetched server-side                                         | URL host allowlist; HTTPS only; no server-side fetching of arbitrary admin URLs. Outbound admin fetches are the fixed public `build.json` URL and the D35 link assist: strictly validated `es.wallapop.com/item/<slug>` page and allowlisted `cdn.wallapop.com` image fetches, admin-only, bounded timeout/size, manual redirects (3xx rejected), typed plain-text parser output only; no arbitrary URL fetch |
| Secret leakage                 | Tokens in repo, browser bundle, logs                                                            | Secrets only in Worker secrets/local `.dev.vars`; never in client code; secret scanning; scoped tokens; rotation runbook                                                                                                                                                                                                                                                                                      |
| Supply-chain compromise        | Malicious npm package or GitHub Action                                                          | Minimal dependencies, lockfile enforcement, pinned Actions by SHA, dependency review/audit, least-privilege CI token                                                                                                                                                                                                                                                                                          |
| Denial of service / bill shock | Flooding API endpoints or image URLs                                                            | Static pages bypass Worker; Turnstile/rate limits; cache-friendly images; usage alerts; no paid overages enabled                                                                                                                                                                                                                                                                                              |
| Phishing / brand impersonation | Copycat site or fake Wallapop listings                                                          | Custom domain with DNSSEC/registrar lock; clear external-link behaviour; report impersonation; owner controls social accounts                                                                                                                                                                                                                                                                                 |
| Account takeover / loss        | Lost phone, former collaborator, expired domain                                                 | MFA, recovery codes, two allowlisted admins, registrar auto-renew/lock, offboarding checklist                                                                                                                                                                                                                                                                                                                 |
| Data loss                      | Accidental delete, bad migration, corrupted build                                               | D1 Time Travel, scheduled exports, snapshot history, restore runbook, tested restore                                                                                                                                                                                                                                                                                                                          |
| Defacement / malicious publish | Compromised admin session or insider misuse                                                     | Access session limits and revocation, allowlist, audit log, publish snapshot history, quick rollback                                                                                                                                                                                                                                                                                                          |

### 11.3 Authentication and access control

- **Admin authentication is delegated to Cloudflare Access.**
  - Access application covers all of `admin.atelierotaku.es` and all paths.
  - Login method: One-time PIN to email (optionally add an identity provider later).
  - Policy: allow only explicitly listed admin email addresses; deny everyone else.
  - Session duration: short enough to limit risk (e.g., 1 week), with re-authentication for a lost/stolen device via Access session revocation.
  - Separate accounts/emails for owner and developer; no shared credentials.
  - The admin Worker's `workers.dev` and preview URLs are disabled. Preview deployments are Access-protected or isolated without production data; style-lab routes are never publicly deployed without Access.
- **Defence in depth:** every `/api/*` request in the admin Worker verifies the Access JWT, not merely the presence of the header:
  - Fetch/cache Access signing keys (JWKS) from the team domain.
  - Verify signature, `iss`, `aud`, `exp`/`nbf`; reject unknown `alg`.
  - Check the email claim against the server-side allowlist.
  - Reject requests without a valid JWT with `401/403` and no detail leak.
- **No app-managed sessions, passwords, or password-reset flows.** No auth cookies on the public domain.
- **Access revocation:** removing an email from the allowlist blocks new logins; revoke active sessions when someone leaves or a device is lost.
- **Admin UI does not render admin links/content to the public**, and `admin` is `noindex`.
- **Local development bypass** exists only in development builds and must never be reachable on a deployed environment.

### 11.4 Application and API security

- **Input validation:** shared Zod schemas for every API input and for the published snapshot; reject unknown fields; trim and length-limit all strings; validate UUID/slug formats.
- **Output handling:** plain text only; React escapes; no HTML/Markdown rendering of admin input in v1; `Content-Type: application/json` for APIs; generic error messages to clients; detailed errors only in server logs.
- **Database:** D1 prepared statements with bound parameters only; no string-concatenated SQL for values or identifiers; repository functions are small and typed; plain SQL migrations are reviewed before applying; least-privilege database access (one database, app-level table permissions not available on D1 — keep API functions narrowly scoped).
- **Authorisation:** all admin endpoints assume authenticated admin; public endpoints only expose published catalog data and the commission submit route. There is no public endpoint that lists commissions or reads private R2 objects.
- **CSRF:** admin API is same-origin and protected by Access cookie; enforce `Origin`/`Sec-Fetch-Site` checks on state-changing requests as defence in depth. Public commission endpoint is unauthenticated and uses Turnstile; do not rely on cookies for it.
- **CORS:** no wildcard CORS. Admin API accepts same-origin only. Public API does not need cross-origin access; deny browser CORS to other origins.
- **External links:** allowlist Wallapop and Instagram hosts (`es.wallapop.com`, `instagram.com`/`instagr.am`, plus `ig.me` only for the configured DM CTA); use `rel="noopener noreferrer"` and `target="_blank"`; display destination clearly where appropriate.
- **JSON-LD:** generate from typed data and escape `<` sequences before embedding in script tags.
- **HTTP methods:** only allow required methods per route; return `405` otherwise.
- **Error handling:** fail closed for auth; fail safe for public commission submission (store first, email retry separately); never expose stack traces, SQL errors or env values.

### 11.5 Upload security

- Public commission uploads: at most one image; allowed types JPEG, PNG, WebP; maximum 5 MB after client compression; verify magic bytes, not only `Content-Type`; decode header/dimensions defensively; reject SVG, HTML, PDF, archives and executable content.
- Admin product and content images: JPEG/PNG/WebP raster only; HEIC/HEIF, SVG and other types rejected with a clear client message; client re-encodes before upload; source limits ≤15 MB and ≤8000 × 8000 px; server enforces max 8 product images, max 3 variants per image, max 5 MB per variant, magic-byte validation and no arbitrary file types. Content images use the same limits, one per content slot.
- Store commission reference images only in the private R2 bucket; serve them to admins through an authenticated API route with `Content-Disposition: attachment` or a controlled inline response and `X-Content-Type-Options: nosniff`.
- Use unguessable object keys; never expose directory listing on the public bucket.
- R2 public bucket contains only optimized, public product/content images and public snapshots. `build.json` is a static asset in the deployed public build, not an R2 object. No private keys, backups, contact data or unprocessed originals with EXIF data.
- Deleting drafts or commission requests removes their unreferenced image variants (synchronously or via the scheduled maintenance job, with a grace period for in-flight uploads); orphan cleanup never removes currently referenced objects.

### 11.6 Browser and platform hardening

Public responses include:

- `Content-Security-Policy`: default `'self'`; scripts only from self and `https://challenges.cloudflare.com` (Turnstile, loaded only on pages that render the commission form); styles from self; images from self and `media.atelierotaku.es`; connections only to self and `https://challenges.cloudflare.com`; frames only for Turnstile; object-src `'none'`; base-uri `'self'`; form-action `'self'`; frame-ancestors `'none'`; no `unsafe-eval` and no inline scripts. Exact Turnstile origins are verified at implementation.
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (after HTTPS is confirmed; add preload only when all subdomains are ready).
- `X-Content-Type-Options: nosniff`.
- `Referrer-Policy: strict-origin-when-cross-origin`.
- `Permissions-Policy` disabling camera, microphone, geolocation, payment, USB, etc. (camera input via file picker does not require granting camera permission to the site).
- `X-Frame-Options: DENY` as legacy support for `frame-ancestors`.
- No third-party scripts except the Turnstile challenge on the commission page; no analytics beacon, social embeds, pixels or external fonts.
- Admin responses are `noindex`, `no-store` for API data, protected by Access, and served with their own strict CSP (`default-src 'self'`; scripts/styles/connections from self only; no inline scripts or `unsafe-eval`; build output must comply).
- Cookies: public site sets none; Access cookie is scoped to the admin hostname only. No cookie banner is needed while this remains true.

### 11.7 Abuse, rate limiting and availability

- Turnstile site key + server-side verification for commission submissions; fail closed if verification fails/is unavailable, with a fallback instruction to use Instagram DM. Development test mode uses Cloudflare's official test secret only when `ENVIRONMENT=development`; production refuses test secrets and missing tokens.
- Honeypot field and timing check (form submitted too quickly rejected) run before any database write; honeypot triggers a generic success without storage.
- Rate limiting: Cloudflare edge rate-limiting rule on `/api/commissions` remains preferred where available on the Free plan; the implemented application fallback uses a salted HMAC-SHA-256 of the client IP (`RATE_LIMIT_SALT`) stored in `commission_rate_limits` (10-minute windows, max 5 submissions, rows pruned after 24 hours; ephemeral table excluded from backups). Raw IPs are never stored or logged. Production fails closed with a generic error if the salt is missing. Turnstile, honeypot and timing remain primary controls and are conservative for <1,000 visits/month.
- Request body limits (`multipart` max ~5.5 MB total; per-file validation after bounded read) apply before `formData()`; text/unknown/duplicate fields are rejected.
- Cloudflare cache in front of R2 images; immutable long cache headers.
- Public static assets do not invoke the Worker, so traffic spikes or an API flood do not take down the catalog. Admin/publish availability can be temporarily affected by free-tier limits; acceptable for this project and safer than unexpected charges.
- Usage alerts (Cloudflare notifications) at 70%/90% of Workers, D1, R2 free allowances; monthly review by developer.
- No paid overage/auto-upgrade enabled; any plan change requires owner approval.

### 11.8 Secrets and token management

| Secret / credential                                    | Where stored                                    | Scope / notes                                                                     |
| ------------------------------------------------------ | ----------------------------------------------- | --------------------------------------------------------------------------------- |
| Cloudflare API token(s) for CI/local seed              | GitHub Actions secrets / local password manager | Least privilege; separate token per purpose; rotate every 90 days or on suspicion |
| R2 S3 access key/secret (seed script)                  | Local env only, not deployed                    | Restricted to the specific bucket; delete/rotate after seed if not needed         |
| Workers Builds deploy hook URL                         | Admin Worker secret                             | Treat as bearer token; rotate if exposed                                          |
| Resend API key                                         | Public Worker secret                            | Sending-only key if supported; rotate on suspicion                                |
| Turnstile secret key                                   | Public Worker secret                            | Server-side only                                                                  |
| Access JWT verification config (team domain, audience) | Worker vars                                     | Not secret, but tamper-protected via config review                                |
| Admin allowlist                                        | Worker vars + Access policy                     | Kept in sync; reviewed when people change                                         |
| `.dev.vars` / `.env`                                   | Local only, gitignored                          | Never committed; `.env.example` lists names only                                  |

Rules:

- No secrets in source, client bundles, logs, screenshots, issue trackers or chat messages.
- Use separate Cloudflare API tokens for CI, local seeding and manual administration; restrict to required accounts/zones/resources.
- R2 credentials are scoped to specific buckets.
- GitHub Actions use minimal `permissions` (typically `contents: read`), pinned third-party actions by commit SHA, and environment protection for production secrets where feasible.
- Secret scanning and push protection enabled on the GitHub repository.
- Rotate deploy hook, Resend key, Turnstile key and Cloudflare tokens immediately after suspected exposure; redeploy and invalidate old Access sessions.

### 11.9 Dependency and supply-chain security

The goal is risk reduction, not a claim that any package is provably safe. Controls are layered so a compromised or unnecessary package is less likely to be installed, less likely to execute on install, and easier to detect.

**Allowlist and registry**

- The direct dependency allowlist and reasons live in §10.10. Unused dependencies are removed before triaging audit output.
- Install only from `https://registry.npmjs.org/`. No git, URL, tarball, local-file dependencies or exotic transitive sources; `blockExoticSubdeps: true` enforces the transitive case.
- No globally installed project CLIs; Wrangler and all build tools are pinned project dev dependencies.
- Adding a package follows the gate in §10.10; any package that does not pass is not added.

**Version and lockfile discipline**

- `.npmrc` sets `save-exact=true` and the public npm registry; `package.json` uses exact versions.
- `pnpm-lock.yaml` is committed; CI and production builds use `pnpm install --frozen-lockfile`.
- Node 24 LTS (`.nvmrc`/`engines`) and pnpm 11 (`packageManager`) are pinned.
- Dependency updates come through GitHub Dependabot/security alerts, grouped weekly where possible, and are reviewed as lockfile diffs. No automatic merge of new packages, major upgrades or install-script changes.

**pnpm 11 supply-chain settings (`pnpm-workspace.yaml`)**

- `minimumReleaseAge: 4320` with `minimumReleaseAgeStrict: true`: direct and transitive versions must be at least 3 days old, blocking fast-moving zero-day malicious releases. Exceptions are version-specific, dated and removed after the safety window.
- `trustPolicy: no-downgrade`: rejects releases with weaker trust evidence than earlier versions. Any `trustPolicyExclude` entry needs a reason and a removal condition.
- `blockExoticSubdeps: true`: prevents trusted packages from pulling transitive dependencies from untrusted sources.
- `strictDepBuilds: true` plus an explicit `allowBuilds` map: lifecycle scripts are denied by default. Only packages proven to fail without their install script are allowed (currently `esbuild` and `workerd`; seed-only `sharp` has no install script and stays out of `allowBuilds`). Never use `dangerouslyAllowAllBuilds`, `onlyBuiltDependencies: "*"` or equivalent wildcards.
- Install-script approvals are re-checked on dependency upgrades and on each OS used for builds; a newly added script is a review trigger.

**Verification in CI**

- `pnpm install --frozen-lockfile` followed by `pnpm audit --audit-level high` (or current equivalent); high/critical findings block release until fixed or documented.
- `pnpm audit signatures` (pnpm 11.1+) verifies registry signatures for installed packages. Missing provenance on a package is reviewed as part of the allowlist check; a failed/invalid signature blocks the install.
- Lockfile drift check: CI fails if `pnpm-lock.yaml` would change.
- Dependency review on pull requests where available; `pnpm why <package>` before upgrades to understand who pulls it in.
- Published packages with provenance/trusted publishing are preferred. Documented exception at planning time: `typescript` (official Microsoft package) lacked npm provenance/trusted-publisher metadata; it remains pinned and is re-reviewed on upgrade.

**GitHub and build pipeline**

- GitHub Actions are pinned to full commit SHAs of official actions; workflow permissions default to read-only (`contents: read`), with additional scopes granted per job only when required.
- No long-lived cloud credentials in the repository; production secrets live in protected GitHub/Cloudflare environments and are not exposed to pull requests from forks.
- Secret scanning and push protection enabled; branch protection on `main`; no force pushes.
- Build artifacts, source maps and bundles are checked for secrets. Public source maps are disabled. No remote runtime scripts except the Turnstile challenge.
- Generated files (`.wrangler/state`, `.dev.vars`, local outbox, exports) are gitignored; none are deployed.
- Any incident involving a package (malicious release, compromised maintainer, leaked token) follows §11.10: pin back/remove, rotate credentials, rebuild, audit logs and document.

### 11.10 Logging, monitoring and incident response

- Cloudflare zone/Workers metrics and logs for traffic and errors; Resend dashboard for email delivery; Workers Logs within free retention. No visitor analytics beacon is installed.
- Admin `audit_log` records logins implicitly via Access and every mutating admin action (create/update/publish/delete/status/commission status/commission delete) with actor email and timestamp.
- Do not log commission message bodies, contact details, JWTs, or secrets.
- Alerts: Cloudflare usage notifications, Resend failures, build failure notifications (GitHub/Cloudflare), uptime check (free external monitor optional) for `https://atelierotaku.es` and admin login.
- **Incident response runbook (summary):**
  1. Confirm and classify the incident (site defacement, data leak, lost device/account, spam flood, build failure).
  2. Contain: revoke Access sessions/remove email from allowlist, rotate exposed secrets, disable deploy hook, or temporarily disable the commission endpoint via Worker config.
  3. Recover: rollback/restore published snapshot and redeploy previous build; restore D1 via Time Travel or backup export; clean spam commissions.
  4. Notify: owner; assess whether personal-data breach notification to AEPD/affected people is required under GDPR (72-hour rule) with legal advice.
  5. Review: record cause, actions taken, and preventive changes; rotate remaining credentials if scope is uncertain.

### 11.11 Security acceptance checklist (pre-launch)

- [ ] Visiting `/productos` or any admin URL while logged out redirects to Access and exposes no admin data.
- [ ] Admin Worker `workers.dev` and preview URLs are disabled or Access-protected; no preview uses production PII; style-lab routes are not publicly reachable.
- [ ] Admin API called directly without an Access JWT returns 401/403.
- [ ] Admin API called with another valid Access user not on the allowlist is rejected.
- [ ] Public site has no admin links and no secrets in client bundles/source maps.
- [ ] Public site has no analytics beacon and no third-party scripts except Turnstile on the commission page.
- [ ] Commission endpoint rejects missing/invalid Turnstile tokens, oversized payloads, invalid emails/contacts and non-image uploads.
- [ ] Stored XSS payloads in product title/description and commission fields render as text.
- [ ] External URLs with `javascript:`, `data:` or non-allowlisted hosts are rejected; the Instagram DM CTA only allows `ig.me`/`instagram.com`.
- [ ] CSP and security headers present on public and admin responses; no console violations; Turnstile loads only where needed.
- [ ] R2 private objects are not accessible via `media.atelierotaku.es`; public bucket contains no private data.
- [ ] Deleting a commission request also removes its private reference image; deleting a draft cleans up unreferenced variants.
- [ ] Repository contains no secrets; secret scanning and push protection enabled.
- [ ] Direct dependency list matches the §10.10 allowlist; no unused packages; all packages are from the npm registry.
- [ ] `pnpm-lock.yaml` committed; `pnpm install --frozen-lockfile` succeeds from a clean checkout.
- [ ] `pnpm audit` and `pnpm audit signatures` pass (or exceptions are documented with owner and review date).
- [ ] `minimumReleaseAge`, `trustPolicy: no-downgrade`, `blockExoticSubdeps` and `strictDepBuilds` are active; `allowBuilds` contains only reviewed packages and no wildcards.
- [ ] GitHub Actions are pinned to commit SHAs with least-privilege permissions.
- [ ] Clean-checkout localhost workflow works without Docker/global CLIs; `.wrangler/state` and `.dev.vars` are not tracked.
- [ ] Dev-auth bypass works on localhost only and fails closed when `ENVIRONMENT !== 'development'` or on a non-local hostname.
- [ ] D1 Time Travel restore tested; current published snapshot can be rebuilt; publish confirmation correctly reports stale `build.json` as pending/unconfirmed.
- [ ] Content image upload accepts only JPEG/PNG/WebP within limits and rejects HEIC/SVG with a clear error.
- [ ] Lost-device procedure: Access session revoked, allowlist updated, deploy hook rotated.
- [ ] Load test/spam simulation does not take the static public site offline.

---

## 12. Safety, privacy and legal

### 12.1 Personal data and privacy

- Public site collects only what the commission form requires; no accounts, no public comments, no tracking cookies.
- Local development uses committed fixtures, not real commission requests or production data; local outbox/test uploads are disposable and gitignored.
- Privacy notice is linked at the point of collection and in the footer; consent is explicit and unticked by default.
- Do not collect phone numbers or postal addresses in the commission form. Contact is email or Instagram handle only.
- Reference images are optional and stored privately; the sender is asked not to upload sensitive personal images.
- Data minimization in logs: no message content, contact details or raw IP addresses persisted. If abuse controls require short-lived IP handling, use salted/HMAC hashes, document it in the privacy notice and keep retention minimal.
- Retention: commission requests and private reference images are reviewed periodically; default retention 12 months after last contact unless there is an ongoing commission relationship. The admin delete action removes the request and its private reference image; provide deletion on request.
- Processors: Cloudflare (hosting, database, storage, Access, Turnstile) and Resend (email). Privacy notice must describe them and applicable international transfer safeguards. No visitor analytics processor is used in v1.
- Data subject rights process: owner/developer handles requests via a documented email alias; verify requester identity proportionately.

### 12.2 Personal safety and privacy of the owner

- Do not publish a home address, personal phone number or exact location. Use “Madrid” and generic shipping/handmade wording; Wallapop handles delivery logistics.
- The commission notification recipient is a private email address stored server-side, not displayed publicly. Use a public alias such as `hola@atelierotaku.es` if an email is shown.
- The admin allowlist contains only the owner and developer. Social accounts and the Cloudflare/GitHub accounts use MFA and recovery codes stored offline.
- Photos and stories should be reviewed before publishing for accidental personal information (documents, house numbers, faces of people who did not consent, shipping labels).
- If an item is made from or inspired by a licensed franchise, do not imply official affiliation.

### 12.3 Fan-made and intellectual property safety

- The site should include a clear disclaimer in the footer or legal/about pages: products are handmade fan creations and are not official or endorsed by the franchises, studios or brands they may reference.
- Avoid using official logos, key art or trademarked artwork as site branding or in marketing banners unless permitted. Product photos of handmade items are the focus.
- Use “inspirado en” wording carefully and do not claim official merchandise.
- Provide a contact channel for rights-holders and act on valid takedown requests promptly.

### 12.4 Legal compliance and v1 boundaries

- Applicable framework likely includes GDPR/LOPDGDD, LSSI-CE and consumer rules when selling. Final legal texts should be reviewed by the owner and, if needed, a professional.
- Legal notice and privacy policy are required in the footer.
- No online checkout, no payment data, no order contracts in v1. Prices are shown for information and link to Wallapop, where the sale is formalised.
- Sales remain subject to Wallapop's terms; the site must not imply that payments are processed on-site.
- **Gate for future shop:** before enabling Stripe or any direct sale, the owner must be registered as autónoma/company (or otherwise legally permitted to sell), fiscal and legal texts updated, shipping/returns/withdrawal policy defined, and invoice/record-keeping requirements addressed.
- Legal pages are not legal advice; placeholders must be completed before launch.

### 12.5 Ethical UX and content safety

- No fake urgency, fake stock counters, hidden costs, pre-ticked consent or confirmshaming.
- Availability labels reflect the admin's actual data; the site explains that Wallapop is the point of sale and availability may change there.
- External links are clearly external; the Wallapop CTA is distinguishable from internal navigation.
- Copy is inclusive and safe for a general audience; product content remains non-explicit.
- Accessibility is treated as safety: keyboard users, screen-reader users and motion-sensitive visitors can complete every task.

---

## 13. Reliability and operations

### 13.1 Backups and restore

| What                           | Method                                                                                                                                                                    | Frequency / retention                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| D1 catalog/content/commissions | JSON export of operational tables to private R2 by the daily Cron Trigger in the admin Worker (`backups/d1/<UTC timestamp>.json`; excludes ephemeral rate-limit counters) | Daily; retain 30 days; expired exports removed by the same job                                          |
| D1 point-in-time               | D1 Time Travel                                                                                                                                                            | 7 days (free tier)                                                                                      |
| Published site snapshot        | Immutable `snapshots/<revision>.json` + `current.json` in public R2; `build.json` is generated into the deployed public build                                             | Keep last 20 snapshots plus the current pointer snapshot; older snapshots pruned by the maintenance job |
| Public images                  | R2 public bucket                                                                                                                                                          | Durable; automatic orphan sweeping deferred post-launch (§20.2)                                         |
| Code/config                    | GitHub repository                                                                                                                                                         | Every change; releases tagged                                                                           |
| Secrets                        | Password manager (owner)                                                                                                                                                  | Offline recovery codes and secret copies                                                                |
| Local safety copy              | Optional encrypted export downloaded by developer                                                                                                                         | Monthly or after major catalog changes                                                                  |

**Scheduled maintenance job:** a Cron Trigger on the admin Worker (`0 3 * * *`) runs a trimmed v1 job: D1 JSON export of operational tables to private R2 with 30-day retention, and snapshot retention (latest 20 plus current pointer snapshot). The job is bounded per run and logs only counts/key metadata (no PII). An authenticated `POST /api/maintenance/run` allows manual reruns; `maintenance.run` is recorded in `audit_log`.

**Deferred post-launch maintenance:** automatic orphan-image sweeping in R2 (objects no longer referenced by DB rows/retained snapshots after a 24-hour grace period) and the automated >12-month commission retention report are not implemented in v1; they are deferred to post-launch (§20.2). Until then, admin deletion (which removes associated private/public objects best-effort) and documented periodic manual review of requests older than 12 months cover retention/erasure; R2 storage usage is expected to remain far below the free allowance.

Restore procedure:

- D1: use Time Travel/bookmark or restore from JSON export into a fresh/cleared database; verify row counts and published snapshot.
- Site: redeploy previous Git commit or republish previous snapshot; Workers Builds keeps deployment history.
- R2: images are immutable; restore missing objects from seed/originals or backups as available.
- Restore drills are performed before launch and after any schema migration, against an isolated local/preview database; production data is never copied into local development.

### 13.2 Availability and failure modes

- Public static site: continues serving cached/static files even if D1 or admin is unavailable.
- Commission API failure: form shows a friendly error and the Instagram fallback; never loses entered data client-side until success.
- Resend outage: request stored; notification email may be retried manually from admin; inbox remains source of truth.
- Build failure: previous deployment remains live; admin shows pending/unconfirmed via the `build.json` revision comparison with a retry option; logs kept by Workers Builds.
- Free-tier exhaustion: public site stays up; admin/commission API may pause until reset; alerts and documented upgrade path (Workers Paid at ~$5/month) require owner approval.
- Worker misconfiguration: keep previous Worker version; rollback via Cloudflare versions/deployments.

### 13.3 Operational runbook (summary)

- **Publish is not visible after 5 minutes:** compare the latest publish event revision with `build.json` (admin shows “No confirmada”/drift); check deploy hook response, Workers Builds logs, `current.json` cache-busting, and build validation errors; retry via admin.
- **Admin login fails:** confirm Access policy includes the email, OTP email delivery, Clock/time zone, and whether Zero Trust session/card setup is active.
- **Commission email not arriving:** check Resend dashboard/domain verification and spam; read request in admin inbox; use manual retry in the request detail.
- **Maintenance job failure:** review the admin Worker cron logs; rerun bounded cleanup/backup manually or on the next scheduled run; verify D1 exports and orphan cleanup counts.
- **Domain renewal/expiry:** Cloudflare Registrar auto-renew and registrar lock enabled; payment method current; renewal reminders set.
- **Account access change:** add/remove from Access policy, D1 admin allowlist, GitHub org/repo, Cloudflare account members as appropriate; rotate deploy hook if needed.
- **Monthly cost check:** review Cloudflare billing/usage; expected €0; any paid feature must be approved before enabling.

### 13.4 Account ownership and continuity

- Domain registered in the owner's name (or transferred to her), with the developer holding delegated technical access.
- Cloudflare account owned by the owner or a joint arrangement with two administrators; MFA enabled; recovery codes stored offline in two places.
- GitHub repository under the owner's account/organization or a shared organization; developer has admin access; branch protection on `main`.
- Resend account uses a shared/owner-controlled login with MFA; sending domain verification documented.
- A one-page access handover document (outside the repo, in a password manager) lists account owners, allowlisted emails and recovery process, without storing plaintext secrets in the repository.

---

## 14. Cost and free-tier guardrails

Prices and limits checked December 2026; verify before launch.

| Item                                | Free allowance used                                                                           | Overage behaviour                                                             | Monthly cost              |
| ----------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------- |
| Domain `atelierotaku.es`            | —                                                                                             | Renews annually (~€10–15/year)                                                | €0 (annual cost separate) |
| Cloudflare Workers Free             | 100,000 requests/day; 10 ms CPU/invocation; static asset requests do not invoke the Worker    | Requests fail/are limited when exhausted                                      | €0                        |
| Workers Static Assets               | Static file requests free/unlimited                                                           | —                                                                             | €0                        |
| Workers Builds Free                 | 3,000 build minutes/month; deploy hooks supported                                             | Builds queue/fail until next allowance                                        | €0                        |
| Cloudflare D1 Free                  | 5M rows read/day, 100k rows written/day, 5 GB storage, 500 MB per database, 7-day Time Travel | Queries fail until daily reset or storage is reduced                          | €0                        |
| Cloudflare R2 Free                  | 10 GB-month storage, 1M Class A + 10M Class B operations/month, free egress                   | Standard usage billing if paid enabled; no charge while within free allowance | €0                        |
| Cloudflare Access / Zero Trust Free | Up to 50 users; email OTP; session controls                                                   | Card required at activation, $0 within free plan                              | €0                        |
| Resend Free                         | 3,000 emails/month, 100/day, 3 domains                                                        | Sending stops (429) at quota                                                  | €0                        |
| Cloudflare Turnstile                | Free                                                                                          | —                                                                             | €0                        |
| Cloudflare Email Routing            | Free forwarding                                                                               | —                                                                             | €0                        |
| GitHub Actions (if used for CI)     | Free allowance for repo visibility                                                            | CI may pause if exhausted                                                     | €0                        |

**Expected total recurring: €0/month.** The domain is the only expected spend. Cloudflare Zero Trust Free may require a card on file; no paid plan or overage billing is enabled without explicit approval. Visitor analytics is disabled in v1, so there is no Web Analytics cost row or beacon.

Guardrails:

- Publish only on explicit action; debounce in UI; the `build.json` manifest check detects missed/deduplicated builds and the admin retries if the live revision differs.
- Images optimized client-side; 43 products × multiple photos stay far below 10 GB.
- No per-page-view D1 writes; no visitor analytics beacon; admin reports read D1 only when an admin opens the app.
- Monthly review of Workers/D1/R2/build usage; usage alerts enabled.
- If traffic or catalog outgrows free limits, options are evaluated before changing plan: image cleanup, stronger caching, static pagination, or Workers Paid (~$5/month) only with owner approval.

---

## 15. Testing and quality

### 15.1 Automated checks

- **Typecheck:** strict TypeScript across apps and shared package (`tsc --noEmit` + `astro check`).
- **Lint/format:** Biome check in CI.
- **Unit tests (Node 24 built-in test runner, `node --test`; no test framework dependency):**
  - Zod schemas for products, commissions, settings, snapshot.
  - Price formatting (`es-ES` EUR) and slug generation/uniqueness.
  - Product state/publish inclusion rules, including archive-only deletion and sold/reserved inclusion.
  - URL allowlist validation (including the Instagram DM CTA host).
  - Snapshot builder produces only published, valid products; deterministic revision/hash; pending-change detection; content image references.
  - Static filter route generation for every category/status combination and canonical/noindex flags.
  - Contact parsing/normalisation (`email` vs `instagram`), image variant width/format rules and upload limits.
  - Rate-limit/honeypot/timing helpers.
  - Dev-auth guard: dev identity is accepted only when `ENVIRONMENT=development` and host is localhost; production settings fail closed.
  - D35 tests implemented: exact Wallapop item URL allowlist/SSRF rejection, manual redirect/host checks, bounded fetch/response limits, timeout handling, synthetic SSR JSON parsing/sanitisation (including item-page cash price shape), malformed/blocked/CAPTCHA fallback, fill-empty vs confirmed-overwrite form planning and category hint mapping, and image proxy CDN allowlist/magic-byte/size limits. Manual real-listing smoke is part of the pending owner/developer QA.
- **Integration/smoke tests:** API handlers exercised against local Wrangler D1/R2 bindings via Node test scripts or documented local smoke script (auth bypass only in test/dev mode). Cover product/content uploads, commission create/delete, snapshot publish, `build.json` comparison and draft deletion/archive rules. No extra test runner or browser automation package is installed.
- **Browser/E2E coverage:** critical mobile flows are covered by manual real-device QA (§15.2): home → catalog → product → Wallapop link; static filters with JavaScript disabled; sold greyed state; reserved/sold CTA rules; commission form validation/success with Turnstile test keys; admin unauthenticated rejection; create/save/publish with test auth and a test hook; content image upload. Playwright or similar is not part of the default install and is added only if a concrete regression need appears, after the §10.10 package review.
- **Build checks:** snapshot schema validation; fail build on invalid published product; filter routes generated; `build.json` matches the snapshot revision; link checker for internal links and required images.
- **Supply-chain checks:** `pnpm install --frozen-lockfile`, lockfile drift check, `pnpm audit`, `pnpm audit signatures`, allowlist review, install-script allowlist check.
- **Security checks:** secret scanning, header check script (public and admin CSP), ensure no analytics/third-party script except Turnstile, confirm admin `workers.dev`/preview URLs are disabled, `noindex`/Access check for lab/admin routes before launch, static check for `dangerouslySetInnerHTML` usage.

### 15.2 Manual QA before launch

- Clean-checkout test on a fresh machine/folder: `pnpm install`, `pnpm db:migrate:local`, `pnpm db:seed:local`, `pnpm dev`; verify `http://localhost:4321` and `http://localhost:8787`, local outbox, local media, fixture images and dev-auth guardrails (no Docker or global tools). Publish locally and confirm the public dev site reflects the new snapshot.
- Real iPhone and Android testing (Android Chrome is the owner upload target): visitor gallery and filters, photo upload from camera/gallery including HEIC rejection message, content image upload, form keyboard behavior, safe areas, slow network.
- Accessibility audit with keyboard only, VoiceOver/TalkBack spot check, axe DevTools, colour contrast.
- Lighthouse mobile runs on home, collection, product, commission and about pages.
- Verify all 43 seeded products, links, prices, categories and images; check no broken Wallapop URLs.
- Verify default Colección shows sold greyed, status/category filter routes work with JavaScript disabled, and reserved/sold pages hide Wallapop CTAs.
- Verify publish behavior end-to-end: “Cambios sin publicar”, “En vivo” from `build.json`, failed build leaves the old site live and shows unconfirmed, and retry works.
- Verify commission emails, spam controls, admin inbox, request deletion and private-image deletion.
- Verify content image upload/replacement and archive-only deletion for published/sold pieces.
- Execute security acceptance checklist (§11.11), package/supply-chain checks (§11.9, §15.1) and backup restore drill.
- Confirm Cloudflare billing shows €0, all usage alerts are active and no analytics beacon is requested.

---

## 16. Roadmap and milestones

### Phase 0 — Foundations (local foundation done; production resources pending — see §20)

- Approve this document.
- Create GitHub repository, pnpm workspace with pnpm 11 supply-chain settings (`.npmrc`, `pnpm-workspace.yaml`), CI skeleton; enable Dependabot, secret scanning and push protection.
- Define the direct dependency allowlist (initial versions verified on the npm registry and pinned exact); generate and commit `pnpm-lock.yaml`.
- Create Cloudflare account/resources: zone for `atelierotaku.es`, D1 database, public/private R2 buckets, Access application/OTP, Turnstile widget, Cron Trigger for maintenance (no Web Analytics resource).
- Create Resend account and verify sending subdomain; configure SPF/DKIM/DMARC; set up email routing/alias if desired.
- Purchase `atelierotaku.es` and configure DNS/custom domains; disable `workers.dev` and preview URLs for the admin Worker; protect preview/style-lab routes with Access.
- Collect logo/favicon, copy inputs, emails, content images and featured original photos.
- Implement the localhost workflow: Node 24 LTS + pnpm 11 only, local D1/R2 migrations, fixture seed including local R2 media, dev identity, Turnstile test keys, local outbox, dev snapshot endpoint and no-op deploy hook.
- **Exit:** domain resolves; admin hostname requires Access; D1/R2 reachable from local dev; a clean checkout runs locally on localhost without Docker/global CLIs; pnpm audit/signature checks and install-script allowlist are in place.

### Phase 1 — Style lab (four concepts built locally; Access-protected preview and selection pending — see §20)

- Build four distinct homepage concepts with real content and images.
- Deploy to an Access-protected preview lab route; review on phone/desktop.
- Owner selects one; record choice in this document.
- **Exit:** signed-off visual direction.

### Phase 2 — Core product (local implementation complete; production setup/QA pending — see §20)

- Public site: all routes, static category/status filter routes, responsive layout, gallery, SEO/social metadata, legal pages, 404, plain CSS design tokens for the four concepts.
- Admin: Access-protected shell, product CRUD, photo pipeline, content editing including content images, commission inbox with delete, publication status from `build.json`; native forms and a small History API router.
- API: validation, Access JWT verification, D1 prepared SQL repositories, deterministic revisioned snapshot builder, deploy hook, build manifest verification, Turnstile, Resend via `fetch`, audit log; trimmed scheduled maintenance/backup Cron Worker.
- Security headers including admin CSP, rate limiting approach, Node built-in unit tests, local smoke checks and CI; no unapproved dependencies.
- Implemented pre-production: Wallapop link assist (D35, metadata + optional photos) and local real-catalog seed; production Cloudflare setup, real-data QA and owner review still pending.
- **Exit:** preview build passes `pnpm verify` (typecheck, Biome, Node tests, build, supply-chain checks) and manual admin flow creates, publishes and confirms a published test product. Locally verified; production Cloudflare setup, manual QA and real-device QA remain before launch.

### Phase 3 — Content, QA and launch (not started)

- Prepare seed manifest; import all 43 items; replace featured images with originals; remove `sharp`/seed-only tooling afterwards if no longer needed.
- Review Spanish copy and legal pages with owner.
- Run QA, accessibility, performance, security and package/supply-chain checklists; restore drill; clean-checkout localhost test.
- Production launch at `atelierotaku.es`; verify custom domains, email, publish manifest confirmation, usage alerts, and that the dependency lockfile and audit results are clean.
- Update Instagram/TikTok/X bio links to the new site; optionally archive Linktree later.
- **Exit:** live site verified, owner trained on phone admin (Android Chrome), handover notes stored.

### Phase 4 — Future shop (not in v1)

- Owner registration/legal setup.
- Stripe Checkout + Spain shipping; Bizum evaluated later.
- Orders schema, webhooks, stock update on payment, order admin, legal/returns updates.
- **Entry criteria:** business and legal prerequisites complete; separate design update and security review.

---

## 17. Prerequisites and open items

Needed before or during implementation:

1. **Domain:** owner to purchase `atelierotaku.es` (verify price/availability; `.es` availability checked via RDAP, not reserved). Configure auto-renew and registrar lock.
2. **Brand assets:** logo SVG or high-resolution transparent PNG (a 150 px JPG logo is already in place in both apps, with generated favicons); favicon/social-share source assets; confirm exact spelling/casing of “Atelier Otaku”; optional brand font preferences.
3. **Photography:** original photos (at least 1600 px on the long edge preferred) for 5–8 featured pieces; optional Sobre mí portrait/workshop image; confirm which pieces are featured. A 640×853 px hero photo is in place; a higher-resolution original is still preferred.
4. **Content/copy:** Spanish bio, process text, materials/care wording, commission explanation, FAQ-like details to include in Encargos, optional announcement line; approval of seed titles/descriptions/prices from Wallapop.
5. **Emails:**
   - Access allowlist emails for owner and developer.
   - Private email for commission notifications.
   - Optional public alias `hola@atelierotaku.es` forwarding target.
6. **Legal:** legal owner name/contact and final legal text review; decide whether to show `hola@` publicly.
7. **Accounts:** Cloudflare account ownership and payment method for Zero Trust free activation; Resend account; GitHub repository ownership.
8. **Wallapop mapping:** confirm category mapping (Pendientes, Llaveros, Otros) and any items that should not be published (e.g., seasonal, sold or duplicate listings).
9. **Visual selection:** choose one of the four homepage concepts after Phase 1 preview.
10. **Developer tooling:** Node.js 24 LTS and pnpm 11 on the development machine. No Docker, database server or global Wrangler install is needed; Wrangler runs as a project dev dependency. Confirm the owner’s Android browser/device (Chrome assumed) for photo-upload QA.

---

## 18. Risks and mitigations

| Risk                                                  | Likelihood | Impact | Mitigation                                                                                                                                                                  |
| ----------------------------------------------------- | ---------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Free-tier limit hit by traffic or attack              | Low        | Medium | Static public pages; Turnstile/rate limits; caches; usage alerts; no paid overage; upgrade only with approval                                                               |
| Admin account/session compromise                      | Low        | High   | Access OTP + allowlist, short sessions, `workers.dev`/preview URLs disabled, Access-protected previews, MFA on Cloudflare/GitHub/email, audit log, quick revocation         |
| Malicious upload or XSS via admin/commission form     | Low        | High   | Format rejection (JPEG/PNG/WebP only), size/count limits, re-encode uploads, magic-byte checks, private bucket, plain-text rendering, CSP, Zod validation                   |
| Compromised or malicious npm package                  | Low        | High   | Minimal allowlist, registry-only packages, 3-day release age, trust policy, no unapproved install scripts, provenance/signature checks, lockfile, Dependabot review, audits |
| Local dev auth bypass leaks to a deployed environment | Low        | High   | Dev identity requires `ENVIRONMENT=development` and localhost; bypass excluded from production builds; tested fail-closed guard                                             |
| Commission spam flood                                 | Medium     | Medium | Turnstile + honeypot + timing + rate limits + generic responses; static site unaffected                                                                                     |
| Publish build fails or stale site                     | Medium     | Medium | Previous deployment stays live; revisioned snapshot + `build.json` manifest detects drift; admin retry; build logs; manual redeploy runbook                                 |
| Unsupported photo format on owner’s phone (HEIC)      | Low        | Low    | Reject with a clear message; document JPEG/PNG/WebP guidance; test on the owner’s Android Chrome device                                                                     |
| Free-plan edge rate limiting unavailable              | Low        | Low    | Turnstile/rate limits are primary; privacy-preserving short-lived counter fallback if needed; document in privacy notice                                                    |
| Data loss                                             | Low        | High   | D1 Time Travel + daily scheduled exports to private R2 + published snapshot history + restore drills                                                                        |
| Wallapop listing sold/changed before site update      | Medium     | Low    | Clear “Comprar en Wallapop” behaviour; owner marks sold in admin; no promise of real-time availability                                                                      |
| Wallapop images lower quality                         | High       | Low    | Originals for featured pieces; deduplicated 480/640 px variants for 640 px sources; card-focused layouts; upgrade photos over time                                          |
| Domain/account ownership dispute or loss              | Low        | High   | Owner-named registration, auto-renew, registrar lock, MFA, recovery codes in two places, access handover doc                                                                |
| Legal issue with fan-made items                       | Medium     | Medium | Fan-made disclaimer, no official logos/claims, takedown contact, legal review                                                                                               |
| GDPR complaint over commission data                   | Low        | Medium | Minimal fields, consent, privacy notice, retention, processor disclosure, admin delete action for requests + private images                                                 |
| Future shop blocked by registration/legal work        | Medium     | Medium | Explicit Phase 4 gate; design keeps product IDs/prices compatible; no checkout until requirements met                                                                       |
| Platform lock-in                                      | Low        | Medium | Static Astro output, JSON snapshot, S3-compatible R2, D1 export, portable React/Hono code                                                                                   |
| Email deliverability issues                           | Medium     | Low    | Resend verified subdomain with SPF/DKIM/DMARC; requests stored in admin regardless of email delivery                                                                        |
| Style lab delays launch                               | Medium     | Low    | Timebox Phase 1 to homepage concepts only; selection gate before building other pages                                                                                       |

---

## 19. Acceptance criteria for v1

- [ ] `https://atelierotaku.es` serves all public pages statically over HTTPS; `www` redirects to apex.
- [ ] All 43 launch products are published with correct title, price, category, photos, Wallapop URL and availability.
- [ ] Default `/coleccion` shows all published pieces with sold cards greyed and sorted last; static category/status filter routes (`Todas`, `Disponibles`, `Reservados`, `Vendidos`) work with JavaScript disabled; filtered routes are noindex/canonical to `/coleccion`.
- [ ] Wallapop CTA opens the correct listing for available pieces; pieces without a URL show the Instagram fallback; reserved and sold pieces hide the Wallapop/sticky CTA and show the Instagram fallback.
- [ ] Commission form validates, shows privacy consent, sends notification (with reply-to for email contacts), stores request, and offers the Instagram fallback; admin can mark replied/archived and delete a request with its private image.
- [ ] `admin.atelierotaku.es` is inaccessible without Access; only allowlisted emails can enter; API rejects unauthenticated requests; `workers.dev`/preview URLs are disabled or Access-protected.
- [ ] Owner can add a product with photos from an Android phone, save it as draft, publish, and see it live after the rebuild; content image upload works with the same constraints.
- [ ] “Publicar cambios” updates the static site; `build.json` confirms the live revision; failed build leaves the old site live and is shown as unconfirmed; drafts can be deleted while published/sold pieces can only be archived.
- [ ] No monthly recurring charges; only the annual domain cost. Alerts and usage dashboard verified; no visitor analytics beacon is requested.
- [ ] Legal/privacy pages are populated and linked; no cookie banner required because no non-essential cookies are set.
- [ ] Security acceptance checklist (§11.11), backup restore drill and manual QA (§15.2) are complete.
- [ ] A clean checkout runs locally with only Node 24 LTS and pnpm 11: `pnpm install`, `pnpm db:migrate:local`, `pnpm db:seed:local`, `pnpm dev`; public on `http://localhost:4321` and admin on `http://localhost:8787`; no Docker or global CLIs; no production data/secrets; local publish refreshes the public dev site.
- [ ] Dev-auth bypass works only on localhost with `ENVIRONMENT=development` and is refused otherwise; production Access JWT verification is unaffected.
- [ ] Direct dependencies match the approved §10.10 allowlist; `pnpm-lock.yaml` is committed; `pnpm audit` and `pnpm audit signatures` pass or documented exceptions exist; install-script allowlist is explicit and minimal.
- [ ] All four style concepts were delivered on an Access-protected preview route and the chosen style is applied across the site.

---

## 20. Implementation status and next steps

_Last updated: 2026-12-30. This section records what exists in the repository today; the rest of this document remains the target design._

### 20.1 Done (local-first)

**Foundations and tooling**

- `AGENTS.md` added; git repository initialized locally (no remote or commits yet).
- pnpm 11 workspace (`apps/public`, `apps/admin`, `packages/shared`), strict TypeScript, Biome, `.nvmrc`, `.npmrc`, `.gitignore`, `.env.example`, README and a GitHub Actions CI skeleton with SHA-pinned actions.
- Exact pinned dependencies and supply-chain controls from §10.10/§11.9 are active (`minimumReleaseAge`, `trustPolicy: no-downgrade`, `blockExoticSubdeps`, `strictDepBuilds`, explicit `allowBuilds` for `esbuild` and `workerd`); `pnpm-lock.yaml` generated and in place for commit.
- Scripts working: `pnpm dev` (both servers in parallel), `dev:public`, `dev:admin`, `build`, `preview`, `typecheck`, `lint`, `lint:fix`, `test`, `validate:snapshot`, `verify`, `check:deps`, `db:migrate:local`, `db:seed:local`, `db:reset:local`, `seed:wallapop`.
- Local workflow verified from a clean `.wrangler` state: migrations, deterministic fixture seed (10 products, 3 categories, 25 media objects; 8 published products), local R2 media upload with retry, dev snapshot/media endpoints, localhost-only dev identity with fail-closed guard, and local publish to R2.
- Dev-runner guard done: `apps/public/scripts/dev.mjs` preflights `4321`/`8788`, fails fast without disturbing an existing session, and kills child process trees on shutdown (`scripts/lib/ports.mjs`).
- Local real-catalog seed implemented (`scripts/seed-wallapop.mjs` + `scripts/lib/wallapop.mjs` + `scripts/lib/wallapop-images.mjs`): public profile SSR + paginated public items endpoint, gitignored `.wrangler/wallapop/` cache/overrides/review, 42 imported items (32 pendientes, 10 llaveros, 0 otros; 181 images / 362 WebP variants), per-item overrides support, local R2 upload + D1 import, 8 new script tests; `sharp@0.35.6` direct root devDependency verified and audited.
- JWT verification for Cloudflare Access is implemented with `jose` (issuer/audience/signature/expiry, email allowlist). Production bundles exclude the dev identity and `/dev/*` routes, disable source maps, and reject `ENVIRONMENT=development` fail-closed.
- Security headers files (`_headers`) added for both apps (CSP, HSTS, nosniff, referrer policy, frame denial, permissions policy, `noindex` on admin).

**Shared package (`packages/shared`)**

- Zod schemas and types for products, images, categories, site content, commissions, snapshot payloads, `current.json` and `build.json`.
- Deterministic snapshot builder, canonical JSON, SHA-256 revision, revision verification, price/date formatting, slug generation/uniqueness, URL host allowlists, image variant-width rules, magic-byte detection, catalog sorting/featured/related helpers, contact normalisation, honeypot/timing and HMAC rate-limit key helpers.
- Zod runs `jitless` so strict CSP does not report `eval`/`Function` probes or require JIT.
- 69 unit tests pass (`node --test`): shared business rules, product/content input and publish-readiness, image header/variant rules, category schemas, upload form validation, commission anti-abuse/Turnstile/Resend helpers, publish confirmation state, maintenance backup/retention, dev-auth/fail-closed guards, local Wallapop seed parser/mapping/sharp tests, Wallapop link assist URL/parser/fetch/image-proxy/fill-planning tests, and temporary preview media-route/config/seed-script tests.

**Public site (`apps/public`)**

- Static Astro site implements all §6.1 routes against the fixture snapshot: `/`, `/coleccion/`, category (`/coleccion/categoria/[categoria]/`), status (`/coleccion/estado/[estado]/`) and combined filter routes for every category × status combination, `/coleccion/[slug]/`, `/sobre-mi/`, `/encargos/`, `/privacidad/`, `/aviso-legal/`, `/404`, `/sitemap.xml`, `/robots.txt`.
- Collection filters are plain links working without JavaScript; filtered routes are `noindex, follow` and canonicalise to `/coleccion/`; sold cards are muted and sorted last.
- Product pages include gallery/thumbnails with keyboard- and touch-accessible lightbox, Web Share/copy fallback, validated Wallapop CTA, Instagram fallback, reserved/sold CTA rules, sticky mobile Wallapop CTA, related available pieces, and valid `Product` JSON-LD when data is complete.
- Four style-lab homepages remain active from the same fixture data at `/laboratorio/estilo-1..4/` (Mahou Star Atelier, Retro Arcade Otaku, Pastel Ribbon Dream, Moonlit Couture), all `noindex, nofollow`, with a lab navigation bar.
- **Mahou Star Atelier (laboratorio 1) is applied as the base style across the public site:** home (`/`), collection and filter views, product pages, about, commissions, legal pages, 404, header/footer and shared components. `/` and `/laboratorio/estilo-1/` render the shared `HomeMahou` component (lab adds the lab bar and `noindex`). HTML/CSS-only styling; no new dependencies or scripts.
- Admin continues to use its own separate styling; Mahou accents are not yet applied there.
- Self-hosted WOFF2 fonts with OFL licences (Fraunces, Outfit, Bangers, Baloo 2); inline SVG icons.
- Logo wired into public and admin headers and used as generated PNG favicon (`apps/public/public/brand/logo.jpg`, `apps/admin/public/brand/logo.jpg`, `favicon.png`). Source is a 150 px JPG; higher-resolution/vector still needed.
- Hero fixture uses the supplied 640×853 px product photo (`images/hero.webp`, fixture content image `e1000001-…/640.webp`, 480/640 WebP variants); fixture media helper now supports WebP and JPEG extensions by format.
- `/encargos/` includes the full form UI, accessible errors, consent link, Instagram fallback, client-side validation, image re-encode/compression, optional Turnstile widget via `PUBLIC_TURNSTILE_SITE_KEY`, and success/error states. The public Worker now serves `POST /api/commissions` locally (see Admin/Public Worker bullets); local dev submissons return generic success, store D1 rows/private references and write the notification to the local outbox.
- Public commission Worker (`apps/public/src/worker/index.ts`, Hono): production `wrangler.jsonc` (static assets from `dist` with `run_worker_first: ["/api/*"]`, `not_found_handling: "404-page"`, D1/R2 bindings), local `wrangler.dev.jsonc` on `127.0.0.1:8788`, Astro dev proxy `/api` → 8788, and `scripts/dev.mjs` (Node built-ins). Bounded multipart parsing, field allow-list, honeypot fake success, timing check, shared Zod/contact normalisation, Turnstile test-mode/dev-only guard (production refuses test secrets/missing tokens), HMAC D1 rate limiting (`commission_rate_limits`, 10-min/5 limit, 24-hour purge), reference-image header validation/storage in private R2, D1 insert, Resend via `fetch` with `reply_to` only for email contacts, generic success even when email fails, and local `dev-outbox/<id>.json` writes in development.
- Public build emits `dist/build.json` through a static `/build.json` endpoint using the same loaded/validated snapshot; revision/snapshotKey/publishedAt match `current.json`, `builtAt`/`buildCommit` included, local fixture builds use `snapshotKey: "fixture"`/`buildCommit: "local"`. Public `_headers` sets `/build.json` `Cache-Control: no-store`.
- Legal pages contain Spanish draft text with bracketed owner/legal placeholders.
- Build/dev snapshot loading: dev fetches `/dev/snapshot` on each request (falls back to committed fixture snapshot if admin is down); builds use `PUBLIC_SNAPSHOT_URL` or `SNAPSHOT_POINTER_URL`; local builds without them fall back to `data/fixtures/snapshot.json`.
- Verified built pages have no inline styles and no inline executable scripts; a strict-CSP browser run reported zero violations.

**Admin (`apps/admin`)**

- React SPA + Hono Worker using Cloudflare Vite bindings; local D1 migration `0001_init.sql`; R2 public/private bindings; generated `worker-configuration.d.ts`.
- Protected API routes: `/api/me`, `/api/summary` (counts, pending changes, publish state/confirmation), `/api/products` (list, detail, create, update, draft-only delete), `/api/products/:id/images` (upload, alt text, delete, reorder with cover at position 0), `/api/categories` (list with product counts, create/rename/order/delete with in-use guard), `/api/content` (get/save full site content), `/api/content/images` (upload with required alt, alt update, delete only when unreferenced), `/api/export` (downloadable catalog/content JSON; commissions/audit/publish data excluded), `/api/commissions` list/detail/status update/delete plus `POST /api/commissions/:id/notify`, reference-image proxy, `/api/wallapop/preview` (bounded admin-only listing preview), `/api/wallapop/image` (allowlisted CDN image proxy), `/api/publish`, `/api/publish/status`, `/api/maintenance/run`. Mutations are validated with shared Zod schemas, write `audit_log` entries and never accept arbitrary R2 keys.
- Local publish validates published products/content, writes immutable `snapshots/<revision>.json` and no-store `current.json` to local R2, records `publish_events` and `audit_log`; no deploy hook locally. Production deploy hook + `build.json` confirmation path is implemented in code (`publish-state.ts`, 5-minute deadline, manifest mismatch/fetch failures never live, retry button/polling) and unit-tested; not yet wired/tested against Cloudflare.
- Scheduled maintenance (`maintenance.ts`, `wrangler.jsonc` cron `0 3 * * *`): daily full operational D1 JSON backup to private R2 with 30-day retention, snapshot retention (latest 20 + current pointer), manual authenticated trigger, counts-only logs/audit. Automatic orphan-image sweeping and >12-month commission reporting are intentionally deferred post-launch.
- Dev-only endpoints: `/dev/snapshot`, `/dev/media/*`, `/dev/outbox` (reads local private R2 `dev-outbox/`). Local admin config includes local notification from/to placeholders.
- UI screens: Resumen (counts, publish state/confirmation window, build.json revision/errors, retry/polling), Productos (filter/search list and full create/edit form with status/availability, draft-only delete, archive, published-slug warning, and Wallapop link assist preview/fill/photo import), Solicitudes (inbox, detail, mark replied/archived/new, delete with confirmation, private reference display, notification retry; local dev outbox panel), Contenido (editable hero kicker/title/subtitle/caption, about eyebrow/title/lead/body/process section and cards, commission, announcement and social links, with hero/about image upload/replace/remove via the shared browser pipeline, required alt text, stale-preview cleanup and unpublished save state), Ajustes (category add/rename/reorder/delete guard with product counts, read-only identity/environment, publish status, JSON catalog export download).
- Product photo pipeline: browser Canvas/OffscreenCanvas processing validates JPEG/PNG/WebP (rejects HEIC/HEIF, SVG, corrupt or oversized files), applies EXIF orientation, strips metadata, creates deduplicated 480/960/1600-width variants without upscaling, encodes WebP first with JPEG fallback, shows per-photo progress and retry, supports alt text, reorder and cover selection. The canvas format probe acquires a 2D context and canvas/decoder paths fall back to `HTMLCanvasElement`/`HTMLImageElement` for Chromium and partial-support browsers. The Worker requires multipart uploads with a bounded body size, validates magic bytes, exact variant-width rules, format, per-variant 5 MB and per-product 8-image limits, writes variants to public R2 and stores metadata in `product_images`; it also verifies decoded image-header dimensions against the declared variant width/aspect ratio and re-checks the image count before insert.
- Wallapop link assist (D35): shared URL/SSR parser in `packages/shared/src/wallapop.ts` (also reused by the local seed script) and bounded preview/image proxy in `apps/admin/src/worker/wallapop-assist.ts`; the product editor shows a preview panel with empty-only fill, explicit overwrite confirmation, and selectable listing photo import into the existing pending-photo/upload pipeline. It never auto-saves, auto-publishes or syncs in the background; all upstream failures fall back to manual entry.
- Optional temporary `workers.dev` demo preview tooling (pre-production, no domain): `scripts/preview.mjs` (`preview:admin:deploy`, `preview:sync`, `preview:public:deploy`), `preview.config.example.json`/untracked `.wrangler/preview.json`, committed `apps/public/wrangler.preview.jsonc`, generated ignored `apps/admin/wrangler.preview.jsonc`, and `PUBLIC_DEMO_MODE` on `/encargos/`. The public preview Worker serves a safe-allowlisted `/media/*` route from the preview public R2 bucket (same-origin, `noindex`), the admin preview is production-mode with cron disabled and protected by Worker-scoped Cloudflare Access (email one-time PIN allowlist), and the sync script copies only current local catalog/content plus referenced public media into isolated preview D1/R2 (never commissions, audit/backups/private R2). Verified working on `yamatcg.workers.dev` (2026-12-30) with the real local catalog; preview resources are still live and due for immediate teardown.
- Not implemented/deferred: production Cloudflare provisioning/secrets/custom domain/Workers Builds hook/manifest URL wiring, automatic orphan image sweeping, automated >12-month commission retention report, and the final Phase 3 original-photo import (`sharp` local Wallapop seed is implemented).
- Migration `0002_rate_limits.sql` adds `commission_rate_limits`; local `pnpm db:migrate:local` applies it. Generated `apps/public/worker-configuration.d.ts` provides public Worker runtime types; public `tsconfig.worker.json` checks Worker/tests separately from `astro check`.

**Verification completed**

- Temporary `workers.dev` demo preview verified working (2026-12-30): isolated preview D1/R2 migrated and synced from the current local real catalog (42 products/181 product images/366 referenced media objects); Access-protected admin preview (`atelier-admin-preview.yamatcg.workers.dev`) with email one-time PIN and JWT verification; public preview (`atelier-public-web-preview.yamatcg.workers.dev`) built from the preview snapshot with same-origin `/media/*`, hidden `/encargos/` form plus Instagram fallback, `noindex`/robots disallow and unserved commission API. Preview resources are still live and must be torn down next.
- Wallapop link assist verified with unit tests (shared URL/parser/cash-price shape, admin mocked-fetch preview/image proxy limits, fill-empty/overwrite plan) and a live read-only parse check against a real public Wallapop listing (title, description, cash price, category hint and allowlisted CDN image URLs); manual in-browser flow is part of pending owner/developer QA.
- `pnpm verify` passes: strict typecheck + `astro check` + public Worker `tsc`, Biome, 69 Node tests (shared/admin/public/scripts), fixture snapshot validation and both builds (public `dist/build.json` emitted).
- Local API smoke tests passed for product create/update, publish validation, image upload magic-byte rejection, alt update, image reorder/delete, draft delete, published-slug/status rules and archived read-only behavior (test data removed from local D1 afterwards).
- Browser QA passed 26/26 checks (mobile/desktop layout, filters without JS, sold/reserved/available CTA rules, JSON-LD, lightbox, share enhancement, form error preservation, admin routes); real headless Chrome verified the fixed image pipeline against the server upload validator.
- Local smoke verified content save/content image upload+delete (including required alt), category create/rename/delete guard/in-use conflict, catalog export download headers/exclusion, public commission Worker storage + private reference + dev outbox + retry + delete, public API dev proxy, and manual maintenance backup/retention trigger.
- `pnpm check:deps`: `pnpm audit --audit-level high` (and full `pnpm audit`) reports no known vulnerabilities; all 516 installed packages verify registry signatures. `hono` remains the same pinned allowlisted version now also direct in `@atelier/public`. Transitive overrides `css-select@7.0.0`/`css-what@8.1.0` remediate the late-2026 Astro/SVGO chain advisories; public build passes.
- `pnpm db:reset:local` and local start of both dev surfaces verified.
- Local real-catalog seed verified end to end: `pnpm db:reset:local` → `pnpm seed:wallapop` imported 42/42 public items (matches profile publish count), 181 images / 362 WebP variants uploaded to local R2; `POST /api/publish` produced revision `886efee1…`, `/api/publish/status` reported `live: true`/`confirmation: live`, `/dev/snapshot` had 42 products, public `/`, `/coleccion/`, category/llaveros and product pages returned 200 with Wallapop CTA, and local media served `image/webp`; empty override file created and validated. Override file accepts `categorySlug`, `availability`, `isFeatured`, `exclude`, `altText`.
- Local QA smoke after the real seed passed: admin `/api/summary` reports 42 published products (32 pendientes/10 llaveros), `/api/categories` counts match, `/api/export` returns 200 without commissions data, admin shell `/`, `/encargos/`, `/laboratorio/estilo-1..4/` and `/coleccion/` return 200. Remaining manual Android Chrome-heavy checks (photo/content editing, commission form UI, real-device visual review) and production checks stay pending on the owner/developer side (see §20.2).

### 20.2 Next steps (priority order)

_Status note: items 1, 3 and 4 are done (2026-12-28/30) and the optional temporary `workers.dev` demo preview is verified working (2026-12-30). Immediately next: tear down/clean up the preview resources before anything else; then manual QA (item 2) and the remaining items stay pending._

#### Immediate next step: teardown/cleanup temporary demo preview (pending, do first)

The `workers.dev` demo preview (`atelier-public-web-preview.yamatcg.workers.dev` and Access-protected `atelier-admin-preview.yamatcg.workers.dev`) is live with isolated preview resources. Tear it down before manual QA/production work:

- Delete Cloudflare Workers `atelier-public-web-preview` and `atelier-admin-preview`.
- Delete the `atelier-admin-preview` Access application (Zero Trust → Access controls → Applications); confirm no account-wide Access rule blocks future public production traffic.
- Delete preview D1 `atelier-otaku-preview`.
- Empty and delete preview R2 buckets `atelier-otaku-media-preview-public` (also removes its temporary `r2.dev` Public Development URL) and `atelier-otaku-media-preview-private`.
- Local cleanup (ignored files only, never `.wrangler/state` or `.wrangler/wallapop`): remove `.wrangler/preview.json`, `apps/admin/wrangler.preview.jsonc`, `.wrangler/generated/preview-seed.sql` and `apps/admin/dist/atelier_admin_preview`.
- Verify: preview `workers.dev` URLs return 404/no longer resolve, preview Access app/D1/R2 are gone, `git status --short` is clean, and no preview config/secrets remain. README has the exact checklist.

1. **Dev-runner startup guard — done (2026-12-28):**
   - `apps/public/scripts/dev.mjs` preflights `127.0.0.1:4321` and `8788` via `scripts/lib/ports.mjs` before spawning and exits with a clear Spanish message if occupied; Vite keeps `strictPort` for `8787`.
   - Child shutdown kills process trees (`taskkill /T /F` on Windows, detached process groups on POSIX) so `astro`/`wrangler`/`workerd` do not orphan; `--inspector-port 0` is kept.
   - Verified: a second `pnpm dev`/`dev:public` fails fast without disturbing the first; stopping the session frees `4321/8787/8788`; README/§20.3 updated.
2. **Manual QA on the owner/developer side (next pending step, moved after item 3):** run `pnpm dev` (one session only, ports free); verify with the real local seed loaded and published where relevant:
   - Product editor/photo pipeline as before, plus content editing and content image upload/replace/remove on Android Chrome (required alt, browser pipeline compatibility), new/renamed/reordered/blocked-delete categories, export download contents (no commissions), and local publish updates the dev site.
   - Commission form on `/encargos/`: success, validation errors, Instagram fallback, request in Solicitudes, private reference image, local outbox entry, notification retry, deletion; check `/build.json` local manifest and publish confirmation/retry behavior via tests or simulated manifest failures.
   - `/laboratorio/estilo-1..4/` visual lab and restyled public pages remain unchanged; review pending content/assets.
3. **Populate local dev with the real catalog — done (2026-12-28, local-only):**
   - Implemented `pnpm seed:wallapop` (`scripts/seed-wallapop.mjs`, `scripts/lib/wallapop.mjs`, `scripts/lib/wallapop-images.mjs`): reads profile SSR (`__NEXT_DATA__` `publishedItems`), follows all pages via the profile's public `api/v3/users/<id>/items?since=` pagination (42 items found, matching profile count; item pages fetched only when fields/images are missing), validates/allowlists hosts and cached under gitignored `.wrangler/wallapop/`. One-time explicit developer/owner action, not automatic sync/cron.
   - Workflow verified: stop dev → `pnpm db:reset:local` → `pnpm seed:wallapop` (optional `--refresh`) → review `.wrangler/wallapop/review.json` / `overrides.json` → `pnpm dev` → review in admin → “Publicar cambios” → verify `/`, `/coleccion/`, category filters, product pages, images and CTA. Imported 42 products (32 pendientes, 10 llaveros, 0 otros) and 181 images / 362 WebP variants; 3 listings with 10 photos import the first 8 (warning recorded).
   - Mapping defaults to `Pendientes`/`Llaveros` by title/description keywords, otherwise `Otros`; reserved listings map to `reserved`; overrides file supports per Wallapop ID `categorySlug`, `availability`, `isFeatured`, `exclude`, `altText`. Real data/images remain under gitignored `.wrangler/`; committed fixtures/tests and placeholder copy/legal remain unchanged.
   - `sharp@0.35.6` added as root devDependency after registry re-verification (provenance, Apache-2.0, no install script), `allowBuilds` unchanged, lockfile count unchanged at 516, `pnpm check:deps` passes; variants match shared 480/960/1600 no-upscale WebP-first rules; `sharp` is not imported by runtime code and can be removed after seeding if no longer needed.
4. **Wallapop link assist — done (2026-12-30):**
   - Implemented per D35/§8.1/§10.5/§11.2/§15: admin pastes a validated `https://es.wallapop.com/item/<slug>`; explicit “Rellenar desde Wallapop” calls authenticated `POST /api/wallapop/preview` (bounded timeout/size, manual redirects rejected, strict host/path allowlist), parses item-page SSR JSON into safe plain text/price in cents/category hint/allowlisted CDN image URLs, fills only empty fields, requires explicit confirmation before overwriting populated fields, never auto-publishes, and falls back to manual entry with a generic message on block/CAPTCHA/change/failure. No automatic catalog sync.
   - Optional listing photos: authenticated `GET /api/wallapop/image` allowlisted CDN proxy (size/magic-byte checks, no redirects) → existing browser image pipeline/upload limits; no public hotlinking.
   - Shared URL/parser helpers (`packages/shared/src/wallapop.ts`, reused by the local seed script) + mocked-fetch/parser/security/fill-plan tests; admin preview panel with progress/error states, overwrite confirmation and photo selection/import; no new runtime package; docs updated. Manual real-browser smoke remains in pending QA (item 2).
5. **Finish production Phase 2 setup:** public Worker custom domain/assets config and production vars/secrets; admin production vars/secrets (`DEPLOY_HOOK_URL`, `PUBLIC_BUILD_MANIFEST_URL`, Resend/Turnstile/rate-limit secret); verify deployed `_headers`/CSP/Turnstile origins, manifest confirmation against `https://atelierotaku.es/build.json`, deploy hook retry, cron trigger, Access allowlist and disabled `workers.dev`/preview URLs; run restore drill and complete §11.11/§15.1 checks and verify rate-limit behavior on the Free plan. Optional pre-production demo: isolated `workers.dev` preview tooling is implemented and verified working (README “Temporary demo preview”) with its own preview D1/R2, Access-protected admin, same-origin preview media route, hidden commission form and noindex; it does not replace production setup and must be fully torn down before production provisioning.
6. **Refine the Mahou base style via the retained lab:** use `/laboratorio/estilo-1/` (shared `HomeMahou` component and global Mahou tokens/components) for adjustments, keep lab routes active for comparison, and apply approved changes without removing `/laboratorio/*`. Protect lab previews with Access before sharing outside the owner/developer. Run browser QA on the restyled public pages and retained lab routes (mobile/desktop, contrast, focus rings on dark panels, reduced motion) before launch.
7. **Replace temporary assets and content:** original high-resolution hero photo (regenerate variants and re-seed/re-publish), higher-resolution/vector logo, original photos for 5–8 featured products, real Spanish copy and legal details, allowlist/notification emails and public alias decision. Add the six open items from §17 once supplied.
8. **Post-launch deferred maintenance (optional, revisit after launch):** automatic orphan-image sweeping in public R2 (reference scan across DB rows and retained snapshots with a 24-hour grace period) and an automated >12-month commission retention report; until implemented, use admin deletion and documented periodic manual review. Also verify whether free-plan edge rate limiting is available to complement the D1 fallback.
9. **Phase 3 (content, QA, launch):** finalize the 43-item Wallapop seed/original featured photos, review legal/copy, run accessibility/Lighthouse/real-device QA, clean-checkout test, launch, update social bio links, train owner on Android Chrome admin, and store handover notes.
10. **Phase 4 (future shop):** unchanged; keep the registration/legal gate before any direct sales work.

### 20.3 Known temporary deviations

- `@cloudflare/vite-plugin` is pinned to `1.72.3` (2.x changed to `cloudflare.config.ts`) and `typescript` to `6.0.3` for `@astrojs/check` compatibility; see §10.10.
- Fixture fallback snapshot is used for local builds unless `SNAPSHOT_POINTER_URL`/`PUBLIC_SNAPSHOT_URL` is set; local `dist/build.json` then uses `snapshotKey: "fixture"`/`buildCommit: "local"`. Production builds must set the pointer/snapshot source.
- Logo is a 150 px JPG and the hero source is a 640 px WebP photo; higher-resolution originals are still preferred before launch.
- Legal pages are drafts with placeholders; catalog data and copy are fixtures only.
- Public Worker/API/config exists and runs locally; production Cloudflare deployment, custom domains, Access/Turnstile/Resend secrets, Workers Builds deploy hook and `PUBLIC_BUILD_MANIFEST_URL` wiring are still pending. Local `wrangler.dev.jsonc` contains only documented test/local placeholder values.
- Development runner requires a single `pnpm dev` session with ports `4321/8787/8788` free; the port preflight for `4321`/`8788`, process-tree cleanup and `--inspector-port 0` are implemented (item 1 in §20.2), and `8787` uses Vite `strictPort`. The dev proxy trailing-slash rewrite is also implemented.
- Default local dev still uses committed synthetic fixtures (`pnpm db:seed:local`); the real local Wallapop catalog is imported on demand through `pnpm seed:wallapop` (item 3 in §20.2) into gitignored `.wrangler/state`/`.wrangler/wallapop/`. `sharp@0.35.6` is now a direct root dev-only dependency used only by that script; real images/data must remain gitignored under `.wrangler/`.
- Temporary demo preview before production/domain uses `workers.dev` with separate preview D1/R2, Worker-scoped Access on the admin preview, preview-only `/media/*` R2 route, `PUBLIC_DEMO_MODE` hiding the commission form, and public `noindex`/robots disallow. Verified live (2026-12-30) and pending immediate teardown/cleanup. Local `.wrangler/preview.json` and generated `apps/admin/wrangler.preview.jsonc` are untracked; the preview public bucket's temporary `r2.dev` URL is used only at build time and must not be used for production. Preview values/data are disposable and must be deleted before production resources with custom domains/Access/secrets.
- Scheduled maintenance is intentionally trimmed in v1: D1 backup + retention and snapshot retention only; automatic orphan-image cleanup and the >12-month commission report are deferred post-launch.
- `pnpm seed:full` (Phase 3 original-photo manifest) is not implemented yet; `pnpm seed:wallapop` and the dev-only `sharp@0.35.6` dependency are implemented for the local real-catalog import.

---

## Appendix A — Collected external references

- Instagram: https://www.instagram.com/otaku.atelier/
- Wallapop: https://es.wallapop.com/user/atelierotaku-460902760
- Linktree: https://linktr.ee/AtelierOtaku
- TikTok: https://www.tiktok.com/@atelierotaku
- X: https://x.com/AtelierOtaku

## Appendix B — Document maintenance

- Update this document when a locked decision changes, a new integration is added, or the shop phase begins.
- Security-sensitive changes (auth, public APIs, uploads, payments, new third parties) require updating §11 and re-running the security checklist.
- Adding or removing a direct dependency requires updating the allowlist in §10.10 and reviewing the supply-chain controls in §11.9.
- Record the chosen visual direction and final domain registration details here once known.
