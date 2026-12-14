'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { authService, AuthUser } from '@/services';
import { isOpsRoute, isOpsRole } from '@/services/apiClient';
import {
  getDedicatedPortalConfig,
  getStaffLoginPath,
  isRouteAllowedInPortalMode,
  resolveBrowserPortalMode,
} from '@/services/portalMode';

const ROLE_LABELS_KA: Record<string, string> = {
  ADMIN: 'სისტემური ადმინისტრატორი',
  HR: 'HR მენეჯერი',
  ANALYST: 'ანალიტიკოსი',
  LEGAL: 'იურისტი',
  OPERATOR: 'კრედიტ მენეჯერი',
  FIELD_OFFICER: 'ვიზიტორი',
  ACCOUNTANT: 'ბუღალტერი',
  CONTENT_MANAGER: 'კონტენტ მენეჯერი',
};

const PAGE_LABELS: Record<string, string> = {
  '/hr': 'HR პორტალი (კადრების დოსიე)',
  '/analyst': 'ანალიტიკოსის მთავარი კონსოლი',
  '/analyst/portfolio': 'პორტფელის განაწილება',
  '/analyst/staff': 'თანამშრომელთა რეესტრი',
  '/analyst/bonuses': 'ბონუსების მართვა',
  '/analyst/analytics': 'BI ანალიტიკა',
  '/analyst/written-off': 'ჩამოწერილი ვალები',
  '/legal': 'იურიდიული საქმეები',
  '/legal/bonuses': 'იურისტის ბონუსები',
  '/crm': 'კრედიტ მენეჯერის კონსოლი',
  '/crm/bonuses': 'კრედიტ მენეჯერის ბონუსები',
  '/field-officer': 'ვიზიტორის მარშრუტი',
  '/field-officer/bonuses': 'ვიზიტორის ბონუსები',
  '/accountant': 'ბუღალტერიის პორტალი',
  '/accountant/bonuses': 'ბუღალტრის ბონუსები',
  '/content-manager': 'კონტენტ მენეჯერის პორტალი (CMS)',
};

export default function StaffAccessGuard() {
  const pathname = usePathname() || '/';
  const [user, setUser] = useState<AuthUser | null>(null);
  const [mustChangePwd, setMustChangePwd] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);

  // First-login password change form
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdError, setPwdError] = useState('');

  const syncUserAndPermissions = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const token = authService.getToken();
    const localUser = authService.getCurrentUser();
    const imp = authService.getImpersonationInfo();

    if (!token || !localUser) {
      setUser(null);
      setMustChangePwd(false);
      setAccessDenied(false);
      return;
    }

    let current = localUser;
    try {
      const fresh = await authService.getMe();
      if (fresh) current = fresh;
    } catch {
      // Keep local snapshot if transient error; apiClient handles 401 expiry
    }

    setUser(current);

    const portalMode = resolveBrowserPortalMode();
    const dedicatedPortal = getDedicatedPortalConfig(portalMode);
    if (dedicatedPortal && current.role !== dedicatedPortal.role) {
      authService.clearSession();
      setUser(null);
      setMustChangePwd(false);
      setAccessDenied(false);
      if (pathname !== '/' && pathname !== '/portal-login') {
        window.location.href = '/?denied=role';
      }
      return;
    }

    if (imp.isImpersonating) {
      setMustChangePwd(false);
      setAccessDenied(false);
      return;
    }

    if (current.mustChangePassword) {
      setMustChangePwd(true);
      setAccessDenied(false);
      return;
    }
    setMustChangePwd(false);

    if (!dedicatedPortal && current.role === 'ADMIN') {
      setAccessDenied(false);
      return;
    }

    if (isOpsRole(current.role) && isOpsRoute(pathname)) {
      if (pathname === '/ops' || pathname.startsWith('/ops/')) {
        setAccessDenied(true);
        return;
      }
      const allowed = authService.canAccessPage(current, pathname);
      setAccessDenied(!allowed);
      return;
    }

    setAccessDenied(false);
  }, [pathname]);

  useEffect(() => {
    syncUserAndPermissions();
    const timer = setInterval(syncUserAndPermissions, 15000);
    window.addEventListener('focus', syncUserAndPermissions);
    window.addEventListener('impersonation-changed', syncUserAndPermissions);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', syncUserAndPermissions);
      window.removeEventListener('impersonation-changed', syncUserAndPermissions);
    };
  }, [syncUserAndPermissions]);

  const handleChangeInitialPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    if (newPassword.trim().length < 6) {
      setPwdError('ახალი პაროლი უნდა შედგებოდეს მინიმუმ 6 სიმბოლოსგან');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('პაროლები არ ემთხვევა ერთმანეთს');
      return;
    }

    setSavingPwd(true);
    try {
      const res = await authService.changeInitialPassword(newPassword.trim());
      setUser(res.user);
      setMustChangePwd(false);
      setNewPassword('');
      setConfirmPassword('');
      window.location.reload();
    } catch (err: any) {
      setPwdError(err?.message || 'პაროლის შეცვლა ვერ მოხერხდა');
    } finally {
      setSavingPwd(false);
    }
  };

  const handleLogout = async () => {
    await authService.logout();
    window.location.href = getStaffLoginPath();
  };

  if (mustChangePwd && user) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[110] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
      >
        <div className="max-w-md w-full bg-white rounded-3xl border border-blue-200 shadow-2xl overflow-hidden animate-fadeIn">
          <div className="px-6 py-5 bg-slate-900 text-white flex items-center gap-3.5">
            <div className="size-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-2xl">key</span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300 block">
                პირველი ავტორიზაცია • ერთჯერადი პაროლი
              </span>
              <h2 className="text-base font-extrabold leading-tight">
                შეიყვანეთ თქვენი მუდმივი პაროლი
              </h2>
            </div>
          </div>

          <form onSubmit={handleChangeInitialPassword} className="p-6 space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 leading-relaxed">
              ადმინისტრატორის მიერ გამოგზავნილი პაროლი იყო <strong>ერთჯერადი</strong>.
              გასაგრძელებლად დააყენეთ თქვენი პირადი უსაფრთხო პაროლი (მინ. 6 სიმბოლო).
            </div>

            {pwdError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {pwdError}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                ახალი მუდმივი პაროლი *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="მინიმუმ 6 სიმბოლო"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                გაიმეორეთ ახალი პაროლი *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="გაიმეორეთ პაროლი"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                გასვლა
              </button>
              <button
                type="submit"
                disabled={savingPwd}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md cursor-pointer disabled:opacity-50"
              >
                {savingPwd ? 'ინახება...' : 'პაროლის შენახვა & შესვლა'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (accessDenied && user) {
    const portalMode = resolveBrowserPortalMode();
    const allowedPages = (Array.isArray(user.allowedPages) ? user.allowedPages : []).filter((p) =>
      isRouteAllowedInPortalMode(p, portalMode),
    );
    const roleLabel = ROLE_LABELS_KA[user.role] || user.role;

    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-[105] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4"
      >
        <div className="max-w-lg w-full bg-white rounded-3xl border border-amber-200 shadow-2xl overflow-hidden animate-fadeIn">
          <div className="px-6 py-5 bg-slate-900 text-white flex items-center gap-3.5">
            <div className="size-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[26px]">gpp_bad</span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300 block">
                წვდომების კონტროლი • {roleLabel}
              </span>
              <h2 className="text-base font-extrabold leading-tight">
                ამ გვერდზე წვდომა შეზღუდულია
              </h2>
            </div>
          </div>

          <div className="p-6 space-y-4 text-xs text-slate-700">
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-semibold leading-relaxed">
              გვერდზე (<span className="font-mono">{pathname}</span>) წვდომა არ არის მინიჭებული ან შეწყვეტილია სისტემის ადმინისტრატორის მიერ.
            </div>

            {allowedPages.length > 0 ? (
              <div className="space-y-2">
                <span className="font-bold text-slate-800 block">
                  თქვენთვის დაშვებული გვერდები ({allowedPages.length}):
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {allowedPages.map((p) => (
                    <Link
                      key={p}
                      href={p}
                      className="px-3 py-2 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 font-semibold text-primary flex items-center justify-between gap-2 transition"
                    >
                      <span className="truncate">{PAGE_LABELS[p] || p}</span>
                      <span className="material-symbols-outlined text-sm shrink-0">arrow_forward</span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-rose-700 font-semibold">
                თქვენს ანგარიშზე ყველა გვერდზე წვდომა გაუქმებულია ადმინისტრატორის მიერ.
              </p>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">logout</span>
                <span>სისტემიდან გასვლა</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
