# AGENTS.md

## Project
CaterPro — catering service management platform (Bangladesh, currency BDT). Roles: `admin`, `manager` (catering manager), `customer`. Default signup role: `customer`.

`cater-pro-server` is an Express 5 + TypeScript + MongoDB native driver + zod backend. Implemented modules: `category`, `package`, `booking`, `payment` (scaffold), `stats`, `admin`, `profile`, `review`, `notification`, `ai`. Other `src/modules/*` files (branch) are empty scaffold. The Next.js client is a separate sibling repo (`../cater-pro-client`).

Mounted route groups: `/api/categories`, `/api/packages` (including `/api/packages/:id/reviews`), `/api/bookings`, `/api/payments`, `/api/profile`, `/api/reviews`, `/api/notifications`, `/api/ai/chat`, `/api/manager/{bookings,events,payments,stats}`, `/api/admin/{transactions,stats,managers,customers,packages,bookings}`, `/api/customer/stats`.

## Business rules (never violate)
1. Packages have fixed `pricePerPerson` and `minGuests`; menu items are embedded in the package document (no separate menu collection).
2. Booking total = DB `package.pricePerPerson` x `guestCount`; store a `packageSnapshot` (package name, price, menu items, etc.) at booking time. Never trust price/total from the client. Deleting a package with bookings must be a soft delete (`isActive=false`, `isDeleted=true`); otherwise hard delete.
3. Booking status flow: `Pending -> Confirmed` (manager accepts) or `Rejected`/`Cancelled`; `Confirmed -> Preparation -> In Progress -> Completed` (manager). Customer can cancel only while `Pending`. All transitions live in `src/modules/booking/booking.state.ts` (`canTransition(from, to, actorRole)`), drafted with `// TODO(manual)`.
4. No quotation, negotiation, advance, or partial payment. Full payment only after booking status is `Completed`.
5. Booking `paymentStatus`: `Unpaid / Pending / Paid / Failed / Refunded`; payment records: `Pending / Paid / Failed / Refunded`. Only backend payment verification may set `Paid`; managers/admins can never manually mark `Paid`. Only one successful payment per booking (partial unique index on `payments.bookingId` where `status: 'Paid'`).
6. Payment amount must come from DB `booking.totalAmount`, never the request body. `transactionId` is server-generated and unique per attempt.
7. Profile updates may change only `name`, `image`, `phone`; managers may also change `businessName`, `businessDescription`, `address`, `businessImage`. Role/email and other identity fields are never accepted from the profile request body.
8. A customer may create one review per own `Completed` booking. `packageId`, `customerId`, and package metadata are derived from the booking, not the request body. Public review lists return latest first; `/api/reviews` returns at most 10.
9. Notifications live in `notifications { userId, message, type, read, createdAt }`, scoped to the authenticated user. Booking accepted/rejected/completed and successful payments create notifications for the booking customer.
10. `POST /api/ai/chat` (public, rate-limited) sends Gemini the active catalog (`isActive: true`, `isDeleted != true` packages with category, price, minGuests, short menu summary) as the ONLY package source of truth. System rules require catalog-only recommendations, no invented prices/availability, estimated cost = `pricePerPerson x guestCount`, minGuests/budget checks, accurate booking/payment flow, and polite refusal of unrelated questions. `GEMINI_API_KEY` stays server-side in an `x-goog-api-key` header; upstream/config errors return friendly messages without leaking details.

## Manual stubs (do not implement real logic unless explicitly authorized)
- `src/modules/payment/payment.service.ts` contains `// TODO(manual)` stubs: `assertPayable(booking)`, `verifyWithGateway(payload)`, `markBookingPaid(bookingId, paymentId)`. Routes, validation, ownership checks, DB writes, and listing are implemented around them.
- `src/modules/booking/booking.state.ts` transition rules await the user's final review.
- `verifyJWT`/`requireRole` in `src/middlewares/auth.ts` ARE implemented (authorized previously): Bearer token verified via remote JWKS `${AUTH_URL}/api/auth/jwks`, issuer/audience `AUTH_URL`, inactive account -> 403. Don't replace with stubs. BetterAuth lives in the client repo.

## Conventions
- Layout: `src/config`, `src/middlewares`, `src/modules/<name>/{routes,controller,service,<name>.schema}.ts`, `src/utils`. Register module routers in `src/routes/index.ts` (mounted under `/api`); app middleware in `src/app.ts`; `src/server.ts` connects DB, runs `ensurePackageIndexes()`, then listens.
- Auth pattern: public routes first, then `verifyJWT` + `requireRole(...)`. Scope queries by `req.user.id` (`customerId`/`managerId`); check ownership before returning or mutating another user's records.
- Responses: `{ success: true, data, ... }`; errors `{ success: false, message }` via `ApiError(statusCode, message)` thrown from services/controllers (Express 5 handles async rejections). Common codes: 400 validation/transition, 401 auth, 403 role/ownership, 404 missing, 409 conflict.
- Validate every `req.body` with `validate(zodSchema)` and every `req.params` with `validateParams(schema)` from `src/middlewares/validate.ts`; schemas live in `<feature>.schema.ts`. Zod strips unknown keys by default — keep it that way so client-sent price/total/status fields are ignored.
- Indexes: `ensurePackageIndexes()` runs at startup; booking, payment, review, and notification services lazily create their indexes via cached promises. Reviews have a unique `bookingId` index; notifications index `{ userId, createdAt }` and `{ userId, read }`.
- Profile (`src/modules/profile`, auth-required `GET/PATCH /api/profile`) merges base `user` fields with `managers` business fields for managers; PATCH writes base fields to `user` and manager fields to `managers` (upserting a manager profile when needed). `business*` fields are manager-only (403 otherwise).
- Reviews (`src/modules/review`): `POST /api/reviews` (customer only, own `Completed` booking), public `GET /api/reviews` (latest 10, optional `packageId` query), and public `GET /api/packages/:id/reviews`. Responses enrich author name (`customerName`/`authorName`) and package/event metadata for the client.
- Notifications (`src/modules/notification`): `GET /api/notifications` and `PATCH /api/notifications/:id/read` are auth-required and ownership-scoped. Booking transitions and payment success call `createNotification()` from the notification service; keep notification writes out of the manual payment stubs.
- AI assistant (`src/modules/ai`): `POST /api/ai/chat` accepts `{ messages: [{ role, content }] }` (max 50 messages, 4000 chars each) and returns `{ data: { reply, message, content, role: 'assistant' } }`. `src/middlewares/rateLimit.ts` provides the in-memory fixed-window limiter (30 requests/minute per IP for chat). Gemini uses `gemini-2.5-flash` with `systemInstruction`; map assistant/model messages to Gemini `model` role. The service catches catalogue, missing-key, network/timeout, non-2xx, bad JSON, and empty-reply failures with friendly 502/503 `ApiError` messages.
- Stats (`src/modules/stats`, `GET /api/{admin,manager,customer}/stats`) are read-only MongoDB aggregation pipelines, role-scoped by `req.user.id`: revenue = Paid `payments.amount` sums; monthly revenue = Paid payments grouped by `createdAt` (UTC, last 12 months); awaiting payment = `Completed` bookings with `paymentStatus` in `Unpaid/Pending/Failed`; top 5 packages use `packageSnapshot` (excluding `Rejected`/`Cancelled`). Admin counts customers as `user` docs with `role: 'customer'` or missing role, and managers as `managers` + `user` docs with `role: 'manager'` deduped by lowercased email. Mount stats routes before broader `/manager` and `/admin` routers.
- Admin (`src/modules/admin`, router-level `verifyJWT` + `requireRole('admin')`) exposes `/api/admin/{managers,customers,packages,bookings}`: managers list/search/details/authorize existing user by `userId` or `email`/toggle status/manager packages & bookings; customers list/search name or email/details/change role (`customer|manager|admin`); packages list/search/filter/view/update/delete/visibility; bookings list/search customer name/filter manager, date, `paymentStatus`, `bookingStatus`/detail. Every list takes `page`/`limit` (default 1/10, max 100) and returns flat `{ data, total, page, limit, totalPages }`. Manager records merge auth `user` docs with `role: 'manager'` and `managers` profiles; role changes upsert/activate or deactivate the `managers` profile. Paid totals/revenue sum `payments` with `status: 'Paid'`. Package delete follows the soft/hard rule and updates validate with the shared package schema.
- `jose` is ESM-only under CommonJS: `auth.ts` uses dynamic `import('jose')` and a type-only import with `{ 'resolution-mode': 'import' }`. Keep that pattern.
- Ignore empty `branch/*.model.ts`/`branch.route.ts` and other empty placeholders; real modules use `<feature>.routes.ts`. `src/routes/index.ts` still has temporary `/api/auth-test` and `/api/admin-test` routes marked `// TODO(remove)`.

## Commands
- `npm run dev` — nodemon + tsx on `src/server.ts`.
- `npm run type-check` — `tsc --noEmit`.
- `npm run build` then `npm start` — compile `src` -> `dist` and run `node dist/server.js`.
- `npm run seed` — `tsx scripts/seed.ts`; idempotent upserts of 5 categories, 2 managers (`managers._id` `demo-manager-1`/`demo-manager-2`), 12 packages with deterministic IDs. Needs reachable `MONGODB_URI`.
- No test/lint/formatter configured (`npm test` exits 1). Verify with type-check + build; for live DB checks use temporary scripts and delete them before committing.

## Environment / toolchain gotchas
- `src/config/env.ts` loads `.env` from repo root via `path.resolve(__dirname, '../../.env')` so it works from any cwd in both `tsx` and compiled `dist` modes. Env vars: `NODE_ENV`, `PORT`, `CLIENT_URL` (CORS origin, credentials enabled), `AUTH_URL`, `GEMINI_API_KEY` (server-only Gemini key), `MONGODB_URI`.
- `.env` is gitignored; never print/commit secrets. Keep `.env.example` placeholders updated when adding required variables.
- `scripts/seed.ts` is outside tsconfig `rootDir` (`src`) so `npm run build`/`type-check` do not cover it; run it via `tsx`.
- `node_modules` is tracked in git from initial commits. Never stage node_modules; check status with `git status --short -- . ':!node_modules'` and `git add` explicit paths.
- CommonJS project; TS uses `module`/`moduleResolution` Node16, `strict`, `rootDir: src` -> `outDir: dist`.
- Keep changes small and focused; do not touch unrelated files; do not commit unless the prompt says to.
