/**
 * Debitinfo API Client
 * Connects Next.js Frontend with NestJS + Fastify Backend
 */

import {
  getBrowserCookieNames,
  readBrowserCookie,
  clearBrowserCookie,
} from './sessionCookies';
import {
  getStaffLoginPath,
  isSingleRolePortalMode,
  resolveBrowserPortalMode,
} from './portalMode';

export const BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://debitinfo-backend.onrender.com'
    : 'http://localhost:4000');

export const PROTECTED_ROUTES = [
  '/dashboard',
  '/ops',
  '/crm',
  '/analyst',
  '/legal',
  '/field-officer',
  '/accountant',
  '/hr',
  '/content-manager',
  '/profile',
];

export const OPS_ROUTES = [
  '/ops',
  '/analyst',
  '/crm',
  '/legal',
  '/field-officer',
  '/accountant',
  '/hr',
  '/content-manager',
];

export const OPS_ROLES = [
  'ADMIN',
  'ANALYST',
  'OPERATOR',
  'FIELD_OFFICER',
  'LEGAL',
  'ACCOUNTANT',
  'HR',
  'CONTENT_MANAGER',
];

export function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_ROUTES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function isOpsRoute(pathname: string): boolean {
  return OPS_ROUTES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function isOpsRole(role?: string | null): boolean {
  if (!role) return false;
  return OPS_ROLES.includes(role.toUpperCase());
}

const SAFE_MONITORING_WRITE_PREFIXES = [
  '/api/v1/auth/observation-heartbeat',
  '/api/v1/auth/observation-stop',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
  '/api/v1/analyst/bi/query',
];

export function isMonitoringModeClient(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(localStorage.getItem('debitinfo_impersonation_original'));
  } catch {
    return false;
  }
}

export function assertNotMonitoringWrite(method: string, endpoint: string): void {
  const upperMethod = String(method || 'GET').toUpperCase();
  if (upperMethod === 'GET' || upperMethod === 'HEAD' || upperMethod === 'OPTIONS') return;
  if (!isMonitoringModeClient()) return;

  const cleanPath = endpoint.split('?')[0] || '';
  if (SAFE_MONITORING_WRITE_PREFIXES.some((prefix) => cleanPath.startsWith(prefix))) {
    return;
  }
  throw new Error('მონიტორინგის რეჟიმში მონაცემების ჩასწორება შეუძლებელია');
}

export async function apiFetch<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const url = `${BASE_URL}${endpoint}`;
  
  let token: string | null = null;
  if (typeof window !== 'undefined') {
    token = localStorage.getItem('debitinfo_access_token');
  }

  const method = (options?.method || 'GET').toUpperCase();
  assertNotMonitoringWrite(method, endpoint);
  const hasBody = options?.body !== undefined && options?.body !== null;
  let finalBody = options?.body;

  // Fastify throws 400/500 if Content-Type is application/json but body is empty.
  // Supply an empty JSON object {} for POST/PUT/PATCH when no body was passed.
  if (['POST', 'PUT', 'PATCH'].includes(method) && !hasBody) {
    finalBody = JSON.stringify({});
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((options?.headers as Record<string, string>) || {}),
  };

  try {
    const res = await fetch(url, {
      credentials: 'include',
      ...options,
      body: finalBody,
      headers,
    });

    const json = await res.json().catch(() => null);

    if (!res.ok) {
      if (res.status === 401) {
        if (typeof window !== 'undefined') {
          // Identify user role BEFORE wiping storage
          let userRole: string | null = null;
          try {
            const rawUser = localStorage.getItem('debitinfo_user');
            if (rawUser) {
              const parsed = JSON.parse(rawUser);
              userRole = parsed?.role || null;
            }
          } catch {
            // ignore
          }

          const cookieNames = getBrowserCookieNames();
          if (!userRole) {
            userRole = readBrowserCookie(cookieNames.userRole);
          }

          localStorage.removeItem('debitinfo_access_token');
          localStorage.removeItem('debitinfo_refresh_token');
          localStorage.removeItem('debitinfo_user');
          clearBrowserCookie(cookieNames.accessToken);
          clearBrowserCookie(cookieNames.userRole);
          clearBrowserCookie(cookieNames.allowedPages);

          // Strictly redirect ONLY when session expires while inside a protected workspace.
          // Public routes ('/', '/about', '/contact', etc.) must NEVER redirect.
          const pathname = window.location.pathname;
          if (isProtectedRoute(pathname)) {
            const portalMode = resolveBrowserPortalMode();
            const isOps = isOpsRoute(pathname) || isOpsRole(userRole);

            if (isSingleRolePortalMode(portalMode)) {
              window.location.href = `/?expired=true&redirect=${encodeURIComponent(pathname)}`;
            } else if (isOps) {
              const base = getStaffLoginPath(portalMode);
              window.location.href = `${base}?expired=true&redirect=${encodeURIComponent(pathname)}`;
            } else {
              window.location.href = `/login?expired=true&redirect=${encodeURIComponent(pathname)}`;
            }
          }
        }
      }
      if (
        res.status === 403 &&
        json &&
        (json.error === 'WORK_SCHEDULE_LOCKED' ||
          (typeof json.message === 'string' && json.message.includes('გათიშულია')))
      ) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('work-schedule-locked', { detail: json }));
        }
      }
      const message = json?.message || json?.error || `API error: ${res.status} ${res.statusText}`;
      throw new Error(Array.isArray(message) ? message.join(', ') : message);
    }

    // Unpack transform interceptor envelope { success: true, data: T }
    if (json && typeof json === 'object' && 'data' in json && 'success' in json) {
      return json.data as T;
    }

    return json as T;
  } catch (error) {
    console.warn(`[apiFetch] Request to ${url} failed:`, error);
    throw error;
  }
}
