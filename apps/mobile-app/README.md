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
flutter build web --release \
  --dart-define=API_BASE_URL=https://your-public-api.example.com/api
```

Output goes to `build/web/`. Upload that folder to any HTTPS static host
(see "Hosting" below).

`flutter run -d chrome --dart-define=API_BASE_URL=...` works for local
development against a live backend.

---

## What changed for PWA support

The work below was done in [`backend_config.dart`](lib/config/backend_config.dart)
and the Phase 1 plugin matrix so `flutter build web --release` succeeds:

| Piece                       | Mobile (Android/iOS) | Web (PWA)                                    |
| --------------------------- | -------------------- | -------------------------------------------- |
| Backend URL                 | mDNS (`nsd`) + ngrok | `--dart-define=API_BASE_URL=...` (required)  |
| Local notifications         | works                | no-op (in-app SnackBar/banner instead)       |
| `permission_handler`        | works                | no-op                                        |
| Google Sign-In              | works                | hidden — email/password v1                   |
| `image_picker` camera entry | works                | gallery only                                 |
| `FileImage` previews        | works                | replaced with `MemoryImage(bytes)`           |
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
   - **Auth** — register / log in with email + password (Google Sign-In is
     hidden on web).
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

## Known limitations (intentional for v1 PWA)

- **No camera capture on web.** Image picker uses gallery only — Safari's
  `image_picker_for_web` camera flow is limited.
- **No Google Sign-In on web.** Email + password is the only auth path for
  the PWA. To add Google later: create a Web OAuth client in Google Cloud,
  pass `clientId:` to `GoogleSignIn(...)` in
  [`lib/services/auth_service.dart`](lib/services/auth_service.dart), and
  un-gate the buttons in `login_screen.dart` / `register_screen.dart`.
- **No push notifications on iOS PWA.** iOS 16.4+ supports Web Push but it
  needs Web Push setup and is a separate project.
- **No local/native notifications on web.** Replaced with in-app banners.

---

## Re-running the build cleanly

If you ever change pubspec or hit weird stale-plugin errors:

```bash
flutter clean
flutter pub get
flutter build web --release --dart-define=API_BASE_URL=https://your-api
```
