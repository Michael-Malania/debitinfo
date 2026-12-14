'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { authService } from '@/services';
import HrSidebar, { HR_PINNED_SESSION_KEY } from './HrSidebar';

const PUBLIC_OR_STANDALONE_PREFIXES = [
  '/login',
  '/register',
  '/coming-soon',
  '/about',
  '/contact',
  '/dashboard',
  '/profile',
  '/hr',
  '/ops',
];

export default function HrSidebarShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';
  const [pinnedFromHr, setPinnedFromHr] = useState(false);

  useEffect(() => {
    try {
      const user = authService.getCurrentUser();
      const isStaffHrOrAdmin = user && (user.role === 'HR' || user.role === 'ADMIN');
      if (!isStaffHrOrAdmin) {
        setPinnedFromHr(false);
        return;
      }

      if (pathname === '/hr' || pathname.startsWith('/hr/')) {
        sessionStorage.setItem(HR_PINNED_SESSION_KEY, '1');
        setPinnedFromHr(false);
        return;
      }

      const isPublicOrSelf =
        pathname === '/' ||
        PUBLIC_OR_STANDALONE_PREFIXES.some(
          (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
        );

      if (isPublicOrSelf) {
        setPinnedFromHr(false);
        return;
      }

      const hasSessionPin = sessionStorage.getItem(HR_PINNED_SESSION_KEY) === '1';
      const hasQueryPin =
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('from') === 'hr';

      if (hasQueryPin) {
        sessionStorage.setItem(HR_PINNED_SESSION_KEY, '1');
      }

      setPinnedFromHr(hasSessionPin || hasQueryPin);
    } catch {
      setPinnedFromHr(false);
    }
  }, [pathname]);

  const handleUnpin = () => {
    try {
      sessionStorage.removeItem(HR_PINNED_SESSION_KEY);
    } catch {
      // ignore
    }
    setPinnedFromHr(false);
  };

  if (!pinnedFromHr) {
    return <>{children}</>;
  }

  return (
    <div className="flex-1 min-h-0 flex w-full h-full overflow-hidden">
      <HrSidebar isExternalShell onUnpinShell={handleUnpin} />
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-y-auto">{children}</div>
    </div>
  );
}
