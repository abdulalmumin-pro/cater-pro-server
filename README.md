# CaterPro Server

Express 5 + TypeScript + MongoDB backend for **CaterPro**, a catering service management platform (Bangladesh, currency BDT). It serves customers, catering managers, and admins through a JSON API.

## Tech Stack

- Node.js + Express 5 + TypeScript
- MongoDB native driver
- Zod validation
- JWT authentication via remote JWKS (`AUTH_URL`)
- Google Gemini (`gemini-3.5-flash-lite` by default, configurable via `GEMINI_MODEL`) for the AI assistant
- Deployable to Vercel, Render, or Railway

## Local Setup

```bash
npm install
cp .env.example .env
# Fill in the values in .env
npm run seed
npm run dev
```

The API starts at `http://localhost:8000` by default. Check `GET /api/health`.

### Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start development server with nodemon + tsx |
| `npm run build` | Compile TypeScript from `src` to `dist` |
| `npm start` | Run the compiled server (`node dist/server.js`) |
| `npm run type-check` | Type-check without emitting |
| `npm run seed` | Idempotent seed of 5 categories, 2 demo managers, and 12 packages |

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | Recommended | `development` or `production`. Production hides internal error details. |
| `PORT` | Recommended | Server port for Render/Railway/local. Defaults to `8000`. Ignored on Vercel. |
| `MONGODB_URI` | Yes | MongoDB connection string, e.g. `mongodb+srv://.../caterpro`. |
| `MONGODB_DB` | Recommended | Database containing BetterAuth collections (`user`, `session`, `account`, `jwks`). Defaults to the database in `MONGODB_URI`. |
| `MONGODB_APP_DB` | Recommended | Database containing CaterPro application collections. Defaults to the database in `MONGODB_URI`. |
| `CLIENT_URL` | Yes | Exact frontend origin allowed by CORS, e.g. `https://cater-pro-client.vercel.app`. Do not include a path. |
| `AUTH_URL` | Yes | Base URL of the BetterAuth client app. JWKS is loaded from `${AUTH_URL}/api/auth/jwks` and used as token issuer/audience. |
| `SERVER_URL` | For payments | Public base URL of this Express API, e.g. `https://cater-pro-server.vercel.app`. SSLCommerz callbacks are posted to `${SERVER_URL}/api/payments/callback/*`. If omitted, the request host is used. |
| `GEMINI_API_KEY` | For AI chat | Server-side Gemini API key. Never exposed to the client. |
| `GEMINI_MODEL` | Optional | Gemini model id for the AI assistant. Defaults to `gemini-3.5-flash-lite`. |
| `SSLCOMMERZ_STORE_ID` | For payments | SSLCommerz store id used to create and validate payment sessions. |
| `SSLCOMMERZ_STORE_PASSWORD` | For payments | SSLCommerz store password used for server-side validation. |
| `SSLCOMMERZ_SANDBOX` | Recommended | `true`/`false` (default `true`). Set to `false` for live SSLCommerz payments. |

`.env` is gitignored. Keep `.env.example` updated with placeholders only.

## Deployment

### Vercel

The repository includes:

- `api/index.ts` — serverless entry point exporting the Express handler.
- `vercel.json` — rewrites every request to `/api` so all Express routes work, and runs `npm run build` during deployment.

Steps:

1. Import the repository in Vercel.
2. Add all environment variables above in **Project Settings → Environment Variables**.
3. Deploy. The build command is `npm run build`.
4. In MongoDB Atlas, allow Vercel to connect (Network Access → allow `0.0.0.0/0` or the relevant Vercel IPs).

Cold starts are safe: `ensureReady` middleware awaits the cached MongoDB connection and package indexes before routing any `/api` request. If the database cannot be reached, the API returns `503` rather than hanging until a platform `504`; failed readiness is reset so the next request can retry. MongoDB connections and the readiness promise are cached on `globalThis` across warm serverless invocations.

### Render / Railway

Use these settings:

- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`
- **Health check path:** `/api/health`
- **Environment variables:** same as above (`PORT` is provided by the platform automatically on most services)

`src/server.ts` waits for MongoDB and indexes before listening, and handles `SIGTERM`/`SIGINT` for graceful shutdown.

### CORS

CORS is configured with `origin: CLIENT_URL` and `credentials: true`. Only the exact configured client origin receives CORS headers.

## API Overview

Base path: `/api`. All responses are JSON:

```json
{ "success": true, "data": {} }
```

Errors use `{ "success": false, "message": "..." }`. Protected routes require `Authorization: Bearer <token>`. Role restrictions are shown in the table.

### Health

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | Service health check |

### Categories

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/categories` | Public | List categories |
| POST | `/api/categories` | Admin | Create category |
| PUT | `/api/categories/:id` | Admin | Update category |
| DELETE | `/api/categories/:id` | Admin | Delete category |

### Packages

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/packages` | Public | List active packages with search, category, price, sort, and pagination filters |
| GET | `/api/packages/featured` | Public | List featured packages |
| GET | `/api/packages/:id` | Public | Get package details |
| GET | `/api/packages/:id/reviews` | Public | List reviews for a package |
| GET | `/api/packages/mine` | Manager | List the manager's packages |
| GET | `/api/packages/mine/:id` | Manager | Get one of the manager's packages |
| POST | `/api/packages` | Manager | Create a package |
| PUT | `/api/packages/:id` | Manager | Update an owned package |
| DELETE | `/api/packages/:id` | Manager | Soft-delete if booked, otherwise hard-delete |
| POST | `/api/packages/:id/menu-items` | Manager | Add a menu item |
| PUT | `/api/packages/:id/menu-items/:menuItemId` | Manager | Update a menu item |
| DELETE | `/api/packages/:id/menu-items/:menuItemId` | Manager | Remove a menu item |

### Bookings

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/api/bookings` | Customer | Create a booking (total calculated server-side) |
| GET | `/api/bookings/my` | Customer | List the customer's bookings |
| GET | `/api/bookings/:id` | Customer / Manager / Admin | Get booking details (ownership/admin scoped) |
| PATCH | `/api/bookings/:id/cancel` | Customer | Cancel an owned `Pending` booking |
| GET | `/api/manager/bookings` | Manager | List bookings for the manager |
| PATCH | `/api/manager/bookings/:id/accept` | Manager | Accept a pending booking |
| PATCH | `/api/manager/bookings/:id/reject` | Manager | Reject a pending booking |
| GET | `/api/manager/events` | Manager | List the manager's events |
| PATCH | `/api/manager/events/:id/progress` | Manager | Advance event status |

### Payments

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/api/payments/initiate` | Customer | Initiate full payment for an owned completed booking |
| POST | `/api/payments/verify` | Customer | Verify a payment |
| GET | `/api/payments/my` | Customer | List the customer's payments |
| GET | `/api/manager/payments` | Manager | List payments for the manager's bookings |
| GET | `/api/admin/transactions` | Admin | List all payment transactions |
| GET/POST | `/api/payments/callback/:outcome` | Public (gateway) | SSLCommerz `success`/`fail`/`cancel`/`ipn` callback handler |

Payments are initiated with SSLCommerz (`initiatePayment` creates a gateway session and returns its `gatewayUrl`). SSLCommerz callbacks reach public Express endpoints (`/api/payments/callback/success`, `/fail`, `/cancel`, `/ipn`; the server verifies the transaction through the SSLCommerz validation API (`val_id`) or transaction search API (`tran_id`), checks that `tran_id` matches, the amount matches, and the currency is `BDT`, and only then marks the payment and booking `Paid`. Browser callbacks redirect to the corresponding client `/payment/*` result page. `POST /api/payments/verify` remains available for the result page to retry verification. A booking must be `Completed` with a valid positive total and no existing successful payment; duplicate paid payments are blocked by a unique index. If gateway credentials or callback configuration are missing the API returns `503`.

### Profile

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/profile` | Authenticated | Get current user profile (merges manager business fields) |
| PATCH | `/api/profile` | Authenticated | Update profile; role/email cannot be changed here |

### Reviews

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/reviews` | Public | Latest 10 public reviews (optional `packageId`) |
| POST | `/api/reviews` | Customer | Review an owned `Completed` booking (one per booking) |

### Notifications

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/notifications` | Authenticated | List the current user's notifications |
| PATCH | `/api/notifications/read-all` | Authenticated | Mark all of the current user's notifications as read |
| PATCH | `/api/notifications/:id/read` | Authenticated | Mark an owned notification as read |

### AI Assistant

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/api/ai/chat` | Public, rate-limited | Chat with the catalog-aware Gemini assistant (30 requests/min/IP) |

Request body: `{ "messages": [{ "role": "user", "content": "..." }] }`. Responses include `reply`, `message`, `content`, and `role: "assistant"` under `data`.

### Statistics

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/api/admin/stats` | Admin | Admin dashboard aggregations |
| GET | `/api/manager/stats` | Manager | Manager dashboard aggregations |
| GET | `/api/customer/stats` | Customer | Customer dashboard aggregations |

### Admin

All admin routes require the `admin` role.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/api/admin/managers` | List/search managers |
| POST | `/api/admin/managers` | Authorize an existing user as manager |
| GET | `/api/admin/managers/:id` | Manager details |
| PATCH | `/api/admin/managers/:id` | Activate/deactivate manager |
| GET | `/api/admin/managers/:id/packages` | Manager's packages |
| GET | `/api/admin/managers/:id/bookings` | Manager's bookings |
| GET | `/api/admin/customers` | List/search customers |
| GET | `/api/admin/customers/:id` | Customer details |
| PATCH | `/api/admin/customers/:id` | Change customer role (`customer`, `manager`, `admin`) |
| GET | `/api/admin/packages` | List/search/filter packages |
| GET | `/api/admin/packages/:id` | Package details |
| PATCH | `/api/admin/packages/:id` | Update package |
| PUT | `/api/admin/packages/:id` | Replace/update package fields |
| PATCH | `/api/admin/packages/:id/visibility` | Toggle package visibility |
| DELETE | `/api/admin/packages/:id` | Soft/hard delete package |
| GET | `/api/admin/bookings` | List/search/filter bookings |
| GET | `/api/admin/bookings/:id` | Booking details |

List endpoints support `page` and `limit` (default `1` / `10`, max `100`) and return `{ data, total, page, limit, totalPages }`.

## Business Rules Summary

- Package price and minimum guests are fixed on the package; menu items live inside the package document.
- Booking totals are always `package.pricePerPerson × guestCount`, using the database price, with a `packageSnapshot` saved at booking time.
- Full payment is allowed only after a booking is `Completed`; only backend payment verification may mark a payment `Paid`.
- Booking notifications are created on accept, reject, cancel, preparation, in-progress, completion, and successful payment.
