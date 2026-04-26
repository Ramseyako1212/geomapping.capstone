# Google Cloud OAuth Setup - STEP BY STEP

## YOUR SHA-1 FINGERPRINT (Save this!)
```
32:86:F9:44:29:A6:37:ED:F5:6A:E2:86:9A:36:AC:26:E9:1E:D0:AE
```

---

## STEP 1: Go to Google Cloud Console

1. Open your browser
2. Go to: https://console.cloud.google.com/
3. Log in with your Google account (if not already logged in)

---

## STEP 2: Create a New Project

1. In the top-left, click **"Select a Project"**
   - You'll see a dropdown that says "My First Project" or similar
2. Click the **"NEW PROJECT"** button
3. In the dialog box:
   - **Project name**: Type `WASHQUEUE`
   - Leave "Organization" blank
4. Click **"CREATE"**
5. Wait 1-2 minutes for the project to be created
6. Once created, you'll see "WASHQUEUE" in the top-left dropdown

---

## STEP 3: Enable Google+ API

1. In the top search bar, search for: `Google+ API`
2. Click on **"Google+ API"** from the search results
3. Click the **"ENABLE"** button
4. Wait a few seconds for it to enable
5. You should see a blue notification saying "API enabled"

---

## STEP 4: Set Up OAuth Consent Screen

1. On the left sidebar, click **"APIs & Services"**
2. Click **"OAuth consent screen"**
3. Select **"External"** (the default option)
4. Click **"CREATE"**
5. Fill in the form:
   - **App name**: `WASHQUEUE`
   - **User support email**: Use your email (e.g., ramsey@gmail.com)
   - **Developer contact information**:
     - Email: Use your email again
6. Click **"SAVE AND CONTINUE"**
7. On the next screen (Scopes):
   - Just click **"SAVE AND CONTINUE"** (default scopes are fine)
8. On the next screen (Summary):
   - Just click **"BACK TO DASHBOARD"**

---

## STEP 5: Create OAuth Credentials

1. On the left sidebar, click **"Credentials"**
2. Click the **"+ CREATE CREDENTIALS"** button at the top
3. Choose **"OAuth client ID"** from the dropdown
4. A dialog will ask "Application type"
   - Select **"Android"**
5. Fill in the form:
   - **Package name**: `com.example.mobile_app_flutter`
   - **SHA-1 certificate fingerprint**: Paste this exactly:
     ```
     32:86:F9:44:29:A6:37:ED:F5:6A:E2:86:9A:36:AC:26:E9:1E:D0:AE
     ```
6. Click **"CREATE"**

---

## STEP 6: Save Your Client ID

1. After clicking "CREATE", a popup will appear showing:
   - **Client ID**
   - **Client secret** (you might not need this)

2. **Copy the Client ID** - it looks like:
   ```
   1234567890-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com
   ```

3. Save it somewhere safe (notepad, text file, etc.)

---

## STEP 7: Create Backend `.env` File

1. Open File Explorer
2. Navigate to: `c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\packages\backend\`
3. Right-click in the empty area
4. Create a **New Text Document**
5. Name it: `.env` (just ".env", nothing else)
6. Open it and paste this:

```env
SUPABASE_PROJECT_ID=YOUR_SUPABASE_PROJECT_ID
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
SUPABASE_URL=YOUR_SUPABASE_URL

JWT_SECRET=your-super-secret-jwt-key-min-32-characters-long

GOOGLE_CLIENT_ID=PASTE_YOUR_CLIENT_ID_HERE

PORT=5000
NODE_ENV=development
```

Replace:
- `PASTE_YOUR_CLIENT_ID_HERE` with the Client ID from Step 6

For Supabase values, see Step 8 below.

---

## STEP 8: Get Supabase Credentials

1. Go to: https://supabase.com/dashboard
2. Log in with your account
3. Select your **WASHQUEUE** project
4. In the left sidebar, click **"Settings"**
5. Click **"API"** under Settings
6. You'll see:
   - **Project URL** → Copy this to `SUPABASE_URL` in .env
   - **Project API keys** section:
     - **anon public** → Copy to `SUPABASE_ANON_KEY`
     - **service_role** (marked as secret) → Copy to `SUPABASE_SERVICE_KEY`

Example (your values will be different):
```env
SUPABASE_URL=https://abc123def.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

7. Also from the same page, find **Project ID at the top** → Copy to `SUPABASE_PROJECT_ID`

---

## STEP 9: Final `.env` File

Your complete `.env` should look like:

```env
SUPABASE_PROJECT_ID=abc123xyz
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_URL=https://abc123xyz.supabase.co

JWT_SECRET=my-super-secret-key-that-is-very-long-and-random

GOOGLE_CLIENT_ID=1234567890-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com

PORT=5000
NODE_ENV=development
```

Save the `.env` file.

---

## STEP 10: Get Your Laptop IP Address

1. Open Command Prompt (press `Win + R`, type `cmd`)
2. Type: `ipconfig`
3. Press Enter
4. Look for **"IPv4 Address"** - it will be something like `192.168.1.100`
5. Save this number

---

## STEP 11: Update Mobile App Backend URL

1. Open: `c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\apps\mobile-app\lib\config\backend_config.dart`
2. Look for the line with `return 'http://`
3. Replace the URL with your IP address:

```dart
return 'http://192.168.1.100:5000$path';
```

(Replace `192.168.1.100` with YOUR IPv4 address from Step 10)

Save the file.

---

## STEP 12: Start the Backend

1. Open Terminal/Command Prompt
2. Navigate to backend:
```bash
cd "c:\Users\Ramsey\Desktop\CAPSTONE PRODJECT MAPPING\packages\backend"
```

3. Install dependencies:
```bash
npm install
```

4. Start the server:
```bash
npm run dev
```

You should see:
```
✓ Server running on http://localhost:5000
```

---

## STEP 13: Test on Your Phone

1. **Make sure your phone is on the SAME WiFi as your laptop**
2. Open WASHQUEUE app on your Infinix phone
3. Tap **"SIGN IN WITH GOOGLE"** button
4. Select a Google account
5. Should see sign-in dialog → app requests permission
6. Select your role (Customer or Owner)
7. Success! ✅

---

## Done! 🎉

You now have:
- ✅ Google Cloud project created
- ✅ OAuth credentials set up
- ✅ Backend configured with Google Client ID
- ✅ Mobile app pointing to your backend
- ✅ Google Sign-In working for all user types!

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| "Can't find app" error | Make sure SHA-1 is **exactly** as shown (with colons) |
| Phone can't reach backend | Phone must be on SAME WiFi as laptop, IP address must be correct |
| Backend won't start | Check if Port 5000 is already in use. Run `npm install` first |
| "Unknown Client" error | Check GOOGLE_CLIENT_ID in .env matches Google Cloud exactly |

