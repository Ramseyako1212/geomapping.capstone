# WashQueue Security

## Architecture

- **API (Express)** — primary security boundary: JWT auth, role checks, validation.
- **Supabase** — database/storage; `service_role` key is **server-only**. Clients use `anon` key with RLS.
- **Clients** — admin-web, owner-web, mobile-app send `Authorization: Bearer <token>`.

## Controls implemented

| Layer | Control |
|-------|---------|
| Auth | bcrypt passwords, JWT + refresh tokens, production env validation |
| API | `roleMiddleware`, ownership helpers, Zod validation on key routes |
| Network | CORS allowlist, Helmet headers, 100kb JSON body limit, global + login rate limits |
| Rate limit | `packages/backend/src/middleware/rateLimit.ts` → applied on `/api/*` in `index.ts` |
| Photo uploads | 25 MB max; clients upload via API (`/owners/upload-document`, `/auth/upload-profile-photo`); backend uses service role into private `documents` bucket |
| Database | RLS denies `anon` on sensitive tables; public read only for map layers/shops |
| Clients | Session cookies for owner-web middleware, secure token storage on mobile (release) |
| Ops | Audit logs for failed logins; redacted request logging |

## Environment variables (backend)

See `packages/backend/.env.example`. Required in production:

- `JWT_SECRET`, `REFRESH_SECRET` (32+ random characters)
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`
- `CORS_ORIGINS` (comma-separated frontend URLs)

## Deployment checklist

1. Set strong secrets; never commit `.env`.
2. Enable HTTPS (Vercel/Railway/Cloudflare).
3. Run `supabase_schema.sql` RLS section in Supabase SQL editor.
4. Set Storage `documents` bucket to **private**.
5. Rotate Supabase keys if they were ever committed to git.
6. Run `npm audit` in root and `packages/backend` (upgrade `nodemailer` if advisories remain).

## Local development after hardening

**Backend:** copy `packages/backend/.env.example` to `.env` and fill secrets.

**Mobile:** pass build defines (no keys in source anymore):

```bash
flutter run --dart-define=SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
  --dart-define=SUPABASE_ANON_KEY=your_anon_key \
  --dart-define=GOOGLE_SERVER_CLIENT_ID=your_web_client_id \
  --dart-define=API_BASE_URL=http://YOUR_IP:3001/api
```

**Owner/Admin web:** set `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, and `CORS_ORIGINS` on the backend.

## Rate limiting (where it lives)

| Limit | Location | Default |
|-------|----------|---------|
| All API calls | [`index.ts`](packages/backend/src/index.ts) → `app.use('/api', rateLimitApi)` | 120 req / 60s per IP |
| Login | [`routes/auth.ts`](packages/backend/src/routes/auth.ts) → `rateLimitLogin` | 5 / 15 min per IP |
| Register / reset | [`middleware/rateLimit.ts`](packages/backend/src/middleware/rateLimit.ts) | varies |

Tune in `.env`: `RATE_LIMIT_MAX_REQUESTS`, `RATE_LIMIT_WINDOW_MS`.

## Photo uploads (25 MB)

Clients **never upload directly to Supabase Storage**. They POST base64 images to the API with their JWT; the backend uploads with the **service role** into the private `documents` bucket.

| Client | Endpoint | Helper |
|--------|----------|--------|
| Mobile / PWA (owner docs) | `POST /api/owners/upload-document` | [`document_upload_service.dart`](apps/mobile-app/lib/services/document_upload_service.dart) |
| Mobile / PWA (profile photo) | `POST /api/auth/upload-profile-photo` | same |
| Owner-web shop setup | `POST /api/owners/upload-document` | [`document-upload.ts`](apps/owner-web/src/lib/document-upload.ts) |
| Admin infrastructure | `POST /api/admin/infrastructure/upload` | service role in Express |

Size is enforced in clients and again on the API (`MAX_PHOTO_UPLOAD_BYTES`):

- [`apps/mobile-app/lib/config/upload_limits.dart`](apps/mobile-app/lib/config/upload_limits.dart)
- [`apps/owner-web/src/lib/upload-limits.ts`](apps/owner-web/src/lib/upload-limits.ts)

Also set Supabase Dashboard → Storage → `documents` bucket → **private** and **max file size 25 MB** (or higher) to match.

## Known limitations

- In-memory rate limits do not sync across multiple API instances (use Redis for scale).
- Custom JWT (not Supabase Auth) — RLS uses `anon` deny policies; authorization is enforced in Express.
- Web apps still use `localStorage` for API calls; cookies mirror session for middleware only.

## Reporting issues

Document security findings in your capstone threat model: XSS, brute force, IDOR, leaked anon key.
