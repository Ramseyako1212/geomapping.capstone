# 🔑 WASHQUEUE Authentication - Quick Reference

## Endpoints Summary

| Endpoint | Method | Auth | Purpose |
|----------|--------|------|---------|
| `/api/auth/google-login` | POST | ❌ | Login/register with Google |
| `/api/auth/email-register` | POST | ❌ | Register with email + password |
| `/api/auth/email-login` | POST | ❌ | Login with email + password |
| `/api/auth/verify-email` | POST | ❌ | Verify email with token |
| `/api/auth/resend-verification` | POST | ❌ | Resend verification email |
| `/api/auth/select-role` | POST | ✅ | Set user role + create profile |
| `/api/auth/me` | GET | ✅ | Get current user |
| `/api/auth/logout` | POST | ✅ | Logout |

## Frontend Routes

| Route | Type | Requires Auth | Purpose |
|-------|------|---------------|---------|
| `/login` | Public | ❌ | Login & register |
| `/verify-email` | Public | ❌ | Email verification |
| `/choose-role` | Protected | ✅ | Role selection |
| `/setup-profile` | Protected | ✅ (Customer) | Customer profile setup |
| `/setup-shop` | Protected | ✅ (Owner) | Shop setup |
| `/dashboard` | Protected | ✅ | Main dashboard |

## Request/Response Examples

### Email Registration
```json
// REQUEST
POST /api/auth/email-register
Content-Type: application/json

{
  "email": "john@example.com",
  "password": "Password123",
  "full_name": "John Doe"
}

// RESPONSE (201)
{
  "success": true,
  "message": "Registration successful. Please verify your email.",
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "john@example.com",
  "verification_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

### Email Login
```json
// REQUEST
POST /api/auth/email-login
Content-Type: application/json

{
  "email": "john@example.com",
  "password": "Password123"
}

// RESPONSE (200)
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "user_id": "550e8400-e29b-41d4-a716-446655440000",
    "email": "john@example.com",
    "role": "customer"
  }
}
```

### Select Role
```json
// REQUEST
POST /api/auth/select-role
Content-Type: application/json
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

{
  "role": "customer"
}

// RESPONSE (200)
{
  "success": true,
  "message": "Role selected as customer",
  "role": "customer"
}
```

## Error Responses

```json
// Invalid Credentials
{
  "error": "Invalid credentials"
}
// Status: 401

// User Already Exists
{
  "error": "Email already registered"
}
// Status: 400

// Invalid Token
{
  "error": "Invalid or expired token"
}
// Status: 401

// Missing Authorization
{
  "error": "No token provided"
}
// Status: 401
```

## Authentication Flow Diagram

```
┌─────────────────┐
│   User Visits   │
│   /login        │
└────────┬────────┘
         │
    ┌────▼─────┐
    │ Mode?     │
    └┬──────┬───┘
     │      │
  Login  Register
     │      │
  ┌──▼──┐  ┌──▼─────────────┐
  │Email│  │ Email/Password  │
  │ +   │  │ + Full Name     │
  │Pass │  │ + Confirm Pass  │
  └──┬──┘  └────────┬────────┘
     │               │
  ┌──▼─────┐  ┌─────▼──────────┐
  │  POST   │  │  POST           │
  │  /login │  │ /email-register │
  └──┬──────┘  └────────┬────────┘
     │                  │
     │          ┌───────▼────────┐
     │          │ Redirect to:   │
     │          │ /verify-email  │
     │          └────────┬───────┘
     │                   │
     │          ┌────────▼─────┐
     │          │ Verify Email   │
     │          │ (JWT token)    │
     │          └────────┬──────┘
     │                   │
     └─────────┬─────────┘
               │
         ┌─────▼──────────┐
         │ /choose-role   │
         │ (Select role)  │
         └─────┬──────────┘
               │
          ┌────▼─────┐
          │ Role?     │
          └┬──────┬───┘
           │      │
       Customer Owner
           │      │
    ┌──────▼─┐ ┌─▼──────────┐
    │Redirect│ │  Redirect   │
    │  to    │ │    to       │
    │/setup- │ │ /shop-setup │
    │profile │ │             │
    └────────┘ └─────────────┘
```

## Database Constraint

```sql
-- Ensures proper auth method for each role:
CONSTRAINT auth_check CHECK (
  (role = 'admin' AND password_hash IS NOT NULL AND google_id IS NULL)
  OR (role IN ('customer', 'owner') AND google_id IS NOT NULL AND password_hash IS NULL)
  OR (role IN ('customer', 'owner') AND password_hash IS NOT NULL AND google_id IS NULL)
)
```

**Meaning:**
- ✅ Admins: Must use password_hash, NO google_id
- ✅ Customers: Can use google_id OR password_hash (not both)
- ✅ Owners: Can use google_id OR password_hash (not both)

## Token Details

### JWT Payload
```json
{
  "user_id": "550e8400-e29b-41d4-a716-446655440000",
  "email": "john@example.com",
  "role": "customer",
  "iat": 1645123456,
  "exp": 1645728256  // 7 days
}
```

### Token Locations
- ✅ Response: `Authorization` header as `Bearer {token}`
- ✅ Storage (Frontend): `localStorage.auth_token`
- ✅ Sending: `Authorization: Bearer {token}` header

### Verification Token
```json
{
  "email": "john@example.com",
  "type": "email_verification",
  "iat": 1645123456,
  "exp": 1645209856  // 24 hours
}
```

## Password Requirements

- Minimum 6 characters
- No special requirements (can customize)
- Hashed with bcrypt (10 salt rounds)

## User Roles

```
┌────────────────────────────────────────┐
│ Customer (customer)                    │
├────────────────────────────────────────┤
│ • Search for car washes                │
│ • Book appointments                    │
│ • Track queue position                 │
│ • Earn loyalty rewards                 │
│ • View feedback/reviews                │
└────────────────────────────────────────┘

┌────────────────────────────────────────┐
│ Shop Owner (owner)                     │
├────────────────────────────────────────┤
│ • Manage shop queue                    │
│ • Accept appointments                  │
│ • View analytics                       │
│ • Manage services                      │
│ • Handle customer feedback             │
│ • Pending approval until admin approves│
└────────────────────────────────────────┘

┌────────────────────────────────────────┐
│ Admin (admin)                          │
├────────────────────────────────────────┤
│ • Approve shop registrations           │
│ • Manage users                         │
│ • View system analytics                │
│ • System administration                │
└────────────────────────────────────────┘
```

## File Locations

```
Backend Auth Files:
  packages/backend/src/
    ├── index.ts (Express server - 40 lines)
    ├── config/supabase.ts (Supabase client - 15 lines)
    ├── utils/auth.ts (JWT/bcrypt helpers - 50 lines)
    ├── middleware/auth.ts (Route protection - 45 lines)
    └── routes/auth.ts (8 endpoints - 400 lines)

Frontend Auth Files:
  apps/owner-web/src/
    ├── app/
    │   ├── (auth)/
    │   │   ├── login/page.tsx (300 lines)
    │   │   ├── verify-email/page.tsx (250 lines)
    │   │   ├── choose-role/page.tsx (300 lines)
    │   │   └── setup-profile/page.tsx (250 lines)
    │   └── contexts/
    │       └── AuthContext.tsx (350 lines - updated)
    ├── lib/supabase.ts (15 lines)
    └── middleware.ts (60 lines)

Configuration:
  ├── apps/owner-web/.env.local (9 variables)
  ├── packages/backend/.env.local (8 variables)
  ├── packages/backend/package.json (updated)
  └── packages/backend/tsconfig.json (updated)
```

## Testing Commands

```bash
# Test email registration
curl -X POST http://localhost:3001/api/auth/email-register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Pass123","full_name":"Test User"}'

# Test email login
curl -X POST http://localhost:3001/api/auth/email-login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"Pass123"}'

# Test get user (need token from login)
curl -X GET http://localhost:3001/api/auth/me \
  -H "Authorization: Bearer YOUR_TOKEN_HERE"

# Test role selection
curl -X POST http://localhost:3001/api/auth/select-role \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN_HERE" \
  -d '{"role":"customer"}'
```

## Debugging Tips

1. **Check Backend Logs**
   ```bash
   # Terminal running backend
   # Look for error messages
   ```

2. **Browser DevTools**
   - F12 → Network tab → See API calls
   - F12 → Application → Local Storage → Check tokens
   - F12 → Console → Check JavaScript errors

3. **Database Queries**
   ```sql
   -- Check if user was created
   SELECT * FROM users WHERE email = 'test@example.com';

   -- Check user profile
   SELECT * FROM customer_profile WHERE user_id = 'UUID';

   -- Check role
   SELECT email, role FROM users WHERE email = 'test@example.com';
   ```

4. **Token Verification**
   - Visit jwt.io
   - Paste your token
   - Check payload and expiration

## Common Issues & Fixes

| Issue | Cause | Fix |
|-------|-------|-----|
| CORS error | Backend not communicating | Start backend, check CORS config |
| "No token provided" | Not authenticated | Login first, check localStorage |
| "Email already registered" | Duplicate email | Use different email |
| "Invalid credentials" | Wrong password | Check password spelling |
| "Verification failed" | Invalid/expired token | Resend verification email |
| ".env not loaded" | Missing .env.local | Create .env.local with required vars |

## Success Indicators

✅ User can register with email
✅ Verification email token received
✅ Email verification redirects to role selection
✅ Role selection creates profile
✅ Customer profile setup saves data
✅ Can login with email/password
✅ Dashboard accessible after login
✅ Logout clears token and redirects
✅ Protected routes require authentication

---

**See AUTHENTICATION_SETUP.md for detailed testing procedures!**
