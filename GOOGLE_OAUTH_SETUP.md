# Google OAuth Setup Guide

## Overview
Your WASHQUEUE mobile app now has Google Sign-In integrated for both customers and shop owners. Follow these steps to enable it.

## What's Implemented ✅

### Mobile App (Flutter)
- ✅ `google_sign_in: ^6.2.1` package installed
- ✅ `AuthService.signInWithGoogle()` method ready
- ✅ Google Sign-In button on Login screen
- ✅ Google Sign-Up button on Register screen
- ✅ Handles both **customer** and **owner** roles

### Backend (Node.js)
- ✅ `/auth/google-login` endpoint ready at `packages/backend/src/routes/auth.ts`
- ✅ Verifies Google ID token and creates/finds user
- ✅ Returns JWT token for authenticated requests

## Required Steps

### 1. Create Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project named "WASHQUEUE"
3. Enable **Google+ API**

### 2. Create OAuth 2.0 Credentials

#### For Android:
1. Navigate to **Credentials** → **Create Credentials** → **OAuth 2.0 Client ID**
2. Select **Android** as application type
3. Get your app's **SHA-1 fingerprint**:
   ```bash
   cd apps/mobile-app/android
   ./gradlew signingReport
   ```
4. Copy the **SHA-1** from the output
5. Enter package name: `com.example.mobile_app_flutter`
6. Paste SHA-1 fingerprint
7. Save the credentials

#### For iOS:
1. Create **OAuth 2.0 Client ID** → **iOS**
2. Enter **Bundle ID**: `com.example.mobile_app_flutter` (or your actual bundle ID)
3. Save the credentials

#### For Web (PWA / Flutter web):

This project's port map (do not mix these up):

| Port  | App                                | Add to Google OAuth?              |
| ----- | ---------------------------------- | --------------------------------- |
| 3000  | `apps/admin-web` (Next.js admin)   | No — admin uses its own auth      |
| 3001  | `packages/backend` (API + PWA)     | **Yes — this is the PWA origin**  |
| 3002  | `apps/owner-web` (Next.js owner)   | No — owner uses its own auth      |

1. In Google Cloud Console, create or edit your **Web application** OAuth client.
2. Under **Authorized JavaScript origins**, add exactly the origins where you serve the **Flutter PWA**. Google matches the origin character-for-character (scheme, host, **and port**):
   - `http://localhost:3001` — backend serving the PWA (`npm run dev`)
   - `http://127.0.0.1:3001` — if you open via the IP instead of `localhost`
   - Any **ngrok** URL you currently use (e.g. `https://abc123.ngrok-free.app`)
   - Your production `https://yourdomain.com` when deployed

   Do **not** add `localhost:3000` (admin dashboard) or `localhost:3002` (owner web) — the PWA does not run on those ports.

3. Under **Authorized redirect URIs**, add the PWA callback URL(s) (required for redirect sign-in — no popups). **Each origin needs its own callback line** — adding only the origin (without `/google-auth-callback.html`) is not enough:
   - `http://localhost:3001/google-auth-callback.html`
   - `http://127.0.0.1:3001/google-auth-callback.html`
   - **Your real ngrok host** (not placeholders like `YOUR-SUBDOMAIN` or `xxxx`):
     - `https://matcher-overbook-untwist.ngrok-free.dev/google-auth-callback.html`
   - Production: `https://yourdomain.com/google-auth-callback.html`

   Remove placeholder redirect URIs (`YOUR-SUBDOMAIN`, `yourdomain.com`, `xxxx`) — Google will not substitute them for your real host.

4. Click **SAVE** at the bottom. Wait ~1–2 minutes for propagation, then hard-refresh the app (`Ctrl+Shift+R`).

5. Save the Web **Client ID** and use it in `apps/mobile-app/web/index.html` (`google-signin-client_id` meta), `apps/mobile-app/lib/services/auth_service.dart` (`serverClientId`), and the backend audience list in `packages/backend/src/routes/auth.ts`.

**If you see `redirect_uri_mismatch` on ngrok (e.g. `matcher-overbook-untwist.ngrok-free.dev`):**

- You likely added the ngrok **origin** under JavaScript origins but forgot the **redirect URI** with the callback path.
- Add exactly: `https://matcher-overbook-untwist.ngrok-free.dev/google-auth-callback.html` under **Authorized redirect URIs** (replace with your current ngrok host if it changed).
- Delete placeholder entries (`YOUR-SUBDOMAIN`, `xxxx`, `yourdomain.com`) — they do nothing.
- Save, wait 1–2 minutes, hard-refresh the PWA.

**If you still see `Error 400: origin_mismatch` on `http://localhost:3001`:**

- Confirm the entry under **Authorized JavaScript origins** is exactly `http://localhost:3001` (no trailing `/`, no path, no extra spaces).
- Confirm the **Client ID** in `web/index.html` (`<meta name="google-signin-client_id" content="...">`) matches the Web client whose origins you just edited. If `web/index.html` points to a different client ID (e.g. the Android one), the origins on the right client won't matter — the PWA is asking the wrong one.
- Click Google's "see error details" link and read the `origin=` value. That string is exactly what must appear in your origins list.

### 3. Configure Backend

Create `.env` file in `packages/backend/`:

```env
# Google OAuth
GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com
# Required for PWA redirect sign-in (authorization code exchange)
GOOGLE_CLIENT_SECRET=your_client_secret

# Existing configs
SUPABASE_PROJECT_ID=your_project_id
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_KEY=your_service_key
JWT_SECRET=your_jwt_secret
```

### 4. Update Backend to Verify Google Tokens (Optional Enhancement)

If you want to verify the Google ID token on the backend (more secure), update `/auth/google-login`:

```typescript
import { verify } from 'jsonwebtoken';

// In the sign-in handler:
const decoded = await verify(idToken, {
  audience: process.env.GOOGLE_CLIENT_ID,
});
```

### 5. Test Google Sign-In

On your phone:
1. Open WASHQUEUE mobile app
2. Navigate to **Login** screen
3. Tap **"SIGN IN WITH GOOGLE"** button
4. Select your Google account
5. Should redirect to role selection → profile setup

For **Registration**:
1. Go to **Register** screen
2. Tap **"SIGN UP WITH GOOGLE"**
3. Complete role selection and profile setup

## File Locations

| File | Purpose |
|------|---------|
| `apps/mobile-app/lib/services/auth_service.dart` | Google Sign-In implementation |
| `apps/mobile-app/lib/screens/auth/login_screen.dart` | Login with Google button |
| `apps/mobile-app/lib/screens/auth/register_screen.dart` | Register with Google button |
| `packages/backend/src/routes/auth.ts` | Backend Google OAuth endpoint |
| `packages/backend/src/config/supabase.ts` | Supabase client config |

## Testing Emails

Use these Google test accounts:
- **Customer**: customer@example.com
- **Shop Owner**: owner@example.com
- **Admin**: admin@example.com

## Troubleshooting

### "Google Sign-In cancelled"
- User dismissed sign-in dialog - normal behavior

### "Failed to get ID token"
- Check Android SHA-1 fingerprint matches Cloud Console
- Restart app and try again

### Backend returns 400
- Verify `idToken` is being sent from mobile app
- Check backend can reach Google's verification servers
- Verify`GOOGLE_CLIENT_ID` in backend `.env`

### Email already registered error
- User trying to sign in with different auth method
- Have them sign in with original method or delete account

## Security Notes

1. ✅ **ID tokens verified on backend** - Only trust verified tokens
2. ✅ **JWT tokens issued** - Never expose Google tokens in frontend
3. ✅ **Role-based auth** - Users select customer or owner role after Google sign-in
4. ✅ **Email verified by Google** - Trust email from ID token

## Next Steps

1. Create Google Cloud credentials (Android + iOS)
2. Add credentials to system environment/CI/CD pipeline
3. Test both sign-in flows on your Infinix device
4. Deploy backend with Google OAuth verification
5. Going live: Update app package name to `com.washqueue.app` and re-register SHA-1

---

**Need Help?**
- Check Flutter GoogleSignIn docs: https://pub.dev/packages/google_sign_in
- Google Cloud Console: https://console.cloud.google.com/
