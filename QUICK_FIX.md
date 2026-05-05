# 🚀 CARWASH MAP - FINAL DEBUGGING SUMMARY

## What We Found

✅ **Backend**: Working perfectly, returning 5 carwash shops
✅ **Database**: Has 5 approved shops in Negros
✅ **API**: Responding correctly to `/maps/shops` requests
❌ **Phone Connection**: Cannot reach backend - **MAIN PROBLEM**

---

## The Core Issue

Your **phone cannot connect to your PC** because:
- Phone doesn't know your PC's actual WiFi IP address
- OR phone is on different WiFi network than PC
- OR Windows Firewall blocking port 3001

---

## FIX (3 Simple Steps)

### Step 1: Find Your PC's WiFi IP
Open Command Prompt and run:
```bash
ipconfig | findstr IPv4
```

Look for an IP like: `192.168.0.XXX`, `192.168.1.XXX`, `10.X.X.XXX`
**EXAMPLE OUTPUT**:
```
IPv4 Address. . . . . . . . . . . : 192.168.56.1
IPv4 Address. . . . . . . . . . . : 192.168.79.237    <-- WiFi IP (this one!)
```

### Step 2: Update Mobile App
Edit this file: `apps/mobile-app/lib/config/backend_config.dart`

**Line 18** - change the IP to YOUR actual PC IP:
```dart
// BEFORE:
static String _currentIp = '192.168.79.237';

// AFTER (use YOUR IP from Step 1):
static String _currentIp = '192.168.56.1';  // or whatever YOUR PC IP is
```

### Step 3: Test
1. Connect phone to **SAME WiFi** as your PC
2. Run backend: `cd packages/backend && npm run dev`
3. Run app: `cd apps/mobile-app && flutter run`
4. Go to "Explore" tab
5. **Should see carwashes!** ✅

---

## If You Don't See Carwashes

### The app now shows a RED DEBUG BOX explaining why. Look for:

1. **"API: http://192.168.X.X:3001/api/maps/shops"**
   - Is this IP correct?
   - If not, go back to Step 2 and update it

2. **Error messages like:**
   - ❌ "Connection refused" → Backend not running (`npm run dev`)
   - ❌ "Network error" → Wrong IP or different WiFi network
   - ❌ "Timeout" → Firewall blocking port 3001

---

## Firewall Fix (If Needed)

If you get "Network error" after correct IP:

1. Search: "Windows Defender Firewall with Advanced Security"
2. Click: "Inbound Rules"
3. Click: "New Rule"
4. Select: "Port"
5. Enter: **TCP port 3001**
6. Allow the rule

---

## Verify Backend is Running

```bash
netstat -ano | findstr :3001
```

Should show:
```
TCP    0.0.0.0:3001    0.0.0.0:0    LISTENING    XXXX
```

---

## Final Checklist

- [ ] Ran `ipconfig` to find WiFi IP
- [ ] Updated `backend_config.dart` with correct IP
- [ ] Phone connected to same WiFi as PC
- [ ] Backend running (`npm run dev`)
- [ ] Firewall allows port 3001
- [ ] Fixed "Invalid Compact JWS" error (See below)
- [ ] ADB Device Authorized (Check phone screen!)
- [ ] Google Sign-In Working (Check firewall!)

---

## 🔑 Fix: "Cannot connect to server" (Google Sign-In)

If Google Sign-In says "Cannot connect to server":

1. **Keep Backend Running**: Do **NOT** stop the `npm run dev` terminal. It must stay open while you use the app.
2. **Open Firewall Port**: Run this command in **PowerShell (Admin)** to let your phone talk to your PC:
   ```powershell
   New-NetFirewallRule -DisplayName "Allow Capstone Backend" -Direction Inbound -LocalPort 3001 -Protocol TCP -Action Allow
   ```
3. **Verify IP**: Make sure your phone is on the SAME WiFi as your PC and your IP in `backend_config.dart` is still **192.168.79.237**.

---

## 📱 Fix: "device unauthorized" (ADB Error)

If you see `adb.exe: device unauthorized` when running the app:

1. **Check your Phone**: Look for a popup saying **"Allow USB Debugging?"**.
2. **Check "Always allow"**: Tick the box and tap **OK**.
3. **If no popup**: 
   - Unplug the USB cable and plug it back in.
   - Go to **Settings > Developer Options**.
   - Tap **"Revoke USB debugging authorizations"** and try again.
4. **Reset ADB**: Run this in your terminal:
   ```powershell
   adb kill-server
   adb devices
   ```

---

## 🌐 Fix: "Software caused connection abort"

If you see this error in the logs:

1. **Check Backend**: Is `npm run dev` still running in the other terminal?
2. **Check WiFi**: Is your phone still on the same WiFi as your PC?
3. **Check Firewall**: Ensure port **3001** is allowed (See STEP 11 above).
4. **Restart Backend**: Stop the backend (Ctrl+C) and run `npm run dev` again.

---

## 🔑 Fix: "Invalid Compact JWS" (Shop Registration)

If you see this error when uploading photos:

1. **Go to**: [Supabase Dashboard](https://supabase.com/dashboard)
2. **Project**: Select your project
3. **Settings**: Click the Gear icon (bottom left)
4. **API**: Click "API"
5. **Key**: Find **"anon public"** (under Project API keys)
6. **Update**: Open `apps/mobile-app/lib/config/backend_config.dart`
7. **Paste**: Replace `PASTE_YOUR_SUPABASE_ANON_KEY_HERE` with your actual key.

```dart
// lib/config/backend_config.dart
static const String supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'; 
```

---

## New Features Added This Session

1. **Debug Red Box** - Shows API URL and error messages in map
2. **Detailed Logging** - Check `flutter logs` for `[Map]` messages
3. **Test Data** - Database already has 5 sample carwashes
4. **Better Error Messages** - Tells you exactly what's wrong

---

## What's Working

✅ Database has carwashes
✅ API returns them
✅ App gets location (when GPS enabled)
✅ Map renders correctly
✅ Everything else in place!

**Just need the right IP for your network!**
