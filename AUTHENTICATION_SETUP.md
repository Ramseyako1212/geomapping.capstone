# WASHQUEUE Authentication System - Setup & Testing Guide

## ✅ What Has Been Implemented

### Backend (packages/backend/)
- ✅ Express.js server with CORS and middleware
- ✅ Supabase client configuration
- ✅ 8 authentication API endpoints:
  - `POST /api/auth/google-login` - Google OAuth sign-in/registration
  - `POST /api/auth/email-register` - Email/password registration
  - `POST /api/auth/email-login` - Email/password login
  - `POST /api/auth/verify-email` - Email verification with token
  - `POST /api/auth/resend-verification` - Resend verification email
  - `POST /api/auth/select-role` - Set user role & create profile
  - `GET /api/auth/me` - Get authenticated user
  - `POST /api/auth/logout` - Logout endpoint
- ✅ JWT token generation & verification
- ✅ Password hashing with bcrypt
- ✅ Auth middleware for route protection
- ✅ Role-based access control

### Frontend (apps/owner-web/)
- ✅ Enhanced AuthContext with real API integration
- ✅ 4 new authentication pages:
  - `/login` - Combined Google OAuth + Email/Password form
  - `/verify-email` - Email verification with resend capability
  - `/choose-role` - Customer vs Shop Owner selection
  - `/setup-profile` - Customer profile setup form
- ✅ Route protection middleware
- ✅ Environment variable configuration
- ✅ Error handling with toast notifications
- ✅ Loading states and user feedback

---

## 🚀 Quick Start

### 1. Install Dependencies

**Backend:**
```bash
cd packages/backend
npm install
```

**Frontend:**
```bash
cd apps/owner-web
npm install
# Add Google OAuth library (optional for real OAuth)
npm install @react-oauth/google
```

### 2. Configure Environment Variables

**Backend (.env.local) - packages/backend/.env.local:**
```
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=your-service-key-here

# JWT
JWT_SECRET=your-secret-key-change-in-production

# Server
PORT=3001
FRONTEND_URL=http://localhost:3000
NODE_ENV=development

# Email (optional, for production)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASSWORD=your-app-password
```

**Frontend (.env.local) - apps/owner-web/.env.local:**
```
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here

# Google OAuth (optional, for real OAuth)
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
NEXT_PUBLIC_GOOGLE_REDIRECT_URI=http://localhost:3000/auth/callback

# API
NEXT_PUBLIC_API_URL=http://localhost:3001/api
```

### 3. Start the Servers

**Terminal 1: Backend**
```bash
cd packages/backend
npm run dev
# Output: 🚀 Server is running on http://localhost:3001
```

**Terminal 2: Frontend**
```bash
cd apps/owner-web
npm run dev
# Output: ▲ Next.js development server running
```

---

## 🧪 Testing the Authentication Flow

### Test 1: Email Registration + Verification

**Steps:**
1. Navigate to `http://localhost:3000/login`
2. Click "Create an account" link
3. Fill in:
   - Full Name: `John Doe`
   - Email: `john@example.com`
   - Password: `Password123`
   - Confirm Password: `Password123`
4. Click "Create Account"
5. You should be redirected to `/verify-email`
6. Copy the verification token from the backend console or response
7. Paste it in the verification code field
8. Click "Verify Email"
9. You should be redirected to `/choose-role`

**Expected Database Changes:**
- ✅ New user created in `users` table with `password_hash` (no `google_id`)
- ✅ User has role `customer` (default)
- ✅ Tokens are stored in localStorage

---

### Test 2: Google OAuth Login

**Steps:**
1. Navigate to `http://localhost:3000/login`
2. Enter email: `jane@example.com`
3. Click "Sign in with Google" button
4. In real setup, Google OAuth popup will appear
5. For testing, the backend will create a mock user
6. You should be redirected to `/choose-role`

**Expected Database Changes:**
- ✅ New user created in `users` table with `google_id` (no `password_hash`)
- ✅ JWT token generated and stored in localStorage

---

### Test 3: Role Selection

**Steps:**
1. After login/registration, you're at `/choose-role`
2. Click "I'm Looking for a Car Wash" (Customer)
3. Click "Continue"
4. You should be redirected to `/setup-profile` (for customers)

**Alternative:**
1. Click "I Operate a Car Wash" (Shop Owner)
2. You should be redirected to `/shop-setup`

**Expected Database Changes:**
- ✅ User's role updated in `users` table
- ✅ `customer_profile` or `owner_profile` created with 1:1 relationship to user

---

### Test 4: Customer Profile Setup

**Steps:**
1. After selecting "Customer" role, you're at `/setup-profile`
2. Fill in:
   - Full Name: `Jane Doe`
   - Contact Number: `+63 912 345 6789`
   - Profile Picture: (optional) Upload an image
3. Click "Continue to Dashboard"
4. You should be redirected to `/dashboard`

**Alternative:**
1. Click "Skip for Now"
2. You should be redirected to `/dashboard` immediately

---

### Test 5: Email Login

**Steps:**
1. Navigate to `http://localhost:3000/login`
2. Enter email: `john@example.com` (from Test 1)
3. Enter password: `Password123`
4. Click "Sign In"
5. You should be logged in and redirected to `/dashboard`

**Expected Result:**
- ✅ User authenticated with JWT token
- ✅ Token stored in localStorage
- ✅ User object stored with all profile information

---

### Test 6: Route Protection

**Steps:**
1. Open browser DevTools → Application → Local Storage
2. Delete the `auth_token` and `user` entries
3. Try to navigate to:
   - `http://localhost:3000/choose-role` → Should redirect to `/login`
   - `http://localhost:3000/setup-profile` → Should redirect to `/login`
   - `http://localhost:3000/dashboard` → Should redirect to `/login`

**Expected Result:**
- ✅ Unauthenticated users cannot access protected routes
- ✅ Middleware automatically redirects to login

---

### Test 7: Wrong Role Access

**Steps:**
1. Login as a customer (role: `customer`)
2. Try to access `/shop-setup` (owner only)
3. Try to access `/setup-profile` as an owner

**Expected Result:**
- ✅ Customer redirected to `/dashboard` when accessing owner routes
- ✅ Owner redirected to `/dashboard` when accessing customer routes

---

## 📊 API Testing with cURL

### Register with Email
```bash
curl -X POST http://localhost:3001/api/auth/email-register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Password123",
    "full_name": "Test User"
  }'
```

**Expected Response:**
```json
{
  "success": true,
  "message": "Registration successful. Please verify your email.",
  "user_id": "uuid-here",
  "email": "test@example.com",
  "verification_token": "jwt-token-here"
}
```

### Verify Email
```bash
curl -X POST http://localhost:3001/api/auth/verify-email \
  -H "Content-Type: application/json" \
  -d '{
    "token": "verification-jwt-token"
  }'
```

### Login with Email
```bash
curl -X POST http://localhost:3001/api/auth/email-login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Password123"
  }'
```

**Expected Response:**
```json
{
  "success": true,
  "token": "jwt-auth-token",
  "user": {
    "user_id": "uuid-here",
    "email": "test@example.com",
    "role": "customer"
  }
}
```

### Select Role
```bash
curl -X POST http://localhost:3001/api/auth/select-role \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer jwt-auth-token" \
  -d '{
    "role": "customer"
  }'
```

### Get Current User
```bash
curl -X GET http://localhost:3001/api/auth/me \
  -H "Authorization: Bearer jwt-auth-token"
```

---

## 🔍 Database Schema Changes

### Users Table
```sql
-- Unified users table with auth constraints
CREATE TABLE users (
  user_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE NOT NULL,
  google_id TEXT UNIQUE,           -- For OAuth users
  role TEXT NOT NULL CHECK (role IN ('customer', 'owner', 'admin')),
  password_hash TEXT,               -- For email/password users (bcrypt)
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  CONSTRAINT auth_check CHECK (
    (role = 'admin' AND password_hash IS NOT NULL AND google_id IS NULL)
    OR (role IN ('customer', 'owner') AND google_id IS NOT NULL AND password_hash IS NULL)
    OR (role IN ('customer', 'owner') AND password_hash IS NOT NULL AND google_id IS NULL)
  )
);
```

### Customer Profile
```sql
CREATE TABLE customer_profile (
  customer_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(user_id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  contact_number TEXT,
  profile_image_url TEXT,
  date_registered TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

### Owner Profile
```sql
CREATE TABLE owner_profile (
  owner_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(user_id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  contact_number TEXT,
  government_id_type TEXT,
  government_id_number TEXT,
  registration_status TEXT DEFAULT 'pending',
  date_registered TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

---

## 📋 Checklist for Production Deployment

- [ ] Set up real Supabase project and credentials
- [ ] Configure Google OAuth credentials in Google Console
- [ ] Install `@react-oauth/google` package for real Google login
- [ ] Set up email sending (Nodemailer or email service)
- [ ] Update environment variables with production values
- [ ] Enable HTTPS for OAuth redirect
- [ ] Test with real Supabase database
- [ ] Set up JWT_SECRET as environment variable (not in code)
- [ ] Configure email templates for verification emails
- [ ] Test all authentication flows end-to-end
- [ ] Set up error monitoring (Sentry, etc.)
- [ ] Create password reset functionality (out of scope for current implementation)

---

## 🐛 Troubleshooting

### Issue: "Cannot find module '@supabase/supabase-js'"
**Solution:** Install dependencies in backend
```bash
cd packages/backend && npm install
```

### Issue: "NEXT_PUBLIC_API_URL is not configured"
**Solution:** Add to `.env.local` in apps/owner-web
```
NEXT_PUBLIC_API_URL=http://localhost:3001/api
```

### Issue: CORS error when calling API
**Solution:** Ensure backend is running and CORS is configured correctly
```bash
# Backend should log: 🚀 Server is running on http://localhost:3001
```

### Issue: "Email already registered" error
**Solution:** Use a different email address, or delete the user from the database

### Issue: Verification token expired
**Solution:** Use the resend verification button (60 second cooldown)

---

## 📚 File Structure

```
apps/owner-web/
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx              # Combined login/register
│   │   │   ├── verify-email/page.tsx       # Email verification
│   │   │   ├── choose-role/page.tsx        # Role selection
│   │   │   └── setup-profile/page.tsx      # Customer profile setup
│   │   ├── contexts/
│   │   │   └── AuthContext.tsx             # Updated with API integration
│   │   └── ...
│   ├── lib/
│   │   └── supabase.ts                     # Supabase client
│   └── middleware.ts                        # Route protection
├── .env.local                               # Environment variables
└── ...

packages/backend/
├── src/
│   ├── config/
│   │   └── supabase.ts                     # Supabase admin client
│   ├── utils/
│   │   └── auth.ts                         # JWT, bcrypt utilities
│   ├── middleware/
│   │   └── auth.ts                         # Auth middleware
│   ├── routes/
│   │   └── auth.ts                         # Auth endpoints (8 endpoints)
│   └── index.ts                            # Express server entry
├── .env.local                              # Backend environment
├── package.json                            # Dependencies
└── tsconfig.json                           # TypeScript config
```

---

## ✨ Key Features

✅ **Google OAuth** - Sign up/login with Google (requires configuration)
✅ **Email/Password** - Traditional email registration + password login
✅ **Email Verification** - Token-based email verification with resend
✅ **Role Selection** - Choose between Customer and Shop Owner
✅ **Profile Setup** - Customer profile completion with optional image upload
✅ **JWT Authentication** - Secure token-based authentication
✅ **Route Protection** - Middleware-based access control
✅ **Role-Based Access** - Different pages for different roles
✅ **Error Handling** - User-friendly error messages
✅ **Loading States** - Proper loading indicators during async operations
✅ **Token Persistence** - Tokens persist across page reloads
✅ **Database Constraints** - Auth constraints at database level

---

## 🎯 Next Steps

1. **Set up real Supabase credentials** - Get your Supabase URL and keys
2. **Test email registration flow** - Register and verify an email
3. **Test Google OAuth** - Set up Google Console credentials
4. **Deploy to production** - Follow production checklist above
5. **Monitor authentication** - Set up error tracking and logging

---

## 📞 Support

For issues or questions:
- Check the troubleshooting section above
- Review API responses in browser DevTools Network tab
- Check backend console for error logs
- Verify environment variables are correctly set

Happy coding! 🚀
