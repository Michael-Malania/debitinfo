'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { authService, bonusesService, BonusStaffRole, RoleBonusSummaryData } from '@/services';
import StaffNotificationBell from '@/components/chat/StaffNotificationBell';
import {
  getDedicatedPortalConfig,
  getStaffLoginPath,
  resolveBrowserPortalMode,
} from '@/services/portalMode';
import PaginationBar, { paginateItems } from '@/components/PaginationBar';

interface RoleBonusesPageShellProps {
  role: BonusStaffRole;
  portalTitle: string;
  portalSubtitle: string;
  portalIcon: string;
  homeHref: string;
  homeLabel: string;
  bonusesHref: string;
  recordsLabel: string;
}

export default function RoleBonusesPageShell({
  role,
  portalTitle,
  portalSubtitle,
  portalIcon,
  homeHref,
  homeLabel,
  bonusesHref,
  recordsLabel,
}: RoleBonusesPageShellProps) {
  const router = useRouter();
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<{ name?: string; email?: string; role?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<RoleBonusSummaryData | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const u = await authService.getCurrentUser();
        const portalMode = resolveBrowserPortalMode();
        const dedicatedPortal = getDedicatedPortalConfig(portalMode);
        if (!u) {
          router.push(`${getStaffLoginPath(portalMode)}?redirect=${encodeURIComponent(bonusesHref)}`);
          return;
        }
        if (dedicatedPortal && u.role !== dedicatedPortal.role) {
          authService.clearSession();
          window.location.href = '/?denied=role';
          return;
        }
        if (!authService.canAccessPage(u, bonusesHref) && (dedicatedPortal || u.role !== 'ANALYST')) {
          return;
        }
        setUser(u);
      } catch {
        router.push(`${getStaffLoginPath()}?redirect=${encodeURIComponent(bonusesHref)}`);
      } finally {
        setAuthChecking(false);
      }
    };
    checkAuth();
  }, [router, role, bonusesHref]);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await bonusesService.getMySummary(role);
      setSummary(res);
    } catch (err) {
      console.error(`Failed to fetch ${role} bonus statistics:`, err);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    if (!authChecking) {
      fetchSummary();
    }
  }, [authChecking, fetchSummary]);

  const handleLogout = async () => {
    await authService.logout();
    window.location.href = getStaffLoginPath();
  };

  const handleExportExcel = () => {
    const list = summary?.items || [];
    if (list.length === 0) {
      alert('ექსპორტისთვის ჩანაწერები არ მოიძებნა.');
      return;
    }
    const rows = list.map((item, idx) => ({
      '#': idx + 1,
      'საქმის N': item.caseNumber,
      'საფუძველი': item.reference,
      'მოვალე': item.debtorName,
      'პ/ნ ან ს/კ': item.identification,
      'კრედიტორი': item.creditorName,
      [summary?.baseAmountLabel || 'საბაზისო თანხა (₾)']: item.baseAmount,
      'ბონუსის განაკვეთი (%)': item.bonusPercent,
      'გამომუშავებული ბონუსი (₾)': item.earnedBonus,
      'თარიღი': item.resolvedAt ? new Date(item.resolvedAt).toISOString().split('T')[0] : '—',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'ბონუსები');
    XLSX.writeFile(
      wb,
      `debitinfo_${role.toLowerCase()}_bonuses_${new Date().toISOString().split('T')[0]}.xlsx`,
    );
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-bg-main flex flex-col items-center justify-center p-6">
        <span className="material-symbols-outlined text-4xl text-primary animate-spin mb-3">
          sync
        </span>
        <p className="text-sm font-semibold text-text-secondary">
          პორტალის ავტორიზაციის შემოწმება...
        </p>
      </div>
    );
  }

  const allItems = summary?.items || [];
  const { paginated: paginatedItems, safePage } = paginateItems(allItems, currentPage, pageSize);
  const maxBase = Math.max(1, ...allItems.map((c) => c.baseAmount || 0));

  return (
    <div className="bg-bg-main text-text-primary min-h-screen flex flex-col">
      {/* Shared Role Header matching LegalHeader */}
      <header className="sticky top-0 z-30 bg-surface-card border-b border-border-subtle px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <Link href={homeHref} className="flex items-center gap-3 group">
            <div className="size-9 bg-primary text-white rounded-lg flex items-center justify-center shadow-sm group-hover:bg-primary-hover transition-colors">
              <span className="material-symbols-outlined text-[20px]">{portalIcon}</span>
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight block leading-none text-text-primary">
                Debitinfo.GE
              </span>
              <span className="text-[11px] font-medium text-text-muted">{portalSubtitle}</span>
            </div>
          </Link>

          <nav className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-border-subtle">
            <Link
              href={homeHref}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 text-text-secondary hover:text-text-primary hover:bg-white transition-all"
            >
              <span className="material-symbols-outlined text-[16px]">{portalIcon}</span>
              <span>{homeLabel}</span>
            </Link>

            <Link
              href={bonusesHref}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 bg-emerald-600 text-white shadow-sm transition-all"
            >
              <span className="material-symbols-outlined text-[16px]">workspace_premium</span>
              <span>ბონუსები &amp; სტატისტიკა</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-white/20 text-white">
                {summary?.bonusPercent ?? 0}%
              </span>
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <StaffNotificationBell />
          <div className="text-right hidden sm:block">
            <p className="text-xs font-bold text-text-primary">
              {user?.name || user?.email || portalTitle}
            </p>
            <p className="text-[11px] text-text-muted">{portalSubtitle}</p>
          </div>
          <div className="size-9 rounded-full bg-blue-50 text-primary flex items-center justify-center font-bold text-xs border border-blue-200">
            {user?.name ? user.name.substring(0, 2).toUpperCase() : 'DI'}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="სისტემიდან გასვლა"
            className="p-1.5 text-text-muted hover:text-rose-600 rounded-md hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full bg-white flex flex-col">
        {/* Top Action & Title Strip */}
        <div className="px-4 sm:px-6 py-5 border-b border-border-subtle flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="size-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <span className="material-symbols-outlined text-[24px]">workspace_premium</span>
            </div>
            <div>
              <h1 className="text-headline-sm font-headline-sm font-bold text-text-primary">
                {portalTitle} — გამომუშავებული ბონუსები &amp; სტატისტიკა
              </h1>
              <p className="text-body-sm font-body-sm text-text-muted mt-0.5">
                {summary?.subtitle || portalSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchSummary}
              disabled={loading}
              className="h-9 px-3.5 rounded-xl bg-slate-50 border border-border-subtle text-text-secondary hover:bg-slate-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <span className={`material-symbols-outlined text-[17px] ${loading ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>განახლება</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px]">download</span>
              <span>Excel ექსპორტი (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border-b border-border-subtle divide-y sm:divide-y-0 sm:divide-x divide-border-subtle">
          <div className="p-5 bg-emerald-50/40">
            <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
              საერთო გამომუშავებული ბონუსი
            </span>
            <p className="text-3xl font-extrabold font-mono text-emerald-700 mt-1.5">
              {(summary?.totalEarnedBonus ?? 0).toLocaleString('ka-GE')} ₾
            </p>
            <span className="text-[11px] text-emerald-700/80 mt-1 block">
              ყველა შესრულებული ოპერაციიდან ერთად
            </span>
          </div>

          <div className="p-5">
            <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block">
              {summary?.baseAmountLabel || 'საბაზისო თანხა'}
            </span>
            <p className="text-3xl font-extrabold font-mono text-text-primary mt-1.5">
              {(summary?.totalBaseAmount ?? 0).toLocaleString('ka-GE')} ₾
            </p>
            <span className="text-[11px] text-text-muted mt-1 block">
              შესრულებული შედეგების ჯამი
            </span>
          </div>

          <div className="p-5">
            <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block">
              მოქმედი ბონუსის განაკვეთი
            </span>
            <p className="text-3xl font-extrabold font-mono text-primary mt-1.5">
              {summary?.bonusPercent ?? 0}%
            </p>
            <span className="text-[11px] text-text-muted mt-1 block">
              მართულია ანალიტიკოსის მიერ ({summary?.updatedBy || 'სისტემა'})
            </span>
          </div>

          <div className="p-5">
            <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block">
              {recordsLabel}
            </span>
            <p className="text-3xl font-extrabold font-mono text-text-primary mt-1.5">
              {summary?.totalRecords ?? 0}
            </p>
            <span className="text-[11px] text-text-muted mt-1 block">
              დასტურებული ჩანაწერები
            </span>
          </div>
        </div>

        {/* Visual Breakdown + Table */}
        <div className="p-4 sm:p-6 space-y-6 flex-1">
          {summary && summary.items.length > 0 && (
            <div className="rounded-2xl border border-border-subtle bg-slate-50/70 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-emerald-600">
                    bar_chart
                  </span>
                  <span>ბონუსების სტატისტიკა საქმეების მიხედვით</span>
                </h2>
                <span className="text-[11px] font-mono text-text-muted">
                  განაკვეთი: {summary.bonusPercent}%
                </span>
              </div>
              <div className="space-y-2.5">
                {paginatedItems.map((item) => {
                  const pct = Math.max(4, Math.round((item.baseAmount / maxBase) * 100));
                  return (
                    <div key={item.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-text-primary truncate max-w-[60%]">
                          #{item.caseNumber} • {item.debtorName}
                        </span>
                        <span className="font-mono text-text-secondary">
                          {item.baseAmount.toLocaleString('ka-GE')} ₾ →{' '}
                          <strong className="text-emerald-700">
                            +{item.earnedBonus.toLocaleString('ka-GE')} ₾
                          </strong>
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-white border border-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-500 to-teal-600 rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full-width Breakdown Table */}
          <div className="overflow-x-auto border border-border-subtle rounded-xl">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-border-subtle text-label-md font-label-md text-text-muted uppercase tracking-wider whitespace-nowrap">
                  <th className="py-3 px-4">საქმის N</th>
                  <th className="py-3 px-4">საფუძველი / ტიპი</th>
                  <th className="py-3 px-4">მოვალე</th>
                  <th className="py-3 px-4">კრედიტორი</th>
                  <th className="py-3 px-4 text-right">{summary?.baseAmountLabel || 'თანხა (₾)'}</th>
                  <th className="py-3 px-4 text-center">განაკვეთი</th>
                  <th className="py-3 px-4 text-right">დარიცხული ბონუსი</th>
                  <th className="py-3 px-4 text-right">თარიღი</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle text-xs bg-white">
                {loading && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-text-muted">
                      ბონუსების სტატისტიკა იტვირთება...
                    </td>
                  </tr>
                )}
                {!loading && (!summary || summary.items.length === 0) && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-text-muted">
                      დასრულებული ოპერაციები ბონუსის დასაანგარიშებლად ჯერ არ არის დაფიქსირებული.
                    </td>
                  </tr>
                )}
                {!loading &&
                  paginatedItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-primary whitespace-nowrap">
                        #{item.caseNumber}
                      </td>
                      <td className="py-3 px-4 text-text-secondary max-w-xs truncate" title={item.reference}>
                        <span className="font-semibold text-text-primary">{item.categoryLabel}</span>
                        <span className="block text-[10px] text-text-muted truncate">{item.reference}</span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-text-primary">
                        {item.debtorName}
                        <span className="block text-[10px] font-mono text-text-muted">
                          {item.identification}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-text-secondary">{item.creditorName}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-text-primary">
                        {item.baseAmount.toLocaleString('ka-GE')} ₾
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-primary border border-blue-200 font-mono font-bold text-[11px]">
                          {item.bonusPercent}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-extrabold text-emerald-700 text-sm">
                        +{item.earnedBonus.toLocaleString('ka-GE')} ₾
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-text-muted whitespace-nowrap">
                        {item.resolvedAt ? new Date(item.resolvedAt).toISOString().split('T')[0] : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {!loading && (
            <PaginationBar
              totalItems={allItems.length}
              shownCount={paginatedItems.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
}
