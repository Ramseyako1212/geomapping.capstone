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
  '/pending-approval',
  '/approval-success',
  '/approval-rejected',
];

// Routes that require specific roles
const ROLE_PROTECTED_ROUTES: Record<string, string[]> = {
  '/setup-profile': ['customer'], // Customers only
  '/setup-shop': ['owner'], // Owners only
  '/shop-setup': ['owner'], // Owners only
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
    // If already logged in and visiting login/register, redirect to choose-role or dashboard
    if (token && user && (pathname === '/login' || pathname === '/register')) {
      const redirectPath = !user.role || user.role === 'customer' ? '/choose-role' : '/dashboard';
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

    // Check for role-specific routes
    const roleRoute = Object.entries(ROLE_PROTECTED_ROUTES).find(([route]) =>
      pathname.startsWith(route)
    );

    if (roleRoute) {
      const [route, allowedRoles] = roleRoute;
      if (!allowedRoles.includes(user.role)) {
        // Redirect to dashboard if user doesn't have permission
        return NextResponse.redirect(new URL('/dashboard', request.url));
      }
    }

    // For choose-role, redirect to dashboard if role already selected
    if (pathname === '/choose-role' && user.role) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }

    // For setup-profile, redirect to dashboard if not a customer
    if (pathname === '/setup-profile' && user.role !== 'customer') {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }

    // For setup-shop, redirect if not an owner
    if ((pathname === '/setup-shop' || pathname === '/shop-setup') && user.role !== 'owner') {
      return NextResponse.redirect(new URL('/dashboard', request.url));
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
