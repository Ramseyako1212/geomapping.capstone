# Google OAuth Setup - Step by Step Guide

## For WASHQUEUE (Multiple User Roles: Customer, Owner, Admin)

---

## STEP 1: Get Your Android SHA-1 Fingerprint

This is required to register your app with Google.

### On Windows:

```bash
cd "c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\apps\mobile-app\android"
gradlew signingReport
```

**Look for this in the output:**
```
SHA-1: XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX:XX
```

Copy the full SHA-1 value (you'll need it in Step 3).

---

## STEP 2: Create Google Cloud Project

1. Go to https://console.cloud.google.com/
2. Sign in with your Google account
3. Click **"Select a Project"** (top left)
4. Click **"NEW PROJECT"**
5. Enter project name: `WASHQUEUE`
6. Click **"CREATE"**
7. Wait for project to be created (1-2 minutes)

---

## STEP 3: Enable Google+ API

1. In Google Cloud Console, search for **"Google+ API"** in the search bar
2. Click on **"Google+ API"** from results
3. Click **"ENABLE"**
4. Wait for it to enable

---

## STEP 4: Create OAuth 2.0 Credentials (Android)

1. In Google Cloud Console, go to **Credentials** (left sidebar)
2. Click **"+ CREATE CREDENTIALS"**
3. Choose **"OAuth client ID"**
4. If prompted, configure OAuth consent screen first:
   - Click **"CONFIGURE CONSENT SCREEN"**
   - Select **"External"**
   - Click **"CREATE"**
   - Fill in:
     - **App name**: WASHQUEUE
     - **User support email**: your-email@example.com
     - **Developer contact**: your-email@example.com
   - Click **"SAVE AND CONTINUE"**
   - Skip scopes, just click **"SAVE AND CONTINUE"**
   - Review and click **"BACK TO DASHBOARD"**

5. Now create the credential:
   - Go back to **Credentials**
   - Click **"+ CREATE CREDENTIALS"**
   - Choose **"OAuth client ID"**
   - Select **Android** as application type
   - Fill in:
     - **Package name**: `com.example.mobile_app_flutter`
     - **SHA-1 certificate fingerprint**: Paste the SHA-1 from Step 1
   - Click **"CREATE"**
6. A popup will show your **Client ID** - copy it and save it

**Save these values:**
```
ANDROID_CLIENT_ID=YOUR_CLIENT_ID_FROM_GOOGLE_CLOUD.apps.googleusercontent.com
```

---

## STEP 5: Create Backend `.env` File

Create a new file: `packages/backend/.env`

```env
# Database
SUPABASE_PROJECT_ID=your_supabase_project_id
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_KEY=your_supabase_service_role_key
SUPABASE_URL=https://your-project.supabase.co

# JWT
JWT_SECRET=your-super-secret-jwt-key-min-32-characters-long

# Google OAuth
GOOGLE_CLIENT_ID=YOUR_CLIENT_ID_FROM_GOOGLE_CLOUD.apps.googleusercontent.com

# Server
PORT=5000
NODE_ENV=development
```

**Where to find Supabase keys:**
- Go to https://supabase.com/dashboard
- Open your WASHQUEUE project
- Go to **Settings** → **API**
- Copy:
  - **Project URL** (→ SUPABASE_URL)
  - **anon public** key (→ SUPABASE_ANON_KEY)
  - **service_role** secret (→ SUPABASE_SERVICE_KEY)

---

## STEP 6: Update Backend Auth Route

The backend already has the Google OAuth endpoint, but let's verify it's correct.

Open: `packages/backend/src/routes/auth.ts`

**The `/google-login` endpoint should accept:**

```typescript
POST /auth/google-login
Body: {
  "email": "user@example.com",
  "google_id": "google_user_id",
  "role": "customer" // or "owner"
}
```

**Returns:**
```json
{
  "success": true,
  "token": "jwt_token_here",
  "user": {
    "user_id": "uuid",
    "email": "user@example.com",
    "role": "customer"
  }
}
```

The backend is already set up for this! ✅

---

## STEP 7: Start Backend Server

```bash
cd "c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\packages\backend"
npm install
npm run dev
```

Backend will run on: `http://localhost:5000`

---

## STEP 8: Update Mobile App Backend URL (if needed)

Open: `apps/mobile-app/lib/config/backend_config.dart`

Make sure it points to your backend:

```dart
static String getApiUrl({required String path}) {
  // For local development
  return 'http://YOUR_LAPTOP_IP:5000$path';

  // For production
  // return 'https://api.washqueue.com$path';
}
```

**To find your laptop IP:**
```bash
ipconfig
```
Look for **IPv4 Address** (usually 192.168.x.x)

---

## STEP 9: Test on Your Phone

1. **Make sure your phone is on the SAME WiFi as your laptop**
2. Open the WASHQUEUE app on your Infinix phone
3. Tap **"SIGN IN WITH GOOGLE"** button
4. Select a Google account
5. You should see:
   - Google sign-in dialog
   - App asks to sign in
   - Redirects to role selection screen
   - Success! ✅

---

## STEP 10: Test Different User Roles

### Test 1: New Customer
1. Sign in with Google (first time)
2. Select **"Customer"** role
3. Fill in profile (name, phone)
4. Should see customer dashboard

### Test 2: New Shop Owner
1. Sign in with Google (different Google account)
2. Select **"Shop Owner"** role
3. Fill in shop details
4. Should see owner dashboard

### Test 3: Returning User
1. Sign in with same Google account again
2. Should skip role selection (already has role)
3. Should go directly to their dashboard

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| "Can't find app" in Google Sign-In | SHA-1 fingerprint doesn't match. Re-run `gradlew signingReport` and verify exact match in Google Cloud Console |
| "Network error" on phone | Phone not on same WiFi as laptop OR laptop IP is wrong in `backend_config.dart` |
| Backend returns 400 error | Check `GOOGLE_CLIENT_ID` in `.env` matches Google Cloud Console |
| "Google Sign-In cancelled" | Normal - user tapped cancel button |
| App crashes after Google sign-in | Check backend logs - might be database error |

---

## File Checklist

✅ Done if you have:
```
packages/backend/.env                    ← CREATED with Google Client ID
packages/backend/src/routes/auth.ts      ← Already has /google-login endpoint
apps/mobile-app/lib/config/backend_config.dart ← Points to your backend
apps/mobile-app/lib/services/auth_service.dart ← Has signInWithGoogle()
```

---

## Summary of Credentials Needed

**Save these safely:**

```
Google Cloud Project ID: [YOUR_PROJECT_ID]
Android Client ID: [YOUR_CLIENT_ID].apps.googleusercontent.com
Backend URL: http://192.168.x.x:5000  (during development)
```

---

## Next: Run Everything

**Terminal 1 - Backend:**
```bash
cd packages/backend
npm run dev
```

**Terminal 2 - Mobile (already running):**
```bash
cd apps/mobile-app
flutter run
```

**Phone ready!** ✅

---

That's it! Once you complete these 10 steps, Google Sign-In will work for all user types. 🎉
