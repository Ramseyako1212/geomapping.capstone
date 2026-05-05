# 🔧 CARWASH MAP DEBUG GUIDE

## The Problem
Your phone can't connect to the backend API at `192.168.79.237:3001`

**Why**: Your phone is either:
1. ❌ Not on the same WiFi network as your computer
2. ❌ Has a different IP than expected (192.168.79.237)
3. ❌ Firewall is blocking port 3001
4. ❌ Backend is not running

---

## STEP 1: Verify Backend is Running

### On Your Windows PC:
```bash
cd packages/backend
npm run dev
```

**You should see**:
```
🎯 Capstone API Server running on http://[IP]:3001
Connected to Supabase: ljuiiodhdstiotthwxtn
```

---

## STEP 2: Check Your PC's Network IP

Run this in **PowerShell/Command Prompt**:
```bash
ipconfig | findstr "IPv4"
```

**Look for a WiFi adapter IP** (not 127.0.0.1):
- Starts with `192.168.` or `10.` or `172.`
- Example: `192.168.79.237`, `192.168.0.100`, etc.

**THIS IS YOUR ACTUAL PC IP** - use this in the next step.

---

## STEP 3: Connect Phone to Same WiFi

Your phone MUST be on the same WiFi network as your PC.

**iPhone**:
- Settings → WiFi → Select your WiFi network

**Android**:
- Settings → WiFi → Select your WiFi network

**Verify**: Your phone should get an IP address starting with the same prefix as your PC

---

## STEP 4: Update app with Correct IP

You have 2 options:

### Option A: Update Code (One-time)
Edit `apps/mobile-app/lib/config/backend_config.dart` line 18:

```dart
static String _currentIp = '192.168.79.237'; // Change to YOUR PC's IP
```

Example:
```dart
static String _currentIp = '192.168.0.105'; // If your PC IP is 192.168.0.105
static String _currentIp = '192.168.56.1';  // If your PC IP is 192.168.56.1
```

Then run:
```bash
flutter run
```

### Option B: Use Test Connection Screen
In the app:
1. Click "TEST BACKEND CONNECTION"
2. Enter your PC's IP address
3. App saves it automatically

---

## STEP 5: Test in App

Run the app:
```bash
cd apps/mobile-app
flutter run
```

### If carwashes appear:
✅ **SUCCESS!** You're done!

### If red warning still shows:
The red box will tell you:
- **API**: shows URL it's trying
- **Message**: describes the error
- [ ] **Firewall**: Port 3001 is open for TCP inbound connections.
- [ ] **Supabase Key**: `supabaseAnonKey` in `backend_config.dart` is NOT a placeholder.

### 🛑 Common Errors

| Error | Cause | Fix |
|-------|-------|-----|
| `Connection refused` | Backend server not running | Run `npm run dev` in `packages/backend` |
| `Network error` | Wrong IP or different WiFi | Update `_currentIp` in `backend_config.dart` |
| `Invalid Compact JWS` | Placeholder Supabase Key | Paste "anon public" key in `backend_config.dart` |
| `403 Forbidden` (Storage) | RLS policies or bad key | Check bucket policies and verify `anon` key |

---

## Common Issues & Solutions

### ❌ "Connection refused"
→ Backend not running
→ Solution: Run `npm run dev` in packages/backend

### ❌ "ERR_NAME_NOT_FOUND" or "Network error"
→ IP address is wrong
→ Solution: Check your actual PC IP with `ipconfig`

### ❌ "Timeout"
→ Phone and PC not on same network
→ Solution: Verify both connected to same WiFi

### ❌ "403 Forbidden"
→ Firewall blocking port 3001
→ Solution: Allow port 3001 in Windows Defender Firewall

---

## How to Allow Port 3001 in Firewall

### Windows Defender Firewall:
1. Search: "Windows Defender Firewall with Advanced Security"
2. Click "Inbound Rules"
3. Click "New Rule"
4. Click "Port" → "TCP" →  Port: `3001` → Allow

---

## Verify Everything Works

Once app shows carwashes:

1. ✅ **Map loads** with colored markers (teal/orange/red)
2. ✅ **Tap marker** to see shop details
3. ✅ **Tap my location button** → Blue dot appears
4. ✅ **Zoom in** to see details

---

## Still Stuck?

Check these in order:

1. **Run verification script**:
   ```bash
   cd packages/backend
   npx ts-node verify-data.ts
   ```
   Should show:
   - ✅ 5 Owner Users
   - ✅ 5 Owner Profiles
   - ✅ 5 Approved Businesses
   - ✅ 5 Shop Profiles

2. **Check API directly from phone browser**:
   - Open browser on phone
   - Go to: `http://[YOUR_PC_IP]:3001/api/maps/shops`
   - Should return JSON with shop markers

3. **Check phone logcat**:
   ```bash
   flutter logs
   ```
   Look for `[Map]` messages showing what's happening

---

## Checklist

- [ ] Backend running on PC (`npm run dev`)
- [ ] Found PC's actual WiFi IP with `ipconfig`
- [ ] Phone connected to same WiFi
- [ ] Updated app with correct IP
- [ ] Firewall allows port 3001
- [ ] Database has shops (`npx ts-node verify-data.ts`)
- [ ] API returns data (`curl http://IP:3001/api/maps/shops`)
- [ ] App shows carwashes on map

---

**The key issue**: Your phone and PC must be on the same LAN network, and the app must know your PC's correct IP address!
