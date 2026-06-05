# WashQueue — Flutter mobile app (mobile + PWA)

The same Flutter codebase ships as:

- **Android / iOS** app (native build, full plugin set)
- **Progressive Web App (PWA)** for desktop and mobile browsers (Safari, Chrome, Edge)
  with "Add to Home Screen" install support, including iPhone Safari.

> The separate Next.js apps under [`apps/owner-web`](../owner-web) and
> [`apps/admin-web`](../admin-web) are **not** affected. They keep their own
> deploy pipelines.

---

## Quick start

### Native (Android / iOS)

```bash
flutter pub get
flutter run                                  # whatever device is attached
```

The native build still uses the existing local-network discovery (`nsd`) and
the ngrok fallback in [`lib/config/backend_config.dart`](lib/config/backend_config.dart).
No changes needed for developer workflows.

### Web / PWA

```bash
flutter pub get
# Default: uses ngrok from lib/config/backend_config.dart (useNgrok = true).
# From repo root, keep the tunnel running: npm run dev:api
flutter build web --release
# Or from root: npm run build:mobile-web
```

Output goes to `build/web/`. Upload that folder to any HTTPS static host
(see "Hosting" below), or let the backend serve it (`SERVE_PWA` + `PWA_DIR`).

**Do not** pass placeholder `API_BASE_URL=https://your-api-url/api`. When
`useNgrok` is true, mobile + web always call `https://matcher-overbook-untwist.ngrok-free.dev/api`
(override tunnel host with `--dart-define=NGROK_URL=https://your-subdomain.ngrok-free.dev`).

`flutter run -d chrome` works for local dev as long as `npm run dev:api` is running.

---

## What changed for PWA support

The work below was done in [`backend_config.dart`](lib/config/backend_config.dart)
and the Phase 1 plugin matrix so `flutter build web --release` succeeds:

| Piece                       | Mobile (Android/iOS) | Web (PWA)                                    |
| --------------------------- | -------------------- | -------------------------------------------- |
| Backend URL                 | mDNS (`nsd`) + ngrok | Same origin as page (`/api` on host) or `--dart-define=API_BASE_URL=...` |
| Local notifications         | Android system tray  | In-app floating banners (`AppMessenger`)     |
| `permission_handler`        | works                | no-op (notifications not applicable)       |
| Google Sign-In              | works                | works (Web OAuth client + `index.html` meta) |
| Map tiles                   | Google satellite/street | OSM + Esri imagery (CORS-safe)          |
| `image_picker` camera entry | gallery in code      | gallery only                                 |
| Compass heading on map      | works                | skipped (browser limitation)                 |
| Firebase deps               | removed (unused)     | removed (unused; was breaking the web build) |

`google_sign_in`, `firebase_*`, and `google_maps_flutter` were **removed from
[`pubspec.yaml`](pubspec.yaml)** because they were unused under `lib/` and were
either bloating or outright breaking the web build (Firebase's `package:js` web
bindings are incompatible with newer Dart SDKs).

If you re-introduce any of those packages, gate them with
`if (!kIsWeb)` at the call site and verify `flutter build web --release` still
compiles.

---

## Hosting (Phase 4)

Any static HTTPS host works. The build output is a vanilla folder of HTML/JS/WASM
assets — no server-side rendering, no Node.

Pick one:

| Host                    | Command (after `flutter build web --release`)                                   |
| ----------------------- | ------------------------------------------------------------------------------- |
| **Vercel** (static)     | `vercel deploy build/web --prod`                                                |
| **Netlify**             | `netlify deploy --dir=build/web --prod`                                         |
| **Cloudflare Pages**    | `wrangler pages deploy build/web --project-name=washqueue`                      |
| **Firebase Hosting**    | `firebase deploy --only hosting` (with `public: "build/web"` in `firebase.json`) |
| **GitHub Pages**        | push `build/web` to the `gh-pages` branch                                       |
| **Your own nginx/caddy**| copy `build/web/*` into the served root; serve `index.html` for all routes      |

### Requirements for the host

1. **HTTPS only.** Safari refuses Geolocation and PWA install over `http://`.
2. **SPA fallback** — every unknown path should return `index.html` so Flutter's
   router can take over.
3. **Backend CORS** — your backend at `packages/backend` must allow the deployed
   web origin. If you currently allow `*`, no change needed; otherwise add your
   domain to the allow-list.
4. **Supabase redirects** — if you ever turn Google OAuth on for web later, add
   your deployed URL to the Supabase **redirect allow-list** in the dashboard.

### Subpath deploys

If you deploy under a subpath (e.g. `https://example.com/washqueue/`), build
with `--base-href`:

```bash
flutter build web --release \
  --base-href "/washqueue/" \
  --dart-define=API_BASE_URL=https://your-public-api.example.com/api
```

Make sure the manifest's `start_url` (`.`) is interpreted relative to that
base. The provided [`web/manifest.json`](web/manifest.json) uses relative paths
so this works automatically.

---

## iPhone Safari smoke test (Phase 5)

After deploying:

1. Open the deployed URL in **Safari** on iPhone (Chrome on iOS won't trigger
   the Add to Home Screen install prompt).
2. Tap the Share icon → **Add to Home Screen**. Confirm the icon and title
   ("WashQueue"). The first time, iOS will copy the `apple-touch-icon` into
   the home screen.
3. **Launch from the home-screen icon** (not from Safari). It should open
   full-screen without the Safari URL bar — that's PWA standalone mode.
4. Run through the smoke test:
   - **Auth** — register / log in with email + password or Google Sign-In.
   - **Customer flow** — explore map, geolocation permission prompt, view a
     shop, book a service.
   - **Owner flow** — sign in as owner, see queue, mark a customer "On Site",
     start service, complete.
   - **Image upload** — profile photo (customer) and shop documents (owner)
     should upload from the gallery.
   - **Geolocation** — when you book or when the owner taps "Track Live
     Location", the iOS permission sheet should appear once, and the map
     should center on you.

If something crashes specifically on web, it's almost always a plugin call
that wasn't gated. Add `kIsWeb` early-return at the call site, rebuild,
redeploy.

---

## Known limitations (platform)

- **No camera capture on web.** Image picker uses gallery only.
- **No system tray / push on PWA.** Unread API notifications show as in-app
  banners while you use the map; open the bell icon for full history.
- **No mDNS on web.** Serve the PWA from the backend (`npm run dev`) or set
  `--dart-define=API_BASE_URL=...` when hosting static files elsewhere.
- **Compass heading** on the map is mobile-only; location dot still works on web.

---

## Re-running the build cleanly

If you ever change pubspec or hit weird stale-plugin errors:

```bash
flutter clean
flutter pub get
flutter build web --release --dart-define=API_BASE_URL=https://your-api
```
