'use client';

import React from 'react';
import Link from 'next/link';
import StaffNotificationBell from '@/components/chat/StaffNotificationBell';

interface LegalHeaderProps {
  activeNav: 'registry' | 'bonuses';
  user: { name?: string; email?: string; role?: string } | null;
  onLogout: () => void;
  bonusPercent?: number;
}

/**
 * Shared top navigation header for Legal Department portal routes (/legal and /legal/bonuses).
 */
export default function LegalHeader({
  activeNav,
  user,
  onLogout,
  bonusPercent,
}: LegalHeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-surface-card border-b border-border-subtle px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-4 sm:gap-6">
        <Link href="/legal" className="flex items-center gap-3 group">
          <div className="size-9 bg-primary text-white rounded-lg flex items-center justify-center shadow-sm group-hover:bg-primary-hover transition-colors">
            <span className="material-symbols-outlined text-[20px]">gavel</span>
          </div>
          <div>
            <span className="font-bold text-lg tracking-tight block leading-none text-text-primary">
              Debitinfo.GE
            </span>
            <span className="text-[11px] font-medium text-text-muted">
              იურიდიული დეპარტამენტის პორტალი
            </span>
          </div>
        </Link>

        {/* Dedicated Navigation Buttons: Case Registry vs Earned Bonuses */}
        <nav className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-border-subtle">
          <Link
            href="/legal"
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
              activeNav === 'registry'
                ? 'bg-primary text-white shadow-sm'
                : 'text-text-secondary hover:text-text-primary hover:bg-white'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">balance</span>
            <span>საქმეების რეესტრი</span>
          </Link>

          <Link
            href="/legal/bonuses"
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
              activeNav === 'bonuses'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-text-secondary hover:text-text-primary hover:bg-white'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">workspace_premium</span>
            <span>ბონუსები &amp; სტატისტიკა</span>
            {typeof bonusPercent === 'number' && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                  activeNav === 'bonuses'
                    ? 'bg-white/20 text-white'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}
              >
                {bonusPercent}%
              </span>
            )}
          </Link>
        </nav>
      </div>

      <div className="flex items-center gap-3">
        <StaffNotificationBell />
        <div className="text-right hidden sm:block">
          <p className="text-xs font-bold text-text-primary">
            {user?.name || 'მთავარი იურისტი'}
          </p>
          <p className="text-[11px] text-text-muted">
            {user?.role === 'ADMIN' ? 'HR / სისტემური ადმინისტრატორი' : 'სასამართლო წარმომადგენლობა'}
          </p>
        </div>
        <div className="size-9 rounded-full bg-blue-50 text-primary flex items-center justify-center font-bold text-xs border border-blue-200">
          {user?.name ? user.name.substring(0, 2).toUpperCase() : 'იუ'}
        </div>
        <button
          type="button"
          onClick={onLogout}
          title="სისტემიდან გასვლა"
          className="p-1.5 text-text-muted hover:text-rose-600 rounded-md hover:bg-rose-50 transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">logout</span>
        </button>
      </div>
    </header>
  );
}
