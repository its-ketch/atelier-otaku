# Agent Rules

Read `docs/DESIGN.md` before making changes. It is the source of truth.

## Principles

- Start simple: build the smallest working slice first; no speculative abstractions or unrequested features.
- Prefer platform, browser and Node APIs over packages.
- Keep code and configuration readable; avoid dead code, unused files and unnecessary tooling.
- Keep `docs/DESIGN.md` updated when a locked decision, dependency or integration changes.

## Dependencies

- Very important: never install anything without asking first.
- Never install a package unless a built-in API cannot reasonably do the job.
- Only add trustworthy packages: official source, reputable maintainers, release at least 3 days old, npm provenance/trusted publisher, permissive license, minimal dependencies and no open advisories.
- Only packages on the DESIGN.md §10.10 allowlist; update that section before adding a direct dependency.
- Use the public npm registry only, exact pinned versions, and commit `pnpm-lock.yaml`.
- No global CLIs, ORMs, CSS frameworks, UI kits, icon/font packages or test frameworks.
- After dependency changes run `pnpm audit` and `pnpm audit signatures`; review any new install scripts explicitly.
- If in doubt, do not install it.

## Engineering

- Strict TypeScript; validate all inputs with shared Zod schemas.
- Parameterised D1 prepared statements only; plain SQL migrations.
- Plain text rendering only; no `dangerouslySetInnerHTML` or raw HTML from admin input.
- Public site is static; no runtime database reads for visitors.
- Local-first by default; never use production data or secrets locally.
- Keep security headers, CSP and accessibility requirements (WCAG 2.2 AA) intact.

## Verification

- Before finishing, run `pnpm verify` (typecheck, Biome, `node --test`, build).
- Add or update unit tests for shared business rules and auth guards.
- Never commit secrets, generated state (`.wrangler/state`, `.dev.vars`), or unrelated files.
