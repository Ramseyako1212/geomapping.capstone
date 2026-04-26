import { NextRequest, NextResponse } from 'next/server';

// Routes that are accessible to everyone (no authentication required)
const PUBLIC_ROUTES = [
  '/',
  '/welcome',
  '/login',
  '/register',
  '/verify-email',
];

// Routes that require authentication but no specific role
const AUTH_REQUIRED_ROUTES = [
  '/choose-role',
  '/setup-profile',
  '/setup-shop',
  '/dashboard',
  '/owner-dashboard',
  '/customer-dashboard',
  '/pending-approval',
  '/approval-success',
  '/approval-rejected',
];

// Routes that require specific roles
const ROLE_PROTECTED_ROUTES: Record<string, string[]> = {
  '/setup-profile': ['customer'], // Customers only
  '/customer-dashboard': ['customer'], // Customers only
  '/setup-shop': ['owner'], // Owners only
  '/shop-setup': ['owner'], // Owners only
  '/owner-dashboard': ['owner'], // Owners only
};

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Skip middleware for API routes and static files
  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/public') ||
    pathname.match(/\.(jpg|jpeg|png|gif|svg|ico|webp)$/)
  ) {
    return NextResponse.next();
  }

  // Get token from cookies or localStorage (via headers)
  const token = request.cookies.get('auth_token')?.value;
  const userCookie = request.cookies.get('user')?.value;

  // Parse user from cookie if exists
  let user: any = null;
  if (userCookie) {
    try {
      user = JSON.parse(userCookie);
    } catch (e) {
      // Invalid user cookie, continue
    }
  }

  // Allow public routes
  if (PUBLIC_ROUTES.includes(pathname)) {
    // If already logged in and visiting login/register, redirect based on role
    if (token && user && (pathname === '/login' || pathname === '/register')) {
      if (!user.role) return NextResponse.redirect(new URL('/choose-role', request.url));
      const redirectPath = user.role === 'owner' ? '/owner-dashboard' : '/customer-dashboard';
      return NextResponse.redirect(new URL(redirectPath, request.url));
    }
    return NextResponse.next();
  }

  // Check if route requires authentication
  const requiresAuth = AUTH_REQUIRED_ROUTES.some(route => pathname.startsWith(route));

  if (requiresAuth) {
    // Redirect to login if not authenticated
    if (!token || !user) {
      return NextResponse.redirect(new URL('/login', request.url));
    }

    // Redirect /dashboard to the specific dashboard based on role
    if (pathname === '/dashboard') {
      const target = user.role === 'owner' ? '/owner-dashboard' : '/customer-dashboard';
      return NextResponse.redirect(new URL(target, request.url));
    }

    // Handle /dashboard subpaths
    if (pathname.startsWith('/dashboard/')) {
      const subpath = pathname.substring(11);
      const targetBase = user.role === 'owner' ? '/owner-dashboard' : '/customer-dashboard';
      return NextResponse.redirect(new URL(`${targetBase}/${subpath}`, request.url));
    }

    // Check for role-specific routes
    const roleRoute = Object.entries(ROLE_PROTECTED_ROUTES).find(([route]) =>
      pathname.startsWith(route)
    );

    if (roleRoute) {
      const [route, allowedRoles] = roleRoute;
      if (!allowedRoles.includes(user.role)) {
        // Redirect to their respective dashboard if they don't have permission for this route
        const target = user.role === 'owner' ? '/owner-dashboard' : '/customer-dashboard';
        return NextResponse.redirect(new URL(target, request.url));
      }
    }

    // For choose-role, redirect to dashboard if role already selected
    if (pathname === '/choose-role' && user.role) {
      const target = user.role === 'owner' ? '/owner-dashboard' : '/customer-dashboard';
      return NextResponse.redirect(new URL(target, request.url));
    }

    // For setup-profile, redirect to dashboard if not a customer
    if (pathname === '/setup-profile' && user.role !== 'customer') {
      return NextResponse.redirect(new URL('/owner-dashboard', request.url));
    }

    // For setup-shop, redirect if not an owner
    if ((pathname === '/setup-shop' || pathname === '/shop-setup') && user.role !== 'owner') {
      return NextResponse.redirect(new URL('/customer-dashboard', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public (public files)
     */
    '/((?!_next/static|_next/image|favicon.ico|public).*)',
  ],
};
