export interface SessionCookieNames {
  accessToken: string;
  userRole: string;
  allowedPages: string;
  isPortScoped: boolean;
}

/**
 * In production builds, legacy cookie names ('access_token', 'user_role', 'allowed_pages')
 * are always returned unchanged. In local development on explicit ports (3000..3007),
 * cookies are port-namespaced so multi-role tabs never collide on shared localhost cookies.
 */
export function getSessionCookieNames(port?: string | null): SessionCookieNames {
  if (process.env.NODE_ENV !== 'production') {
    const cleanPort = (port || '').trim();
    if (cleanPort && cleanPort !== '80' && cleanPort !== '443') {
      return {
        accessToken: `debitinfo_token_${cleanPort}`,
        userRole: `debitinfo_role_${cleanPort}`,
        allowedPages: `debitinfo_pages_${cleanPort}`,
        isPortScoped: true,
      };
    }
  }

  return {
    accessToken: 'access_token',
    userRole: 'user_role',
    allowedPages: 'allowed_pages',
    isPortScoped: false,
  };
}

export function getBrowserCookieNames(): SessionCookieNames {
  const port = typeof window !== 'undefined' ? window.location.port : '';
  return getSessionCookieNames(port);
}

export function readBrowserCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function setBrowserCookie(name: string, value: string, maxAgeSeconds = 604800) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=${value}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`;
}

export function clearBrowserCookie(name: string) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
}
