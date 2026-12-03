'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { authService } from '@/services';

export type HrSidebarViewType = 'ALL' | 'PENDING' | 'TERMINATED';

interface HrSidebarProps {
  activeFilter?: string;
  onSelectFilter?: (filter: HrSidebarViewType) => void;
  onOpenRegisterModal?: () => void;
  totalCount?: number;
  pendingCount?: number;
  terminatedCount?: number;
  isOpen?: boolean;
  onToggleOpen?: () => void;
  isExternalShell?: boolean;
  onUnpinShell?: () => void;
}

const STORAGE_KEY = 'debitinfo_hr_sidebar_open';
export const HR_PINNED_SESSION_KEY = 'debitinfo_hr_sidebar_pinned';

interface OperationalModuleLink {
  href: string;
  label: string;
  icon: string;
  iconColorClass: string;
  badge?: string;
}

const OPERATIONAL_MODULES: OperationalModuleLink[] = [
  {
    href: '/ops',
    label: 'ადმინის კონსოლი (წვდომები)',
    icon: 'admin_panel_settings',
    iconColorClass: 'text-emerald-700',
    badge: 'ADMIN',
  },
  {
    href: '/analyst',
    label: 'ანალიტიკა & Excel',
    icon: 'query_stats',
    iconColorClass: 'text-sky-600',
  },
  {
    href: '/crm',
    label: 'ქოლ-ცენტრი & CRM',
    icon: 'headset_mic',
    iconColorClass: 'text-purple-600',
  },
  {
    href: '/field-officer',
    label: 'საველე ვიზიტები',
    icon: 'pin_drop',
    iconColorClass: 'text-amber-600',
  },
  {
    href: '/legal',
    label: 'იურიდიული საქმეები',
    icon: 'gavel',
    iconColorClass: 'text-rose-600',
  },
  {
    href: '/accountant',
    label: 'ბუღალტერია & გადახდები',
    icon: 'account_balance_wallet',
    iconColorClass: 'text-teal-700',
  },
  {
    href: '/content-manager',
    label: 'კონტენტ მენეჯერი (CMS)',
    icon: 'edit_document',
    iconColorClass: 'text-violet-600',
  },
];

export default function HrSidebar({
  activeFilter = 'ALL',
  onSelectFilter,
  onOpenRegisterModal,
  totalCount,
  pendingCount = 0,
  terminatedCount = 0,
  isOpen: controlledIsOpen,
  onToggleOpen,
  isExternalShell = false,
  onUnpinShell,
}: HrSidebarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [internalIsOpen, setInternalIsOpen] = useState<boolean>(true);
  const [currentUser, setCurrentUser] = useState<any>(null);

  useEffect(() => {
    setCurrentUser(authService.getCurrentUser());
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved !== null) {
        setInternalIsOpen(saved === 'true');
      }
    } catch {
      // ignore storage errors
    }
  }, [pathname]);

  const isOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;

  const handleToggle = () => {
    if (onToggleOpen) {
      onToggleOpen();
    } else {
      const next = !isOpen;
      setInternalIsOpen(next);
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
    }
  };

  const pinHrNavigationContext = () => {
    try {
      sessionStorage.setItem(HR_PINNED_SESSION_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleStaffManagementClick = (filter: HrSidebarViewType) => {
    pinHrNavigationContext();
    if (pathname === '/hr' && onSelectFilter) {
      onSelectFilter(filter);
    } else {
      const query = filter !== 'ALL' ? `?filter=${filter}` : '';
      router.push(`/hr${query}`);
    }
  };

  const handleRegisterClick = () => {
    pinHrNavigationContext();
    if (pathname === '/hr' && onOpenRegisterModal) {
      onOpenRegisterModal();
    } else {
      router.push('/hr?register=1');
    }
  };

  const permittedModules = OPERATIONAL_MODULES.filter((mod) => {
    if (!currentUser) return false;
    if (currentUser.role === 'ADMIN') return true;
    return authService.canAccessPage(currentUser, mod.href);
  });

  // Collapsed compact state (matches AnalystSidebar rail)
  if (!isOpen) {
    return (
      <aside className="w-[64px] bg-surface-card border-r border-border-subtle flex-shrink-0 flex flex-col items-center py-4 px-2 transition-all duration-200 select-none z-30">
        <div className="flex flex-col items-center gap-2 w-full">
          <button
            type="button"
            onClick={handleToggle}
            className="w-10 h-10 rounded-xl bg-primary/10 hover:bg-primary hover:text-white text-primary flex items-center justify-center transition-all cursor-pointer shadow-2xs"
            title="საოპერაციო მოდულების გაშლა"
          >
            <span className="material-symbols-outlined text-[22px]">menu</span>
          </button>

          <div className="w-8 h-px bg-border-subtle my-1" />

          {/* Staff Management */}
          <button
            type="button"
            onClick={() => handleStaffManagementClick('ALL')}
            title="თანამშრომელთა მართვა"
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              pathname === '/hr' && activeFilter !== 'PENDING' && activeFilter !== 'TERMINATED'
                ? 'bg-primary-container text-white shadow-sm'
                : 'text-slate-700 hover:text-primary hover:bg-slate-100'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">badge</span>
            {typeof totalCount === 'number' && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-primary text-white text-[10px] font-mono font-bold flex items-center justify-center border border-white">
                {totalCount}
              </span>
            )}
          </button>

          {/* Pending Admin Approval */}
          <button
            type="button"
            onClick={() => handleStaffManagementClick('PENDING')}
            title={`დადასტურების მოლოდინში (${pendingCount})`}
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              pathname === '/hr' && activeFilter === 'PENDING'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-amber-700 hover:bg-amber-50'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">hourglass_top</span>
            {pendingCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-4.5 px-1 rounded-full bg-amber-600 text-white text-[10px] font-mono font-bold flex items-center justify-center border border-white">
                {pendingCount}
              </span>
            )}
          </button>

          {/* Terminated Staff */}
          <button
            type="button"
            onClick={() => handleStaffManagementClick('TERMINATED')}
            title={`გაშვებული შტატი (${terminatedCount})`}
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
              pathname === '/hr' && activeFilter === 'TERMINATED'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-rose-700 hover:bg-rose-50'
            }`}
          >
            <span className="material-symbols-outlined text-[20px]">person_off</span>
            {terminatedCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-4.5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center justify-center border border-white">
                {terminatedCount}
              </span>
            )}
          </button>

          {permittedModules.map((mod) => {
            const active = pathname === mod.href || pathname.startsWith(`${mod.href}/`);
            return (
              <Link
                key={mod.href}
                href={mod.href}
                onClick={pinHrNavigationContext}
                title={mod.label}
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-all ${
                  active
                    ? 'bg-primary text-white shadow-sm'
                    : `${mod.iconColorClass} hover:bg-slate-100`
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">{mod.icon}</span>
              </Link>
            );
          })}

          <div className="w-8 h-px bg-border-subtle my-1" />

          {/* + New Employee Registration CTA */}
          <button
            type="button"
            onClick={handleRegisterClick}
            title="+ ახალი თანამშრომლის რეგისტრაცია"
            className="w-10 h-10 rounded-xl bg-primary-container hover:bg-[#0A37CA] text-white flex items-center justify-center shadow-sm transition-all cursor-pointer hover:scale-105 active:scale-95"
          >
            <span className="material-symbols-outlined text-[20px]">person_add</span>
          </button>
        </div>
      </aside>
    );
  }

  // Expanded state
  return (
    <aside className="w-[268px] bg-surface-card border-r border-border-subtle flex-shrink-0 flex flex-col justify-between py-5 px-3 transition-all duration-200 select-none z-30">
      <div className="space-y-5">
        <div>
          {/* Header with Collapse Button */}
          <div className="px-2 pb-2.5 flex items-center justify-between">
            <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider">
              საოპერაციო მოდულები
            </span>
            <button
              type="button"
              onClick={handleToggle}
              className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
              title="გვერდითა მენიუს ჩაკეცვა"
            >
              <span className="material-symbols-outlined text-[20px]">menu_open</span>
            </button>
          </div>

          <nav className="space-y-1">
            {/* 1. Staff Management */}
            <button
              type="button"
              onClick={() => handleStaffManagementClick('ALL')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-body-md font-semibold text-left transition cursor-pointer ${
                pathname === '/hr' && activeFilter !== 'PENDING' && activeFilter !== 'TERMINATED'
                  ? 'bg-primary-container text-white shadow-sm'
                  : 'text-slate-700 hover:text-primary hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[20px]">badge</span>
                <span>თანამშრომელთა მართვა</span>
              </div>
              {typeof totalCount === 'number' && (
                <span
                  className={`px-1.5 py-0.2 rounded text-[11px] font-mono font-bold ${
                    pathname === '/hr' && activeFilter !== 'PENDING' && activeFilter !== 'TERMINATED'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {totalCount}
                </span>
              )}
            </button>

            {/* 2. Pending Admin Approval Filter */}
            <button
              type="button"
              onClick={() => handleStaffManagementClick('PENDING')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-left transition cursor-pointer ${
                pathname === '/hr' && activeFilter === 'PENDING'
                  ? 'bg-amber-600 text-white shadow-sm font-semibold'
                  : 'text-slate-700 hover:text-amber-800 hover:bg-amber-50/70'
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`material-symbols-outlined text-[19px] ${
                    pathname === '/hr' && activeFilter === 'PENDING' ? 'text-white' : 'text-amber-600'
                  }`}
                >
                  hourglass_top
                </span>
                <span>დადასტურების მოლოდინში</span>
              </div>
              <span
                className={`px-1.5 py-0.2 rounded text-[11px] font-mono font-bold ${
                  pathname === '/hr' && activeFilter === 'PENDING'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {pendingCount}
              </span>
            </button>

            {/* 3. Terminated Staff Filter */}
            <button
              type="button"
              onClick={() => handleStaffManagementClick('TERMINATED')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-left transition cursor-pointer ${
                pathname === '/hr' && activeFilter === 'TERMINATED'
                  ? 'bg-rose-600 text-white shadow-sm font-semibold'
                  : 'text-slate-700 hover:text-rose-700 hover:bg-rose-50/70'
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`material-symbols-outlined text-[19px] ${
                    pathname === '/hr' && activeFilter === 'TERMINATED' ? 'text-white' : 'text-rose-600'
                  }`}
                >
                  person_off
                </span>
                <span>გაშვებული შტატი</span>
              </div>
              <span
                className={`px-1.5 py-0.2 rounded text-[11px] font-mono font-bold ${
                  pathname === '/hr' && activeFilter === 'TERMINATED'
                    ? 'bg-white/20 text-white'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {terminatedCount}
              </span>
            </button>

            {/* Primary CTA moved from top-right header into left Operational Modules list */}
            <div className="pt-2.5 pb-1">
              <button
                type="button"
                onClick={handleRegisterClick}
                className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-primary-container hover:bg-[#0A37CA] text-white font-semibold text-xs shadow-sm shadow-primary/20 transition-all cursor-pointer active:scale-95"
              >
                <span className="material-symbols-outlined text-[18px]">person_add</span>
                <span>+ ახალი თანამშრომლის რეგისტრაცია</span>
              </button>
            </div>

            {permittedModules.length > 0 && (
              <>
                <div className="pt-3 pb-1 px-2 text-[10px] font-semibold text-text-muted uppercase tracking-wider">
                  სხვა საოპერაციო მოდულები
                </div>
                {permittedModules.map((mod) => {
                  const active = pathname === mod.href || pathname.startsWith(`${mod.href}/`);
                  return (
                    <Link
                      key={mod.href}
                      href={mod.href}
                      onClick={pinHrNavigationContext}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg transition text-sm font-medium ${
                        active
                          ? 'bg-primary text-white shadow-sm font-semibold'
                          : 'text-slate-700 hover:text-primary hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`material-symbols-outlined text-[19px] shrink-0 ${
                            active ? 'text-white' : mod.iconColorClass
                          }`}
                        >
                          {mod.icon}
                        </span>
                        <span className="truncate">{mod.label}</span>
                      </div>
                      {mod.badge ? (
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-mono font-bold ${
                            active ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {mod.badge}
                        </span>
                      ) : (
                        <span
                          className={`material-symbols-outlined text-[15px] ${
                            active ? 'text-white' : 'text-text-muted'
                          }`}
                        >
                          open_in_new
                        </span>
                      )}
                    </Link>
                  );
                })}
              </>
            )}
          </nav>
        </div>
      </div>

      {/* Bottom Info / Unpin Control when opened outside /hr */}
      <div className="space-y-2">
        {isExternalShell && onUnpinShell && (
          <button
            type="button"
            onClick={onUnpinShell}
            className="w-full px-3 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 text-xs text-text-muted hover:text-text-primary flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <span className="material-symbols-outlined text-[15px]">close</span>
            <span>HR პანელის ჩამოხსნა</span>
          </button>
        )}
        <div className="p-3 bg-slate-50 rounded-xl border border-border-subtle text-[11px] text-text-muted leading-relaxed">
          <div className="font-semibold text-text-primary flex items-center gap-1.5 mb-1">
            <span className="material-symbols-outlined text-indigo-600 text-[16px]">diversity_3</span>
            HR სამუშაო იერარქია
          </div>
          HR არეგისტრირებს თანამშრომელს და მართავს სტატუსებს; წვდომებსა და პაროლებს ადასტურებს <strong>ადმინისტრატორი</strong>.
        </div>
      </div>
    </aside>
  );
}
