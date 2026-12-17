# WashQueue

WashQueue is a full-stack car wash discovery, geomapping, queue management, and booking platform built as a monorepo.

## Project Structure

- `apps/mobile-app` — Flutter mobile & web (PWA) application for customers and shop owners (car wash map, real-time queue/booking, add-ons, arrival reminders, and shop management).
- `apps/admin-web` — Next.js web application for platform administration and moderation.
- `packages/backend` — Node.js / Express / TypeScript REST API backed by Supabase (PostgreSQL, Auth, Storage) with sentiment analysis, booking slot enforcement, and push notifications.
- `packages/map-icons` — Custom map marker assets.
- `docs/` — Architecture, deployment, sentiment analysis, and user guide documentation.

## Tech Stack

- **Mobile / PWA:** Flutter (Dart)
- **Admin Web:** Next.js, React, TypeScript, Tailwind CSS
- **Backend:** Node.js, Express, TypeScript
- **Database & Auth:** Supabase (PostgreSQL, Google OAuth)

## Getting Started

### Prerequisites

- Node.js (v18+)
- Flutter SDK (for `apps/mobile-app`)
- Supabase project credentials (`.env` configured in `packages/backend` and `apps/admin-web`)

### Install Dependencies

```bash
npm install
```

### Run Locally

```bash
# Start backend API and admin web concurrently
npm run dev

# Or run individually
npm run dev:backend
npm run dev:admin
```

### Build

```bash
# Build backend and admin web
npm run build

# Build Flutter web (PWA)
npm run build:mobile-web
```

## Documentation

- [Authentication Setup](AUTHENTICATION_SETUP.md)
- [Google OAuth Setup](GOOGLE_OAUTH_SETUP.md)
- [Security](SECURITY.md)
- [Implementation Summary](IMPLEMENTATION_SUMMARY.md)
