# AGENTS.md

## Project
CaterPro — catering service management platform (Bangladesh, currency BDT). Roles: `admin`, `manager` (catering manager), `customer`. Default signup role: `customer`.

This repo is `cater-pro-server`, an early Express 5 + TypeScript scaffold. Only `src/app.ts` and `src/server.ts` contain code; most files under `src/`, `scripts/seed.ts`, `.env*`, `README.md`, and `vercel.json` are empty placeholders. Target stack adds MongoDB native driver and `zod`, which are not in `package.json` yet.

## Business rules (never violate)
1. Packages have fixed `pricePerPerson` and `minGuests`. Menu items are embedded in the package document; there is no separate menu collection/page.
2. Booking total = `package.pricePerPerson` (read from DB) x `guestCount`. Never trust price/total from the client.
3. Booking status flow: `Pending -> Confirmed` (manager accepts) or `Rejected`/`Cancelled`. `Confirmed -> Preparation -> In Progress -> Completed`. Customer can cancel only while `Pending`.
4. No quotation, negotiation, advance, or partial payment. Customer pays the full amount only after status is `Completed`.
5. `paymentStatus`: `Unpaid / Pending / Paid / Failed / Refunded`. Only backend payment verification may set `Paid`; managers/admins can never mark `Paid` manually.
6. Only one successful payment per booking.

## Engineering rules
- Auth (BetterAuth), JWT verification middleware, role middleware, and payment verification are implemented manually by the user. Do not implement their real logic: import from the agreed stub files and leave `// TODO(manual)` comments.
- Server conventions: Express + TypeScript + MongoDB native driver + zod validation. Layout: `src/config`, `src/middlewares`, `src/modules/<name>/{routes,controller,service}`, `src/utils`. Existing scaffold also uses `<feature>.schema.ts` files and `branch.model.ts`/`branch.route.ts` (singular naming).
- Every form must be validated on both client and server.
- Client (separate Next.js app, not in this workspace): App Router + TypeScript + Tailwind + shadcn/ui; all API calls go through `src/lib/api.ts`; every data-fetching UI needs loading, empty, and error states; consistent design tokens, equal-height cards, shared button styles, responsive layout, no excessive gradients.
- Keep changes small and focused; do not touch unrelated files; do not commit unless the prompt says to.

## Commands
- Dev with reload: `npm run dev` (nodemon runs `tsx src/server.ts`).
- Type-check only: `npm run type-check` (`tsc --noEmit`).
- Build + run: `npm run build` then `npm start` (`node dist/server.js`).
- No test, lint, or formatter is configured; `npm test` is a placeholder that exits 1.

## Toolchain notes
- `src/app.ts` builds the Express app (CORS, JSON, urlencoded) and default-exports it; `src/server.ts` listens on hardcoded port `8000`. Register routes/middleware in `app.ts`, not `server.ts`; `src/routes/index.ts` is the intended route aggregator.
- CommonJS (`"type": "commonjs"`), `module`/`moduleResolution: Node16`, `strict: true`, `rootDir: src` -> `outDir: dist`.
- `dotenv` is installed but not yet loaded; add env loading in `src/config/env.ts`/startup. Secrets only in env vars; populate `.env.example` when adding required variables.
- `scripts/seed.ts` is an empty placeholder and not referenced by `package.json`.
