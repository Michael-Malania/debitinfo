import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getSessionCookieNames } from './services/sessionCookies';

function extractRequestPort(request: NextRequest): string {
  const hostHeader =
    request.headers.get('x-forwarded-host') ||
    request.headers.get('host') ||
    '';
  if (hostHeader) {
    const match = hostHeader.match(/:(\d+)$/);
    return match ? match[1] : '';
  }
  return request.nextUrl.port || '';
}

function getTargetRouteByRole(role?: string): string {
  switch (role) {
    case 'ADMIN':
      return '/ops';
    case 'HR':
      return '/hr';
    case 'LEGAL':
      return '/legal';
    case 'ANALYST':
      return '/analyst';
    case 'OPERATOR':
      return '/crm';
    case 'FIELD_OFFICER':
      return '/field-officer';
    case 'ACCOUNTANT':
      return '/accountant';
    case 'CONTENT_MANAGER':
      return '/content-manager';
    case 'CREDITOR':
    case 'DEBTOR':
    case 'REGULAR':
    default:
      return '/dashboard';
  }
}

function getAllowedPagesCookie(request: NextRequest, cookieName: string): string[] | null {
  const raw = request.cookies.get(cookieName)?.value;
  if (!raw) return null;
  try {
    const decoded = decodeURIComponent(raw);
    const parsed = JSON.parse(decoded);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isPermittedStaffRoute(
  request: NextRequest,
  pathname: string,
  expectedRole: string,
  userRole: string | undefined,
  allowedPagesName: string,
): boolean {
  if (userRole === 'ADMIN') return true;
  const allowedPages = getAllowedPagesCookie(request, allowedPagesName);
  if (allowedPages && allowedPages.includes(pathname)) return true;
  if (allowedPages !== null) return false;
  return userRole === expectedRole;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostname = request.nextUrl.hostname || '';
  const forwardedHost = request.headers.get('x-forwarded-host') || '';
  const host = request.headers.get('host') || '';
  const allHosts = `${hostname} ${forwardedHost} ${host}`.toLowerCase();

  const isOpsDomain =
    allHosts.includes('ops.') ||
    allHosts.includes('-ops') ||
    process.env.NEXT_PUBLIC_APP_TYPE === 'ops';

  const cookieNames = getSessionCookieNames(extractRequestPort(request));
  const accessToken = request.cookies.get(cookieNames.accessToken)?.value;
  const userRole = request.cookies.get(cookieNames.userRole)?.value;

  // If on Ops domain and accessing root '/', rewrite internally to /ops without changing browser URL
  if (isOpsDomain && pathname === '/') {
    if (accessToken && userRole && userRole !== 'ADMIN') {
      return NextResponse.redirect(new URL(getTargetRouteByRole(userRole), request.url));
    }
    return NextResponse.rewrite(new URL('/ops', request.url));
  }

  if (isOpsDomain && pathname === '/ops') {
    const u = new URL('/', request.url);
    request.nextUrl.searchParams.forEach((value, key) => {
      u.searchParams.set(key, value);
    });
    return NextResponse.redirect(u);
  }

  // 1. Operations & Admin Portal (/ops) — Strictly ADMIN only (never HR)
  if (pathname === '/ops' || pathname.startsWith('/ops/')) {
    if (!accessToken) {
      return NextResponse.next();
    }
    if (userRole && userRole !== 'ADMIN') {
      const allowedPages = getAllowedPagesCookie(request, cookieNames.allowedPages);
      const fallbackDest =
        allowedPages && allowedPages.length > 0 ? allowedPages[0] : getTargetRouteByRole(userRole);
      return NextResponse.redirect(new URL(fallbackDest, request.url));
    }
    return NextResponse.next();
  }

  const getStaffLoginUrl = (req: NextRequest, redirectPath: string) => {
    const isDedicatedOpsSubdomain = allHosts.includes('ops.') || allHosts.includes('-ops');
    const u = new URL(isDedicatedOpsSubdomain ? '/' : '/ops', req.url);
    u.searchParams.set('redirect', redirectPath);
    u.searchParams.set('expired', 'true');
    return u;
  };

  // 2. HR Portal (/hr) — Dedicated HR role or Admin
  if (pathname === '/hr' || pathname.startsWith('/hr/')) {
    if (!accessToken) {
      return NextResponse.redirect(getStaffLoginUrl(request, pathname));
    }
    if (userRole && !isPermittedStaffRoute(request, pathname, 'HR', userRole, cookieNames.allowedPages)) {
      return NextResponse.next(); // Let StaffAccessGuard render explicit access-denied overlay
    }
    return NextResponse.next();
  }

  // 3. Legal Workspace (/legal)
  if (pathname === '/legal' || pathname.startsWith('/legal/')) {
    if (!accessToken) {
      return NextResponse.redirect(getStaffLoginUrl(request, pathname));
    }
    if (userRole && !isPermittedStaffRoute(request, pathname, 'LEGAL', userRole, cookieNames.allowedPages)) {
      return NextResponse.next(); // Handled by StaffAccessGuard overlay
    }
    return NextResponse.next();
  }

  // 4. Financial Analyst Workspace (/analyst)
  if (pathname === '/analyst' || pathname.startsWith('/analyst/')) {
    if (!accessToken) {
      return NextResponse.redirect(getStaffLoginUrl(request, pathname));
    }
    if (userRole && !isPermittedStaffRoute(request, pathname, 'ANALYST', userRole, cookieNames.allowedPages)) {
      return NextResponse.next();
    }
    return NextResponse.next();
  }

  // 5. CRM Workspace (/crm)
  if (pathname === '/crm' || pathname.startsWith('/crm/')) {
    if (!accessToken) {
      return NextResponse.redirect(getStaffLoginUrl(request, pathname));
    }
    if (userRole && !isPermittedStaffRoute(request, pathname, 'OPERATOR', userRole, cookieNames.allowedPages)) {
      return NextResponse.next();
    }
    return NextResponse.next();
  }

  // 6. Field Officer Console (/field-officer)
  if (pathname === '/field-officer' || pathname.startsWith('/field-officer/')) {
    if (!accessToken) {
      return NextResponse.redirect(getStaffLoginUrl(request, pathname));
    }
    if (userRole && !isPermittedStaffRoute(request, pathname, 'FIELD_OFFICER', userRole, cookieNames.allowedPages)) {
      return NextResponse.next();
    }
    return NextResponse.next();
  }

  // 7. Accountant Console (/accountant)
  if (pathname === '/accountant' || pathname.startsWith('/accountant/')) {
    if (!accessToken) {
      return NextResponse.redirect(getStaffLoginUrl(request, pathname));
    }
    if (userRole && !isPermittedStaffRoute(request, pathname, 'ACCOUNTANT', userRole, cookieNames.allowedPages)) {
      return NextResponse.next();
    }
    return NextResponse.next();
  }

  // 7b. Content Manager CMS Console (/content-manager)
  if (pathname === '/content-manager' || pathname.startsWith('/content-manager/')) {
    if (!accessToken) {
      return NextResponse.redirect(getStaffLoginUrl(request, pathname));
    }
    if (userRole && !isPermittedStaffRoute(request, pathname, 'CONTENT_MANAGER', userRole, cookieNames.allowedPages)) {
      return NextResponse.next();
    }
    return NextResponse.next();
  }

  // 8. Client Dashboard (/dashboard)
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
    if (!accessToken) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (userRole && ['LEGAL', 'ANALYST', 'OPERATOR', 'FIELD_OFFICER', 'ACCOUNTANT', 'HR', 'CONTENT_MANAGER'].includes(userRole)) {
      return NextResponse.redirect(new URL(getTargetRouteByRole(userRole), request.url));
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/',
    '/ops/:path*',
    '/dashboard/:path*',
    '/crm/:path*',
    '/analyst/:path*',
    '/legal/:path*',
    '/field-officer/:path*',
    '/accountant/:path*',
    '/hr/:path*',
    '/content-manager/:path*',
  ],
};
