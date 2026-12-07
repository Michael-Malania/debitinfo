'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authService } from '@/services';
import {
  DedicatedPortalMode,
  getDedicatedPortalConfig,
  isRouteAllowedInPortalMode,
  resolveBrowserPortalMode,
  resolvePortalMode,
} from '@/services/portalMode';

export default function DedicatedPortalLoginPage() {
  const router = useRouter();
  const [portalMode, setPortalMode] = useState<DedicatedPortalMode>(() => resolvePortalMode());
  const [initializing, setInitializing] = useState<boolean>(
    () => !getDedicatedPortalConfig(resolvePortalMode()),
  );

  const [expiredParam, setExpiredParam] = useState(false);
  const [redirectParam, setRedirectParam] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  useEffect(() => {
    const detected = resolveBrowserPortalMode();
    setPortalMode(detected);

    const cfg = getDedicatedPortalConfig(detected);
    if (!cfg) {
      window.location.replace(detected === 'ops' ? '/' : '/ops');
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const expired = params.get('expired') === 'true';
    const denied = params.get('denied') === 'role';
    const redirect = params.get('redirect') || '';
    setExpiredParam(expired);
    setRedirectParam(redirect);

    if (expired || denied) {
      authService.clearSession();
      if (denied) {
        setLoginError(
          `ამ პორტალზე დაშვებულია მხოლოდ ${cfg.roleLabelKa}ს (${cfg.role}) ანგარიშით შესვლა.`,
        );
      }
      setInitializing(false);
      return;
    }

    const token = authService.getToken();
    const localUser = authService.getCurrentUser();
    if (token && localUser) {
      if (localUser.role === cfg.role) {
        router.replace(cfg.defaultRoute);
        return;
      }
      authService.clearSession();
    }
    setInitializing(false);
  }, [router]);

  const portalConfig = getDedicatedPortalConfig(portalMode);

  if (initializing || !portalConfig) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-slate-300">
        <span className="material-symbols-outlined text-4xl text-slate-400 animate-spin mb-3">
          sync
        </span>
        <p className="text-xs font-semibold tracking-wide">პორტალის ჩატვირთვა...</p>
      </div>
    );
  }

  const performLogin = async (rawIdentifier: string, rawPassword: string) => {
    setLoginError('');

    const cleanId = rawIdentifier.trim();
    if (!cleanId || !rawPassword) {
      setLoginError('გთხოვთ შეიყვანოთ ელფოსტა / პირადი ნომერი და პაროლი.');
      return;
    }

    setLoginLoading(true);
    try {
      const res = await authService.login(cleanId, rawPassword);
      const user = res?.user;

      if (!user || user.role !== portalConfig.role) {
        authService.clearSession();
        setLoginError(
          `წვდომა უარყოფილია — ამ დომეინზე შესვლა დაშვებულია მხოლოდ ${portalConfig.roleLabelKa}ს (${portalConfig.role}) ანგარიშით.`,
        );
        setLoginLoading(false);
        return;
      }

      if (
        !user.mustChangePassword &&
        Array.isArray(user.allowedPages) &&
        user.allowedPages.length === 0
      ) {
        authService.clearSession();
        setLoginError('თქვენს ანგარიშზე ამ პორტალზე წვდომა შეჩერებულია ადმინისტრატორის მიერ.');
        setLoginLoading(false);
        return;
      }

      const rawRedirect =
        redirectParam || new URLSearchParams(window.location.search).get('redirect') || '';
      const isValidRedirect =
        rawRedirect.startsWith('/') &&
        !rawRedirect.startsWith('//') &&
        rawRedirect !== '/' &&
        rawRedirect !== '/portal-login' &&
        isRouteAllowedInPortalMode(rawRedirect, portalConfig.mode) &&
        (user.mustChangePassword || authService.canAccessPage(user, rawRedirect));

      const destination = isValidRedirect ? rawRedirect : portalConfig.defaultRoute;
      window.location.href = destination;
    } catch (err: any) {
      setLoginError(err?.message || 'ავტორიზაცია ვერ მოხერხდა. გადაამოწმეთ მონაცემები.');
      setLoginLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(loginIdentifier, loginPassword);
  };

  const handleDemoPreset = async (autoSubmit: boolean) => {
    setLoginIdentifier(portalConfig.demoEmail);
    setLoginPassword(portalConfig.demoPassword);
    setLoginError('');
    if (autoSubmit) {
      await performLogin(portalConfig.demoEmail, portalConfig.demoPassword);
    }
  };

  const isExpiredBanner = expiredParam && !loginError;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between p-4 sm:p-8 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none opacity-25 bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.14),_transparent_55%)]" />

      <div />

      <div className="relative z-10 w-full max-w-md mx-auto">
        <div className="bg-white text-slate-900 rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className={`bg-gradient-to-r ${portalConfig.accentGradient} px-7 py-6 text-white`}>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="size-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[22px]">
                    {portalConfig.icon}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/80 block leading-none">
                    Debitinfo.GE
                  </span>
                  <span className="text-[11px] font-medium text-white/90">
                    {portalConfig.badgeText}
                  </span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold uppercase tracking-wider">
                {portalConfig.roleLabelKa}
              </span>
            </div>

            <h1 className="text-xl font-extrabold tracking-tight leading-snug">
              {portalConfig.portalTitle}
            </h1>
            <p className="text-xs text-white/85 mt-1 leading-relaxed">
              {portalConfig.portalSubtitle}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-7 space-y-4">
            {isExpiredBanner && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[18px] text-amber-600 shrink-0">
                  schedule
                </span>
                <span>თქვენი სესიის ვადა ამოიწურა. გთხოვთ ხელახლა გაიაროთ ავტორიზაცია.</span>
              </div>
            )}

            {loginError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[18px] text-rose-600 shrink-0">
                  gpp_bad
                </span>
                <span>{loginError}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="portal-identifier"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                ელფოსტა ან პირადი ნომერი *
              </label>
              <div className="relative">
                <span className="material-symbols-outlined text-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2">
                  person
                </span>
                <input
                  id="portal-identifier"
                  type="text"
                  autoComplete="username"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="name@debitinfo.ge"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500 transition-all"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="portal-password"
                className="block text-xs font-bold text-slate-700 mb-1.5"
              >
                პაროლი *
              </label>
              <div className="relative">
                <span className="material-symbols-outlined text-[18px] text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2">
                  lock
                </span>
                <input
                  id="portal-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-500 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  aria-label="პაროლის ჩვენება"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className={`w-full py-3 rounded-xl ${portalConfig.buttonGradient} text-white font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60`}
            >
              <span className={`material-symbols-outlined text-[19px] ${loginLoading ? 'animate-spin' : ''}`}>
                {loginLoading ? 'sync' : 'login'}
              </span>
              <span>{loginLoading ? 'მიმდინარეობს შესვლა...' : 'პორტალში შესვლა'}</span>
            </button>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  სწრაფი ტესტირება (Demo Preset)
                </span>
                <span className="text-[11px] font-medium text-slate-500">
                  {portalConfig.demoDisplayName}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loginLoading}
                  onClick={() => handleDemoPreset(true)}
                  className={`flex-1 px-3 py-2 rounded-lg border font-bold text-xs transition shadow-2xs cursor-pointer disabled:opacity-50 ${portalConfig.demoButtonClass}`}
                >
                  {portalConfig.demoButtonLabel}
                </button>
                <button
                  type="button"
                  disabled={loginLoading}
                  onClick={() => handleDemoPreset(false)}
                  title="მხოლოდ ველების შევსება"
                  className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs transition cursor-pointer disabled:opacity-50"
                >
                  შევსება
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-[11px] text-slate-500">
              <span className="material-symbols-outlined text-[16px] text-slate-400 shrink-0">
                verified_user
              </span>
              <span>
                იზოლირებული წვდომა • დაშვებულია მხოლოდ {portalConfig.roleLabelKa}ს ანგარიში.
              </span>
            </div>
          </form>
        </div>
      </div>

      <footer className="relative z-10 text-center text-[11px] text-slate-500 pt-6">
        © 2026 Debitinfo.GE • დახურული კორპორატიული პორტალი
      </footer>
    </div>
  );
}
