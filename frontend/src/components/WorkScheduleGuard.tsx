'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import { authService } from '@/services';
import { isOpsRoute, isOpsRole } from '@/services/apiClient';
import {
  getStaffLoginPath,
  isSingleRolePortalMode,
  resolveBrowserPortalMode,
} from '@/services/portalMode';

interface LockStatusState {
  locked: boolean;
  reason: string | null;
  schedule: any | null;
}

const AUTH_EXEMPT_PATHS = ['/login', '/register', '/portal-login'];

export default function WorkScheduleGuard() {
  const pathname = usePathname();
  const [lockState, setLockState] = useState<LockStatusState>({
    locked: false,
    reason: null,
    schedule: null,
  });
  const [checking, setChecking] = useState(false);

  const checkScheduleStatus = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const token = authService.getToken();
    const user = authService.getCurrentUser();
    const imp = authService.getImpersonationInfo();

    // No active session or analyst is impersonating -> never lock UI
    if (!token || !user || imp.isImpersonating) {
      setLockState((prev) => (prev.locked ? { locked: false, reason: null, schedule: null } : prev));
      return;
    }

    const res = await authService.getWorkScheduleStatus();
    if (res && res.locked) {
      setLockState({
        locked: true,
        reason:
          res.reason ||
          'თქვენი ანგარიში გათიშულია — არასამუშაო დღე/საათები ან სამუშაო დრო ამოიწურა.',
        schedule: res.schedule || null,
      });
    } else if (res && res.allowed) {
      setLockState((prev) => (prev.locked ? { locked: false, reason: null, schedule: res.schedule || null } : prev));
    }
  }, []);

  useEffect(() => {
    checkScheduleStatus();
    const timer = setInterval(checkScheduleStatus, 10000);

    const handleLockedEvent = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      const imp = authService.getImpersonationInfo();
      const hasSession = Boolean(authService.getToken());
      if (imp.isImpersonating || !hasSession) return;
      setLockState({
        locked: true,
        reason:
          detail?.message ||
          detail?.reason ||
          'თქვენი ანგარიში გათიშულია არასამუშაო საათების ან დროის ამოწურვის გამო.',
        schedule: detail?.schedule || null,
      });
    };

    window.addEventListener('work-schedule-locked', handleLockedEvent);
    window.addEventListener('impersonation-changed', checkScheduleStatus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('work-schedule-locked', handleLockedEvent);
      window.removeEventListener('impersonation-changed', checkScheduleStatus);
    };
  }, [pathname, checkScheduleStatus]);

  const handleManualRecheck = async () => {
    setChecking(true);
    try {
      await checkScheduleStatus();
    } finally {
      setChecking(false);
    }
  };

  const handleLogout = async () => {
    const user = authService.getCurrentUser();
    const portalMode = resolveBrowserPortalMode();
    const isOps = isOpsRoute(pathname) || isOpsRole(user?.role);
    await authService.logout();
    if (isSingleRolePortalMode(portalMode)) {
      window.location.href = '/';
      return;
    }
    window.location.href = isOps ? getStaffLoginPath(portalMode) : '/login';
  };

  const isAuthPage = AUTH_EXEMPT_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  // Also allow /ops ONLY when not logged in; if logged-in admin is locked on /ops, still lock!
  if (!lockState.locked || isAuthPage) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ანგარიში გათიშულია"
      className="fixed inset-0 z-[100] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 select-none"
    >
      <div className="max-w-lg w-full bg-white rounded-3xl border border-rose-200 shadow-2xl overflow-hidden animate-fadeIn">
        <div className="px-6 py-5 bg-gradient-to-r from-rose-600 to-red-700 text-white flex items-center gap-3.5">
          <div className="size-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[28px]">lock_person</span>
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-rose-100 block">
              წვდომა შეზღუდულია • სამუშაო რეჟიმი
            </span>
            <h2 className="text-lg font-extrabold leading-tight">
              თქვენი ანგარიში გათიშულია
            </h2>
          </div>
        </div>

        <div className="p-6 space-y-4 text-sm text-slate-700">
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold leading-relaxed">
            {lockState.reason}
          </div>

          {lockState.schedule?.nextSlot && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-500">გაწერილი სამუშაო ფანჯარა:</span>
              <span className="font-mono font-bold text-slate-900">
                {lockState.schedule.nextSlot.date} ({lockState.schedule.nextSlot.startTime} –{' '}
                {lockState.schedule.nextSlot.endTime})
              </span>
            </div>
          )}

          <p className="text-xs text-slate-500 leading-relaxed">
            არასამუშაო დღეებსა და საათებში, ასევე სამუშაო გრაფიკის ამოწურვის შემდეგ, სისტემაში ნებისმიერი მოქმედება ავტომატურად იბლოკება. მუშაობის გასაგრძელებლად ანალიტიკოსმა ან ადმინისტრატორმა კვლავ უნდა ჩართოს თქვენი წვდომა.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleManualRecheck}
              disabled={checking}
              className="flex-1 h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              <span className={`material-symbols-outlined text-[17px] ${checking ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>{checking ? 'მოწმდება...' : 'სტატუსის გადამოწმება'}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px]">logout</span>
              <span>სისტემიდან გამოსვლა</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
