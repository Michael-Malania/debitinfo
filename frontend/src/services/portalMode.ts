/**
 * Dedicated Portal Mode Resolver
 * Supports single-role Vercel / subdomain deployments ('accountant' | 'legal' | 'ops' | 'coming-soon')
 * alongside the full multi-portal platform ('full').
 */

export type DedicatedPortalMode = 'full' | 'accountant' | 'legal' | 'ops' | 'coming-soon';

export interface DedicatedPortalConfig {
  mode: 'accountant' | 'legal';
  role: 'ACCOUNTANT' | 'LEGAL';
  roleLabelKa: string;
  portalTitle: string;
  portalSubtitle: string;
  badgeText: string;
  defaultRoute: string;
  icon: string;
  accentGradient: string;
  buttonGradient: string;
  demoEmail: string;
  demoPassword: string;
  demoDisplayName: string;
  demoButtonLabel: string;
  demoButtonClass: string;
}

export const DEDICATED_PORTAL_CONFIGS: Record<'accountant' | 'legal', DedicatedPortalConfig> = {
  accountant: {
    mode: 'accountant',
    role: 'ACCOUNTANT',
    roleLabelKa: 'ბუღალტერი',
    portalTitle: 'ბუღალტერიის პორტალი',
    portalSubtitle: 'გადახდების კონტროლი, დადასტურება და ფინანსური ანგარიშგება',
    badgeText: 'ფინანსური განყოფილება',
    defaultRoute: '/accountant',
    icon: 'account_balance_wallet',
    accentGradient: 'from-amber-600 to-orange-700',
    buttonGradient: 'bg-amber-600 hover:bg-amber-700',
    demoEmail: 'accountant@debitinfo.ge',
    demoPassword: 'Debitinfo2024!',
    demoDisplayName: 'მარიამ წიკლაური',
    demoButtonLabel: '💼 ბუღალტრით შესვლა',
    demoButtonClass:
      'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100 ring-1 ring-amber-400/40',
  },
  legal: {
    mode: 'legal',
    role: 'LEGAL',
    roleLabelKa: 'იურისტი',
    portalTitle: 'იურიდიული დეპარტამენტის პორტალი',
    portalSubtitle: 'სასამართლო, სააღსრულებო საქმეები და იურიდიული დოსიე',
    badgeText: 'იურიდიული განყოფილება',
    defaultRoute: '/legal',
    icon: 'balance',
    accentGradient: 'from-blue-700 to-indigo-800',
    buttonGradient: 'bg-blue-700 hover:bg-blue-800',
    demoEmail: 'lawyer@debitinfo.ge',
    demoPassword: 'Debitinfo2024!',
    demoDisplayName: 'გიორგი ბერიძე',
    demoButtonLabel: '⚖️ იურისტით შესვლა',
    demoButtonClass:
      'bg-indigo-50 border-indigo-200 text-indigo-800 hover:bg-indigo-100 ring-1 ring-indigo-300/50',
  },
};

const ACCOUNTANT_HOST_REGEX = /(?:^|[.-])accountant(?:\.|-|$)/;
const LEGAL_HOST_REGEX = /(?:^|[.-])legal(?:\.|-|$)/;
const OPS_HOST_REGEX = /(?:^|[.-])ops(?:\.|-|$)/;
const COMING_SOON_HOST_REGEX = /(?:^|[.-])coming-soon(?:\.|-|$)/;

/**
 * Resolves the active portal mode from environment configuration first,
 * falling back to hostname matching (e.g. debitinfo-accountant.vercel.app).
 */
export function resolvePortalMode(hostHeader?: string | null): DedicatedPortalMode {
  const envMode = (process.env.NEXT_PUBLIC_PORTAL_MODE || '').trim().toLowerCase();
  if (envMode === 'accountant' || envMode === 'legal' || envMode === 'ops') {
    return envMode;
  }
  if (envMode === 'coming-soon' || envMode === 'coming_soon') {
    return 'coming-soon';
  }

  const envAppType = (process.env.NEXT_PUBLIC_APP_TYPE || '').trim().toLowerCase();
  if (envAppType === 'ops') {
    return 'ops';
  }
  if (envAppType === 'coming-soon' || envAppType === 'coming_soon') {
    return 'coming-soon';
  }

  const rawHosts = (hostHeader || '').trim().toLowerCase();
  if (!rawHosts) {
    return 'full';
  }

  const hostTokens = rawHosts
    .split(/[\s,]+/)
    .map((token) => token.replace(/:\d+$/, '').trim())
    .filter(Boolean);

  for (const host of hostTokens) {
    if (COMING_SOON_HOST_REGEX.test(host)) return 'coming-soon';
    if (ACCOUNTANT_HOST_REGEX.test(host)) return 'accountant';
    if (LEGAL_HOST_REGEX.test(host)) return 'legal';
    if (OPS_HOST_REGEX.test(host) || host.includes('-ops')) return 'ops';
  }

  return 'full';
}

export function resolveBrowserPortalMode(): DedicatedPortalMode {
  if (typeof window === 'undefined') {
    return resolvePortalMode();
  }
  return resolvePortalMode(`${window.location.hostname} ${window.location.host}`);
}

export function getDedicatedPortalConfig(
  mode?: DedicatedPortalMode,
): DedicatedPortalConfig | null {
  const active = mode ?? resolveBrowserPortalMode();
  if (active === 'accountant' || active === 'legal') {
    return DEDICATED_PORTAL_CONFIGS[active];
  }
  return null;
}

export function isSingleRolePortalMode(
  mode: DedicatedPortalMode,
): mode is 'accountant' | 'legal' {
  return mode === 'accountant' || mode === 'legal';
}

export function isComingSoonPortalMode(
  mode: DedicatedPortalMode,
): mode is 'coming-soon' {
  return mode === 'coming-soon';
}

export function getStaffLoginPath(mode?: DedicatedPortalMode): string {
  const active = mode ?? resolveBrowserPortalMode();
  return active === 'accountant' || active === 'legal' || active === 'ops' ? '/' : '/ops';
}

export function isRouteAllowedInPortalMode(
  pathname: string,
  mode: DedicatedPortalMode,
): boolean {
  const clean = (pathname || '/').split('?')[0] || '/';
  if (mode === 'accountant') {
    return (
      clean === '/' ||
      clean === '/portal-login' ||
      clean === '/accountant' ||
      clean.startsWith('/accountant/')
    );
  }
  if (mode === 'legal') {
    return (
      clean === '/' ||
      clean === '/portal-login' ||
      clean === '/legal' ||
      clean.startsWith('/legal/')
    );
  }
  if (mode === 'coming-soon') {
    return clean === '/' || clean === '/coming-soon';
  }
  return true;
}
