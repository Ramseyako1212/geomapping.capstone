# Google Cloud OAuth Setup - VISUAL STEP BY STEP

## Your SHA-1 (You Already Have This)
```
32:86:F9:44:29:A6:37:ED:F5:6A:E2:86:9A:36:AC:26:E9:1E:D0:AE
```

---

# STEP 1: Go to Google Cloud Console

## What to Do:
1. Open your browser (Chrome, Firefox, Edge, etc.)
2. Type this in the address bar:
   ```
   https://console.cloud.google.com/
   ```
3. Press Enter

## What You Should See:
- **Top Left**: Google Cloud logo
- **Top Right**: Your Google account profile icon
- **Center**: A blue "Select a Project" dropdown
- **Left Sidebar**: Menu with options like "APIs & Services"

### If You See a Login Page:
- Click your Google account email
- OR click "Sign in with Google"
- Enter your email and password

## Expected Screen After Login:
```
┌─────────────────────────────────────┐
│ Google Cloud     [🔍 Search]  [👤] │
├─────────┬───────────────────────────┤
│ Home    │  "Select a Project" (blue)│
│ Docs    │                           │
│ etc.    │  [+ NEW PROJECT]          │
└─────────┴───────────────────────────┘
```

✅ **Success**: You're logged into Google Cloud

---

# STEP 2: Create New Project "WASHQUEUE"

## What to Do:

### Option A: Using the "Select a Project" Button
1. Click the blue **"Select a Project"** button at the top center
2. A popup will appear
3. Click the **"NEW PROJECT"** button (usually at the top right of popup)

### Option B: Using the Search Bar
1. Click the **search bar** at the top
2. Type: `create project`
3. Click the suggestion that appears

## Fill in the Form:

You'll see a form that looks like:
```
┌──────────────────────────────────────┐
│ Project Details                      │
├──────────────────────────────────────┤
│                                      │
│ Project name: [_____________]        │
│                                      │
│ (blank line) - Organization         │
│ (leave blank is OK)                 │
│                                      │
│              [CANCEL]  [CREATE]     │
└──────────────────────────────────────┘
```

### Fill In:
- **Project name field**: Type exactly: `WASHQUEUE`
- **Organization**: Leave blank (just skip)

### Click:
- Click the blue **"CREATE"** button

## What Happens Next:
- You'll see a spinning circle/loading animation
- Wait 1-2 minutes
- You should see a notification: "Project created successfully" (green banner at top)

## After Creation:
- Top left will show **"WASHQUEUE"** instead of "My First Project"

✅ **Success**: WASHQUEUE project is created

---

# STEP 3: Enable Google+ API

## What to Do:

### Step 3A: Go to APIs & Services
1. On the **left sidebar**, look for **"APIs & Services"**
2. Click it

### Step 3B: Search for Google+ API
1. You'll see a **search bar** at the top of the page
2. Click in the search box
3. Type: `Google+ API` (or just `Google Plus`)
4. Press Enter

## What You Should See:

A list of API results. Find:
```
┌─────────────────────────────────┐
│ Google+ API                     │
│ (Shows in blue/link format)     │
└─────────────────────────────────┘
```

Click on **"Google+ API"** from this list

## The API Details Page:

You'll see a page with:
- Large blue **"ENABLE"** button in the center
- Description of Google+ API below

### Click:
- Click the blue **"ENABLE"** button

## After Clicking Enable:

You should see:
- Button changes to **"MANAGE"** (gray button)
- A green notification: **"API enabled"** appears at the top

✅ **Success**: Google+ API is enabled

---

# STEP 4: Set Up OAuth Consent Screen

## What to Do:

### Step 4A: Go to OAuth Consent Screen
1. On the **left sidebar**, click **"APIs & Services"**
2. Then click **"OAuth consent screen"** (should appear in the menu)

## What You Should See:

A page with two options:
```
┌──────────────┬──────────────┐
│  Internal    │   External   │
│  (for apps   │   (for any   │
│   inside    │    Google user)
│  your org)   │               │
└──────────────┴──────────────┘
```

### Click:
- Click **"External"** (the right option) - this allows any Google user
- Then click **"CREATE"**

## Fill in OAuth Consent Form:

You'll see a form with fields:

```
┌───────────────────────────────┐
│ OAuth Consent Screen          │
├───────────────────────────────┤
│                               │
│ App name*         [WASHQUEUE] │
│                               │
│ User support email* [________]│
│ (put your email)              │
│                               │
│ Developer contact info        │
│ Email: [________________]     │
│        (put your email)       │
│                               │
│        [SAVE AND CONTINUE]   │
└───────────────────────────────┘
```

### Fill In Each Field:

1. **App name**: Type `WASHQUEUE`
2. **User support email**: Paste your email (e.g., ramsey@gmail.com)
3. **Developer contact email**: Paste your email again

### Click:
- Click blue **"SAVE AND CONTINUE"** button

## Next Screen: Scopes

You'll see a "Scopes" screen with a table of permissions.
- **Just click "SAVE AND CONTINUE"** without changing anything (default is fine)

## Next Screen: Test users (Summary)

You'll see a summary screen.
- **Just click "BACK TO DASHBOARD"** (blue button at bottom)

✅ **Success**: OAuth consent screen is set up

---

# STEP 5: Create Android OAuth Credentials

## What to Do:

### Step 5A: Go to Credentials
1. On the **left sidebar**, click **"APIs & Services"**
2. Then click **"Credentials"** (should be visible in the menu)

## What You Should See:

A page with a button at the top:
```
┌──────────────────────────────┐
│ Credentials                  │
├──────────────────────────────┤
│ [+ CREATE CREDENTIALS] [↓]   │
│                              │
│ (list of credentials below)  │
└──────────────────────────────┘
```

### Click:
- Click the **"+ CREATE CREDENTIALS"** button
- A dropdown menu will appear

## Select OAuth Client ID:

The dropdown will show options:
```
- API Key
- OAuth client ID
- Service account
- etc.
```

### Click:
- Click **"OAuth client ID"**

## Select Application Type:

A dialog will appear asking "Application type":
```
┌─────────────────────────┐
│ Application type        │
├─────────────────────────┤
│ ⭕ Android             │
│ ○ iOS                  │
│ ○ Web                  │
│ ○ Desktop              │
│ ○ Chrome App           │
└─────────────────────────┘
```

### Click:
- Click the circle next to **"Android"**

## Fill in Android Form:

You'll see a form:
```
┌──────────────────────────────────┐
│ Create OAuth 2.0 Client ID       │
├──────────────────────────────────┤
│                                  │
│ Package name*                    │
│ [com.example.mobile_app_flutter]│
│                                  │
│ SHA-1 certificate fingerprint*   │
│ [_______________________________]│
│                                  │
│        [CANCEL]    [CREATE]     │
└──────────────────────────────────┘
```

### Fill In:

1. **Package name**:
   - Clear the field if it has text
   - Type exactly: `com.example.mobile_app_flutter`

2. **SHA-1 certificate fingerprint**:
   - Click in the field
   - Paste exactly:
     ```
     32:86:F9:44:29:A6:37:ED:F5:6A:E2:86:9A:36:AC:26:E9:1E:D0:AE
     ```
   - (Make sure you include all the colons `:`)

### Click:
- Click the blue **"CREATE"** button

✅ **Success**: Android credentials are created

---

# STEP 6: Save Your Client ID

## What You Should See:

After clicking "CREATE", a **green popup** will appear with:
```
┌──────────────────────────────────┐
│ OAuth 2.0 Client Created         │
├──────────────────────────────────┤
│ Client ID:                       │
│ 1234567890-abcdefg...@apps.     │
│ googleusercontent.com            │
│                                  │
│ Client secret:                   │
│ GOCSPX-xxxxxxxx                 │
│                                  │
│ (Don't share your Client secret) │
├──────────────────────────────────┤
│              [OK]                │
└──────────────────────────────────┘
```

## What to Do:

1. **Find the Client ID** (the long text that ends with `.apps.googleusercontent.com`)
2. **Copy it**:
   - Triple-click to select all text
   - Press Ctrl+C to copy
3. **Save it somewhere safe** (notepad, text file, document, etc.)
   - You'll need it for the backend `.env` file

### Example Client ID:
```
1234567890-abcdefghijklmnopqrstuvwxyz.apps.googleusercontent.com
```

## Click:
- Click **"OK"** button to close the popup

✅ **Success**: You have your Client ID saved!

---

# Summary: What You Now Have

After completing all 6 steps, you should have:

✅ **WASHQUEUE** project in Google Cloud
✅ **Google+ API** enabled
✅ **OAuth consent screen** configured
✅ **Android OAuth credentials** created
✅ **Client ID** saved (looks like: `xxxxx-xxxxxxx.apps.googleusercontent.com`)

---

# Next Step:

Go to the `.env` setup guide and add your Client ID!

---

# Troubleshooting

| Problem | What to Do |
|---------|-----------|
| "Can't find the search bar" | Look at the **top center** of the page |
| "Android option not showing" | Scroll down in the Application type list |
| "SHA-1 has an error" | Make sure it has ALL the colons (`:`) - copy/paste carefully |
| "Can't find the popup with Client ID" | Check if a new tab opened - switch to it |
| "Google+ API won't enable" | Sometimes takes 30 seconds. Click ENABLE again |
| "Project creation stuck" | Wait 2-3 minutes. Refresh page if needed |

