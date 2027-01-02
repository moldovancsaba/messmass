// middleware.ts
// WHAT: Next.js middleware for security and monitoring
// WHY: Centralized security enforcement before requests reach API handlers
// HOW: Rate limiting → CSRF protection → Logging → Continue to handler

import { NextRequest, NextResponse } from 'next/server';
import { rateLimitMiddleware, getRateLimitConfig } from '@/lib/rateLimit';
import { csrfProtectionMiddleware, setCsrfTokenCookie, generateCsrfToken } from '@/lib/csrf';
import { logRequestEnd, logRateLimitExceeded, logCsrfViolation, warn } from '@/lib/logger';
import { buildCorsHeaders } from '@/lib/cors';
import { verifyEdgeSessionToken } from '@/lib/edgeSessionToken';
import { readSessionCookie, setSessionCookies } from '@/lib/auth/sessionCookie';

// WHAT: Main middleware function (runs on every request)
// WHY: Apply security controls before request reaches route handlers
export async function middleware(request: NextRequest) {
  const startTime = Date.now();
  const pathname = request.nextUrl.pathname;
  const session = readSessionCookie(request.cookies);
  const claims = session && (await verifyEdgeSessionToken(session.value));
  
  // WHAT: 0. Check admin authentication and authorization (CRITICAL SECURITY)
  // WHY: Prevent unauthorized/insufficient access to ALL admin pages
  // EXCEPTION: /admin/login, /admin/register, /admin/clear-session are public
  const publicAdminRoutes = ['/admin/login', '/admin/register', '/admin/clear-session'];
  const isPublicRoute = publicAdminRoutes.some(route => pathname.startsWith(route));
  
  if (pathname.startsWith('/admin') && !isPublicRoute) {
    // Step 1 - the session cookie must carry a signature this server minted and
    // must not have expired. This used to test only that the cookie was
    // non-empty, so `admin-session=x` satisfied it (F-003). What it still does
    // NOT check is whether that user exists, is still enabled, or holds the
    // role the page needs -- that requires the database, which the Edge runtime
    // cannot reach. Authorisation remains getAdminUser / requireAdmin in the
    // route handler; this gate only keeps forged and stale cookies out.
    if (!claims) {
      warn('Unauthenticated admin access attempt', { pathname });
      return NextResponse.redirect(new URL('/admin/login', request.url));
    }

    // WHAT: Step 2 - When SSO is configured, /admin/dashboard requires SSO session (#46)
    // WHY: Acceptance criteria — dashboard routes require SSO; other admin supports fallback
    const ssoBaseUrl = process.env.SSO_BASE_URL?.trim();
    if (ssoBaseUrl && pathname.startsWith('/admin/dashboard')) {
      const authSource = request.cookies.get('auth-source')?.value;
      if (authSource !== 'sso') {
        return NextResponse.redirect(new URL('/admin/login?reason=sso_required', request.url));
      }
    }
  }

  // WHAT: #47 — SSO-authenticated dashboard routes (partner, hashtag, filter analytics)
  // WHY: Extended report access requires SSO when SSO_BASE_URL is set
  if (pathname.startsWith('/dashboard')) {
    if (!claims) {
      warn('Unauthenticated dashboard access attempt', { pathname });
      return NextResponse.redirect(new URL('/admin/login', request.url));
    }
    const ssoBaseUrl = process.env.SSO_BASE_URL?.trim();
    if (ssoBaseUrl) {
      const authSource = request.cookies.get('auth-source')?.value;
      if (authSource !== 'sso') {
        return NextResponse.redirect(new URL('/admin/login?reason=sso_required', request.url));
      }
    }
  }
  
  // WHAT: Step 8 (PLAN.md) & owner decision 803 — stop all writes to legacy /api/v3/*
  //     endpoints while preserving read-only GET access and historical data.
  if (
    pathname.startsWith('/api/v3') &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method.toUpperCase())
  ) {
    return NextResponse.json(
      {
        success: false,
        code: 'V3_WRITE_RETIRED',
        error: 'Legacy v3 write endpoints are retired. Historical v3 data is preserved read-only.',
      },
      {
        status: 410,
        headers: {
          Deprecation: 'true',
          'X-Messmass-Deprecated': 'v3',
        },
      }
    );
  }

  // WHAT: 1. Apply rate limiting
  // WHY: Prevent DDoS and brute-force attacks
  const rateLimitResponse = await rateLimitMiddleware(
    request,
    getRateLimitConfig(request)
  );
  
  if (rateLimitResponse) {
    // WHAT: Rate limit exceeded - log and return 429
    logRateLimitExceeded(
      request.headers.get('x-forwarded-for') || 'unknown',
      request.nextUrl.pathname,
      getRateLimitConfig(request).maxRequests
    );
    
    return rateLimitResponse;
  }
  
  // WHAT: 2. Apply CSRF protection (for state-changing methods)
  // WHY: Prevent cross-site request forgery attacks
  const csrfResponse = await csrfProtectionMiddleware(request);
  
  if (csrfResponse) {
    // WHAT: CSRF violation - log and return 403
    logCsrfViolation(
      request.headers.get('x-forwarded-for') || 'unknown',
      request.nextUrl.pathname
    );
    
    return csrfResponse;
  }
  
  // WHAT: Handle CORS preflight early
  if (request.method === 'OPTIONS') {
    const headers = buildCorsHeaders(request);
    // Always respond to preflight with 204 (no content)
    return new NextResponse(null, { status: 204, headers });
  }

  // WHAT: 3. Continue to route handler
  const response = NextResponse.next();

  // WHAT: Attach CORS headers to downstream response
  const corsHeaders = buildCorsHeaders(request);
  corsHeaders.forEach((v, k) => response.headers.set(k, v));
  
  // WHAT: Add Content Security Policy (CSP) headers
  // WHY: Prevent XSS attacks by restricting what resources can be loaded
  // HOW: Strict CSP that allows only same-origin resources and inline styles (for design tokens)
  // SECURITY: Phase 0 Task 0.1 - Secure Markdown Rendering
  // WHAT: 'unsafe-eval' is granted in development only.
  // WHY: The comment here used to justify it as "Formula Engine (new Function)",
  //     but the formula engine no longer evaluates code — it tokenises and walks
  //     the expression (lib/formulaEngine.ts:706,777), and there is no `new
  //     Function` or `eval` anywhere in first-party source. What still needs it is
  //     Next.js's own dev-mode HMR runtime, verified by removing the grant: a
  //     production build renders reports with no CSP violation, while dev throws
  //     EvalError from main-app.js. Granting it in production weakened XSS defence
  //     across the whole application for a reason that had stopped being true.
  const allowEval = process.env.NODE_ENV !== 'production' ? " 'unsafe-eval'" : '';
  const cspHeader = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${allowEval} https://www.googletagmanager.com https://vercel.live`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", // Allow Material Icons stylesheet from Google Fonts
    "img-src 'self' data: blob: https:", // Allow images from same origin, data URIs, blob URIs, and HTTPS
    "font-src 'self' data: https://fonts.gstatic.com https://vercel.live", // Allow Material Icons fonts from Google Fonts CDN and Vercel Live fonts
    "connect-src 'self' https://www.googletagmanager.com https://vercel.live https://*.google-analytics.com https://*.analytics.google.com wss://*.pusher.com https://api.imgbb.com https://vercel.com https://*.tile.openstreetmap.org https://demotiles.maplibre.org https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com", // Allow Google Analytics, Vercel Live connections, the Vercel toolbar's Pusher WebSocket, ImgBB, Blob, and MapLibre/Carto/OSM geographic map tiles and fonts
    "worker-src 'self' blob:", // Allow Web Workers (MapLibre GL GPU vector/raster tiling worker)
    "child-src 'self' blob:", // Fallback for older browsers
    "frame-src 'self' https://vercel.live", // Allow Vercel Live feedback iframe
    "frame-ancestors 'none'", // Prevent clickjacking
    "base-uri 'self'", // Restrict base tag
    "form-action 'self'", // Restrict form submissions
    // Note: Canvas elements don't require explicit CSP permission, but Chart.js may need script execution
    // Chart.js v3+ doesn't use eval(), so no 'unsafe-eval' needed
  ].join('; ');
  
  response.headers.set('Content-Security-Policy', cspHeader);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  // WHAT: Mark legacy /api/v3/* endpoints as deprecated (RFC 8594) without removing them.
  // WHY: Owner decision 803 — keep v3 as deprecated, do not remove yet.
  if (pathname.startsWith('/api/v3')) {
    response.headers.set('Deprecation', 'true');
    response.headers.set('X-Messmass-Deprecated', 'v3');
  }
  
  // WHAT: A page opened with the former session cookie gets the host-only one, with the same expiry.
  // WHY: Pages only: API routes that sign in or out set these cookies themselves.
  if (session?.isOld && claims?.exp && request.method === 'GET' && !pathname.startsWith('/api/')) {
    setSessionCookies(response, request.headers.get('host'), session.value, claims.exp - Date.now() / 1000);
  }

  // NOTE: Cookie setting removed from middleware - Next.js middleware cannot reliably set cookies
  // CSRF tokens are now set via /api/csrf-token endpoint, which clients must call on first load
  // See: lib/apiClient.ts ensureCsrfToken() for automatic token fetching
  
  // WHAT: 4. Log request completion
  // WHY: Track performance and API usage
  logRequestEnd(startTime, {
    method: request.method,
    pathname: request.nextUrl.pathname,
    ip: request.headers.get('x-forwarded-for') || 'unknown',
  });
  
  return response;
}

// WHAT: Middleware matcher configuration
// WHY: Only run middleware on API routes and admin pages (not static assets)
export const config = {
  matcher: [
    // WHAT: API routes (all endpoints)
    '/api/:path*',
    
    // WHAT: Admin pages (protected area)
    '/admin/:path*',
    
    // WHAT: Public report pages (rate limiting applies)
    '/report/:path*',
    '/partner-report/:path*',
    // WHAT: #47 — SSO dashboard routes
    '/dashboard/:path*',
    
    // WHAT: Exclude static files and assets
    '/((?!_next/static|_next/image|favicon.ico|.*\\.png|.*\\.jpg|.*\\.jpeg|.*\\.gif|.*\\.svg|.*\\.ico).*)',
  ],
};
