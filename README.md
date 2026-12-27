# FixMate Client (Next.js)

This is the frontend application for FixMate, a role-based home appliance and device repair marketplace. It provides public service browsing, authentication, role-protected dashboards, service/booking management, image uploads, and Stripe payment result pages.

See the main project README at `../README.md` for the full system overview.

## Architecture

- **Framework:** Next.js 16.4.6 (App Router), React 19, Tailwind CSS 4, Turbopack
- **Authentication:** Better Auth with MongoDB adapter and JWT plugin (`lib/auth.js`)
- **API layer:** browser calls to the separate Express backend (`fixmate-server`) via `lib/api.js`
- **Server rendering:** public service pages fetch the Express API server-side (`lib/services-api.js`), while dashboard data is fetched client-side via `lib/use-api-data.js`
- **Route guard:** `proxy.js` checks for a Better Auth session cookie on `/dashboard/:path*`; full session and role authorization happen in dashboard layouts and server API routes
- **Notifications:** Sonner toasts

### Folder structure

```text
fixmate-client/
├── app/
│   ├── (public)/                 # Public pages: home, about, services, auth, payment results
│   │   ├── page.js               # Home (/)
│   │   ├── about/page.js         # About (/about)
│   │   ├── services/page.js      # Browse services (/services)
│   │   ├── services/[id]/        # Service details (/services/[id])
│   │   ├── sign-in/page.js       # Sign in
│   │   ├── sign-up/page.js       # Sign up
│   │   └── payment/              # success and cancel pages
│   ├── (dashboard)/dashboard/    # Role-protected dashboard pages and layouts
│   │   ├── layout.js             # Dashboard shell
│   │   ├── admin/                # Admin dashboard pages
│   │   ├── customer/             # Customer dashboard pages
│   │   ├── technician/           # Technician dashboard pages
│   │   ├── profile/              # Profile settings
│   │   └── my-bookings/          # Bookings route
│   ├── api/
│   │   ├── auth/[...auth]/route.js  # Better Auth request handler
│   │   └── upload/route.js          # Authenticated ImgBB upload proxy
│   ├── layout.js, globals.css, error.js, not-found.js
│   └── design-preview/page.js    # Visual design preview page
├── components/
│   ├── auth/                     # Sign-in/sign-up forms, redirects
│   ├── dashboard/                # Dashboard clients/sections/guards
│   ├── home/, layout/, services/ # Public UI sections
│   ├── shared/, system/, ui/     # Shared components, payment result UI, primitives
├── lib/
│   ├── auth.js                   # Better Auth + MongoDB connection
│   ├── auth-client.js            # Better Auth React client (JWT + additional fields)
│   ├── api.js                    # Authenticated fetch wrapper
│   ├── services-api.js           # Public service API fetches
│   ├── use-api-data.js           # Client data fetch hook
│   ├── confirm-auth-session.js   # Cookie-backed post-auth confirmation
│   ├── server-auth.js            # Server-side session status helper
│   ├── validators.js, constants.js, format/, etc.
├── public/images/                # Static sample imagery
├── next.config.mjs               # Next.js configuration
├── proxy.js                      # Optimistic /dashboard session-cookie guard
├── .env.example                  # Documented environment variables
└── package.json                  # Scripts and dependencies
```

## Installation and Development Commands

From `fixmate-client`:

```bash
npm install
npm run dev      # next dev (http://localhost:3000)
npm run lint     # eslint
npm run build    # next build
npm run start    # next start (production server)
```

## Required Environment Variables

Copy `.env.example` to `.env` (or `.env.local` for local development) and set actual values. Never commit real secrets.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Base URL of the Express server (for example `http://localhost:5000`) |
| `BETTER_AUTH_URL` | This app's own URL (for example `http://localhost:3000`), used as base URL and trusted origin |
| `BETTER_AUTH_SECRET` | Secret used by Better Auth |
| `MONGODB_URI` | MongoDB connection string shared with the backend |
| `DB_NAME` | MongoDB database name shared with the backend |
| `IMGBB_API_KEY` | ImgBB API key used by `app/api/upload/route.js` |

Stripe secret keys belong only in `fixmate-server/.env`; never put `STRIPE_SECRET_KEY` or `STRIPE_WEBHOOK_SECRET` in client env files.

## Better Auth Configuration

File: `lib/auth.js`

- Uses `betterAuth()` with `mongodbAdapter(db, { client, transaction: false })`.
- Caches one `MongoClient` and one shared in-flight `client.connect()` promise on `globalThis` so warm serverless invocations reuse a connected client instead of a closed topology. If the initial connection fails, the cached promise is cleared so initialization can retry.
- `emailAndPassword` is enabled (`minPasswordLength: 6`).
- Additional user fields: `role`, `phone`, `area`, `bio`.
- Sign-up role is restricted to `customer` or `technician`; other values are normalized to `customer`.
- A `before` hook rejects `role` in `/update-user` requests so users cannot self-promote.
- The JWT plugin issues 1-hour tokens containing `id`, `email`, `name`, `role`; the Express server verifies these using JWKS.
- `nextCookies()` is included last for Next.js cookie handling.

Client auth usage:

- `app/api/auth/[...auth]/route.js` exposes `GET`/`POST` via `toNextJsHandler(auth)`.
- `lib/auth-client.js` creates the React client with `jwtClient()` and `inferAdditionalFields()`.
- `components/auth/SignInClient.js` and `SignUpClient.js` use `confirmAuthSession()` and shared status helpers to avoid false sign-outs on transient errors.

## API Communication

- `lib/api.js` (`apiFetch`):
  - calls `authClient.token()` to obtain a Bearer JWT
  - sends `Authorization: Bearer <token>` and JSON body when provided
  - targets `${NEXT_PUBLIC_API_URL}${path}`
  - attaches `status` and `errors` to thrown errors for UI handling
- `lib/use-api-data.js` (`useApiData`): fetches one authenticated API path on mount, exposes `{ data, error, isLoading, reload }`, ignores stale/unmounted responses.
- `lib/services-api.js`: server-side public fetches for `GET /api/services` (with query params) and `GET /api/services/:id`; uses `cache: "no-store"` and React `cache()` for deduplication.

## Main Routes and Dashboards

### Public

- `/` — Home
- `/about` — About
- `/services` — Search/filter/sort form submits GET params (`q`, `category`, `serviceMode`, `sort`) to the server-rendered page
- `/services/[id]` — Service details, technician summary, and `RequestRepairClient` panel
- `/sign-in`, `/sign-up` — Authentication forms
- `/payment/success`, `/payment/cancel` — Stripe return pages

### Dashboards

- Layouts and role guards: `app/(dashboard)/dashboard/layout.js`, `components/dashboard/DashboardGuard.js`, and role-specific layouts under `admin/`, `customer/`, `technician/`
- Customer: overview, bookings, payments, profile
- Technician: overview, add service, my services (edit/delete/availability), requests (accept/reject/start/complete + final amount)
- Admin: overview, service approval queue, user/role management, all bookings, transactions

## Image Upload Process

1. `app/api/upload/route.js` (`POST /api/upload`) requires a valid Better Auth session.
2. Accepts `multipart/form-data` with field `image`; validates type (`image/png`, `image/jpeg`, `image/webp`) and size (max 2 MB).
3. Forwards the file to ImgBB using `IMGBB_API_KEY` and returns `{ success: true, url: json.data.display_url }`.
4. Used by:
   - `components/dashboard/technician/AddServiceClient.js` (new service image)
   - `components/dashboard/technician/MyServicesClient.js` (edit service image)
   - `components/dashboard/ProfileClient.js` (profile photo, persisted immediately through `PATCH /api/users/profile`)
5. Service image `<Image>` usages are rendered with `unoptimized` for external ImgBB URLs; `next.config.mjs` also lists `i.ibb.co` and `i.ibb.co.com` in `images.remotePatterns`.

## Stripe Payment Pages

- Customer `components/dashboard/customer/BookingsClient.js` calls `POST /api/payments/create-checkout-session` with only `bookingId` and redirects to the returned Stripe URL.
- `/payment/success` (`components/system/PaymentSuccessClient.js`) reads `session_id`, requires a signed-in user (redirects to sign-in with return URL if needed), and calls `GET /api/payments/verify?session_id=...`. `components/system/PaymentResult.js` displays verifying/success/error states.
- `/payment/cancel` (`components/system/PaymentCancelClient.js`) reads `booking_id` and `session_id`, explains that nothing was charged, and allows retrying `POST /api/payments/create-checkout-session` for the same booking.

## Notes

- Client `.env`, `.env.local`, and `.env.production` are ignored by Git (see `.gitignore`).
- Deployment URLs and demo credentials are not stored in this repository; see the main `../README.md` for TODO placeholders.
