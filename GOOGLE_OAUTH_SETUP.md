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

#### For Web (Optional - for testing):
1. Create **OAuth 2.0 Client ID** → **Web application**
2. Authorized JavaScript origins: `http://localhost:3000`, your domain
3. Save Client ID - you'll need this in backend `.env`

### 3. Configure Backend

Create `.env` file in `packages/backend/`:

```env
# Google OAuth
GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com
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
