'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import {
  authService,
  bonusesService,
  AnalystBonusesOverview,
  BonusStaffRole,
} from '@/services';
import AnalystSidebar from '@/components/analyst/AnalystSidebar';
import PaginationBar, { paginateItems } from '@/components/PaginationBar';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';
import MonitoringReadOnlyAlert from '@/components/MonitoringReadOnlyAlert';
import StaffNotificationBell from '@/components/chat/StaffNotificationBell';

const ROLE_CARDS_META: Array<{
  role: BonusStaffRole;
  icon: string;
  accentBg: string;
  accentText: string;
  accentBorder: string;
}> = [
  {
    role: 'LEGAL',
    icon: 'gavel',
    accentBg: 'bg-blue-50',
    accentText: 'text-blue-700',
    accentBorder: 'border-blue-200',
  },
  {
    role: 'FIELD_OFFICER',
    icon: 'directions_walk',
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-700',
    accentBorder: 'border-emerald-200',
  },
  {
    role: 'OPERATOR',
    icon: 'support_agent',
    accentBg: 'bg-indigo-50',
    accentText: 'text-indigo-700',
    accentBorder: 'border-indigo-200',
  },
  {
    role: 'ACCOUNTANT',
    icon: 'account_balance_wallet',
    accentBg: 'bg-amber-50',
    accentText: 'text-amber-700',
    accentBorder: 'border-amber-200',
  },
];

export default function AnalystBonusesManagementPage() {
  const router = useRouter();
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [authorized, setAuthorized] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState<AnalystBonusesOverview | null>(null);
  const [activeRoleTab, setActiveRoleTab] = useState<BonusStaffRole>('LEGAL');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [rateInputs, setRateInputs] = useState<Record<BonusStaffRole, string>>({
    LEGAL: '5',
    FIELD_OFFICER: '3',
    OPERATOR: '2',
    ACCOUNTANT: '1',
  });
  const [savingRole, setSavingRole] = useState<BonusStaffRole | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const user = authService.getCurrentUser();
    if (!user) {
      router.replace('/ops?redirect=/analyst/bonuses');
      return;
    }
    if (!authService.canAccessPage(user, '/analyst/bonuses')) {
      return;
    }
    setCurrentUser(user);
    setAuthorized(true);
  }, [router]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await bonusesService.getAnalystOverview();
      setOverview(data);
      if (data?.configs) {
        const nextRates: Record<BonusStaffRole, string> = {
          LEGAL: '5',
          FIELD_OFFICER: '3',
          OPERATOR: '2',
          ACCOUNTANT: '1',
        };
        data.configs.forEach((c) => {
          nextRates[c.role] = String(c.bonusPercent);
        });
        setRateInputs(nextRates);
      }
    } catch (err) {
      console.error('Failed to load analyst bonuses overview:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authorized) {
      loadOverview();
    }
  }, [authorized, loadOverview]);

  const handleSaveRoleRate = async (role: BonusStaffRole) => {
    const val = Number(rateInputs[role]);
    if (Number.isNaN(val) || val < 0 || val > 100) {
      alert('გთხოვთ მიუთითოთ ბონუსის ვალიდური პროცენტი 0-დან 100-მდე.');
      return;
    }
    setSavingRole(role);
    try {
      const updated = await bonusesService.updateRoleConfig(role, val);
      await loadOverview();
      const roleTitle = overview?.byRole?.[role]?.roleTitle || role;
      setToast(
        `${roleTitle}: ბონუსის განაკვეთი (${updated.bonusPercent}%) წარმატებით განახლდა და აისახა ყველა ჩანაწერზე!`,
      );
      setTimeout(() => setToast(null), 5000);
    } catch (err: any) {
      alert(err?.message || 'პროცენტის შენახვა ვერ მოხერხდა');
    } finally {
      setSavingRole(null);
    }
  };

  const handleExportActiveRole = () => {
    const roleData = overview?.byRole?.[activeRoleTab];
    const items = roleData?.items || [];
    if (items.length === 0) {
      alert('ექსპორტისთვის ჩანაწერები არ მოიძებნა.');
      return;
    }
    const rows = items.map((item, idx) => ({
      '#': idx + 1,
      'დეპარტამენტი': roleData?.roleTitle || activeRoleTab,
      'თანამშრომელი': item.employeeName,
      'საქმის N': item.caseNumber,
      'საფუძველი': item.reference,
      'მოვალე': item.debtorName,
      'კრედიტორი': item.creditorName,
      [roleData?.baseAmountLabel || 'თანხა (₾)']: item.baseAmount,
      'ბონუსი (%)': item.bonusPercent,
      'დარიცხული ბონუსი (₾)': item.earnedBonus,
      'თარიღი': item.resolvedAt ? new Date(item.resolvedAt).toISOString().split('T')[0] : '—',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'ბონუსების ანგარიშგება');
    XLSX.writeFile(
      wb,
      `debitinfo_analyst_bonuses_${activeRoleTab.toLowerCase()}_${new Date().toISOString().split('T')[0]}.xlsx`,
    );
  };

  if (!authorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const activeSummary = overview?.byRole?.[activeRoleTab] || null;
  const activeItems = activeSummary?.items || [];
  const { paginated: paginatedActiveItems, safePage } = paginateItems(
    activeItems,
    currentPage,
    pageSize,
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-body-md antialiased">
      {/* Top Header */}
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs">
        <div className="w-full px-4 lg:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link href="/analyst" className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center text-white shadow-sm">
                <span className="material-symbols-outlined text-[20px]">workspace_premium</span>
              </div>
              <div className="flex flex-col">
                <div className="flex items-baseline">
                  <span className="text-headline-sm font-bold text-primary tracking-tight">Debitinfo</span>
                  <span className="text-headline-sm font-bold text-secondary-container">.GE</span>
                </div>
              </div>
            </Link>
            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-slate-200">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold uppercase tracking-wider">
                ბონუსებისა &amp; სტატისტიკის მართვა
              </span>
              <span className="text-xs text-slate-400">
                იურისტები, ვიზიტორები, კრედიტ მენეჯერები &amp; ბუღალტრები
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/analyst"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
            >
              <span className="material-symbols-outlined text-base text-slate-500">arrow_back</span>
              <span>მთავარ კონსოლზე დაბრუნება</span>
            </Link>
            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <span className={`material-symbols-outlined text-base text-primary ${loading ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>განახლება</span>
            </button>
            <StaffNotificationBell />
            <div className="hidden lg:flex items-center gap-2 pl-2 border-l border-slate-200 text-xs font-semibold text-slate-700">
              <span>{currentUser?.name || currentUser?.email || 'ანალიტიკოსი'}</span>
            </div>
          </div>
        </div>
      </header>

      <div className="flex-1 flex w-full overflow-hidden">
        <AnalystSidebar
          activeView="bonuses"
          isOpen={isSidebarOpen}
          onToggleOpen={() => setIsSidebarOpen((p) => !p)}
        />

        <main className="flex-1 overflow-y-auto px-4 lg:px-8 py-6 space-y-6">
          <MonitoringReadOnlyAlert />
          {toast && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2 shadow-2xs animate-fadeIn">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-emerald-600 text-lg">check_circle</span>
                <span>{toast}</span>
              </div>
              <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </div>
          )}

          {/* Global KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-2xs bg-gradient-to-br from-emerald-50/50 to-white">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider block">
                ჯამური საბონუსე ფონდი (4 დეპარტამენტი)
              </span>
              <p className="text-3xl font-extrabold font-mono text-emerald-700 mt-1.5">
                {(overview?.overall.totalEarnedBonus ?? 0).toLocaleString('ka-GE')} ₾
              </p>
              <span className="text-xs text-emerald-700/80 mt-1 block">
                ყველა როლის დარიცხული ბონუსების ჯამი
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                საერთო საბაზისო ბრუნვა / ამოღება
              </span>
              <p className="text-3xl font-extrabold font-mono text-slate-900 mt-1.5">
                {(overview?.overall.totalBaseAmount ?? 0).toLocaleString('ka-GE')} ₾
              </p>
              <span className="text-xs text-slate-500 mt-1 block">
                ამოღებული, დაფარული და დადასტურებული თანხები
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                დაბონუსებული ოპერაციების რაოდენობა
              </span>
              <p className="text-3xl font-extrabold font-mono text-primary mt-1.5">
                {overview?.overall.totalRecords ?? 0}
              </p>
              <span className="text-xs text-slate-500 mt-1 block">
                საქმეები, ვიზიტები, PTP და ქვითრები
              </span>
            </div>
          </div>

          {/* 4 Role Configuration Cards — Analyst sets Bonus % for each department */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {ROLE_CARDS_META.map((meta) => {
              const roleSum = overview?.byRole?.[meta.role];
              const isSelected = activeRoleTab === meta.role;
              const isSaving = savingRole === meta.role;

              return (
                <div
                  key={meta.role}
                  onClick={() => {
                    setActiveRoleTab(meta.role);
                    setCurrentPage(1);
                  }}
                  className={`bg-white rounded-2xl border p-5 shadow-2xs transition cursor-pointer flex flex-col justify-between gap-4 ${
                    isSelected
                      ? 'border-primary ring-2 ring-primary/15'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className={`size-10 rounded-xl ${meta.accentBg} ${meta.accentText} border ${meta.accentBorder} flex items-center justify-center`}>
                        <span className="material-symbols-outlined text-[20px]">{meta.icon}</span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-xs font-extrabold">
                        {(roleSum?.totalEarnedBonus ?? 0).toLocaleString('ka-GE')} ₾
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {roleSum?.roleTitle || meta.role}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {roleSum?.totalRecords ?? 0} ოპერაცია • ბაზა:{' '}
                        <strong className="font-mono text-slate-700">
                          {(roleSum?.totalBaseAmount ?? 0).toLocaleString('ka-GE')} ₾
                        </strong>
                      </p>
                    </div>
                  </div>

                  {/* Rate Editor per Role */}
                  <div
                    className="pt-3 border-t border-slate-100 flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="relative flex-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={rateInputs[meta.role]}
                        onChange={(e) =>
                          setRateInputs((prev) => ({ ...prev, [meta.role]: e.target.value }))
                        }
                        className="w-full h-9 pl-3 pr-7 rounded-xl bg-slate-50 border border-slate-200 font-mono text-sm font-extrabold text-slate-900 outline-none focus:border-primary"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                        %
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isSaving || isMonitoringMode}
                      title={disabledTitle}
                      onClick={() => handleSaveRoleRate(meta.role)}
                      className="h-9 px-3.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                    >
                      {isSaving ? '...' : 'შენახვა'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Role Employee Leaderboard & Detailed Records Table */}
          {activeSummary && (
            <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <span>{activeSummary.roleTitle} — თანამშრომლების სტატისტიკა და ჩარიცხვები</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-primary border border-blue-200 font-mono text-xs font-bold">
                      {activeSummary.bonusPercent}%
                    </span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">{activeSummary.subtitle}</p>
                </div>

                <button
                  type="button"
                  onClick={handleExportActiveRole}
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
                >
                  <span className="material-symbols-outlined text-[17px]">download</span>
                  <span>Excel ექსპორტი (.xlsx)</span>
                </button>
              </div>

              {/* Per-Employee Summary Pills */}
              {activeSummary.byEmployee.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeSummary.byEmployee.map((emp) => (
                    <div
                      key={emp.employeeId}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{emp.employeeName}</p>
                        <p className="text-[11px] text-slate-500">
                          {emp.recordsCount} ოპერაცია • ბაზა:{' '}
                          <span className="font-mono font-semibold text-slate-700">
                            {emp.totalBaseAmount.toLocaleString('ka-GE')} ₾
                          </span>
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-mono text-xs font-extrabold text-emerald-700 shrink-0">
                        +{emp.totalEarnedBonus.toLocaleString('ka-GE')} ₾
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Detailed Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px] font-bold uppercase whitespace-nowrap">
                      <th className="py-3 px-4">თანამშრომელი</th>
                      <th className="py-3 px-4">საქმის N</th>
                      <th className="py-3 px-4">საფუძველი</th>
                      <th className="py-3 px-4">მოვალე</th>
                      <th className="py-3 px-4">კრედიტორი</th>
                      <th className="py-3 px-4 text-right">{activeSummary.baseAmountLabel}</th>
                      <th className="py-3 px-4 text-center">განაკვეთი</th>
                      <th className="py-3 px-4 text-right">ბონუსი</th>
                      <th className="py-3 px-4 text-right">თარიღი</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {activeItems.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-10 text-center text-slate-400">
                          ამ დეპარტამენტში დაბონუსებული ოპერაციები ჯერ არ ფიქსირდება.
                        </td>
                      </tr>
                    ) : (
                      paginatedActiveItems.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50 whitespace-nowrap">
                          <td className="py-3 px-4 font-bold text-slate-900">{item.employeeName}</td>
                          <td className="py-3 px-4 font-mono font-bold text-primary">
                            #{item.caseNumber}
                          </td>
                          <td className="py-3 px-4 text-slate-600 max-w-[200px] truncate" title={item.reference}>
                            {item.reference}
                          </td>
                          <td className="py-3 px-4 text-slate-800">{item.debtorName}</td>
                          <td className="py-3 px-4 text-slate-600">{item.creditorName}</td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                            {item.baseAmount.toLocaleString('ka-GE')} ₾
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-primary border border-blue-200 font-mono text-[11px] font-bold">
                              {item.bonusPercent}%
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-extrabold text-emerald-700">
                            +{item.earnedBonus.toLocaleString('ka-GE')} ₾
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-400">
                            {item.resolvedAt
                              ? new Date(item.resolvedAt).toISOString().split('T')[0]
                              : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                totalItems={activeItems.length}
                shownCount={paginatedActiveItems.length}
                currentPage={safePage}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
              />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
