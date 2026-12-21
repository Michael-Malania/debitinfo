'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { authService, legalService } from '@/services';
import { getStaffLoginPath, resolveBrowserPortalMode } from '@/services/portalMode';
import LegalHeader, { LegalHeaderUser } from '@/components/legal/LegalHeader';
import PaginationBar, { paginateItems } from '@/components/PaginationBar';

export default function LegalBonusesPage() {
  const router = useRouter();
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<LegalHeaderUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [summary, setSummary] = useState<Awaited<
    ReturnType<typeof legalService.getBonusesSummary>
  > | null>(null);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const u = await authService.getCurrentUser();
        const portalMode = resolveBrowserPortalMode();
        if (!u) {
          router.push(`${getStaffLoginPath(portalMode)}?redirect=/legal/bonuses`);
          return;
        }
        if (portalMode === 'legal' && u.role !== 'LEGAL') {
          authService.clearSession();
          window.location.href = '/?denied=role';
          return;
        }
        if (!authService.canAccessPage(u, '/legal/bonuses')) {
          return;
        }
        setUser(u as LegalHeaderUser);
        if (!u.staffProfile?.fullName) {
          authService
            .getMe()
            .then((fresh) => {
              if (fresh) setUser(fresh as LegalHeaderUser);
            })
            .catch(() => {});
        }
      } catch {
        router.push(`${getStaffLoginPath()}?redirect=/legal/bonuses`);
      } finally {
        setAuthChecking(false);
      }
    };
    checkAuth();
  }, [router]);

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await legalService.getBonusesSummary();
      setSummary(res);
    } catch (err) {
      console.error('Failed to fetch lawyer bonus statistics:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authChecking) {
      fetchSummary();
    }
  }, [authChecking, fetchSummary]);

  const handleLogout = async () => {
    await authService.logout();
    window.location.href = getStaffLoginPath();
  };

  const handleExportBonuses = () => {
    const list = summary?.cases || [];
    if (list.length === 0) {
      alert('ექსპორტისთვის დასრულებული საქმეები არ მოიძებნა.');
      return;
    }
    const rows = list.map((c, idx) => ({
      '#': idx + 1,
      'საქმის N': c.caseNumber,
      'სასამართლოს N': c.courtCaseNumber || '—',
      'მოვალე': c.debtorName,
      'პ/ნ ან ს/კ': c.identification,
      'კრედიტორი': c.creditorName,
      'მოთხოვნილი თანხა (₾)': c.totalClaim,
      'ამოღებული თანხა (₾)': c.recoveredAmount,
      'ბონუსის განაკვეთი (%)': c.bonusPercent,
      'გამომუშავებული ბონუსი (₾)': c.earnedBonus,
      'დასრულების თარიღი': c.resolvedAt
        ? new Date(c.resolvedAt).toISOString().split('T')[0]
        : '—',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'იურისტის ბონუსები');
    XLSX.writeFile(wb, `debitinfo_legal_bonuses_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-bg-main flex flex-col items-center justify-center p-6">
        <span className="material-symbols-outlined text-4xl text-primary animate-spin mb-3">
          sync
        </span>
        <p className="text-sm font-semibold text-text-secondary">
          იურიდიული პორტალის ავტორიზაციის შემოწმება...
        </p>
      </div>
    );
  }

  const allCases = summary?.cases || [];
  const { paginated: paginatedCases, safePage } = paginateItems(allCases, currentPage, pageSize);
  const maxRecovered = Math.max(1, ...allCases.map((c) => c.recoveredAmount || 0));

  return (
    <div className="bg-bg-main text-text-primary min-h-screen flex flex-col">
      <LegalHeader
        activeNav="bonuses"
        user={user}
        onLogout={handleLogout}
        bonusPercent={summary?.bonusPercent}
      />

      <main className="flex-1 w-full bg-white flex flex-col">
        {/* Top Action & Title Strip */}
        <div className="px-4 sm:px-6 py-5 border-b border-border-subtle flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="size-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <span className="material-symbols-outlined text-[24px]">workspace_premium</span>
            </div>
            <div>
              <h1 className="text-headline-sm font-headline-sm font-bold text-text-primary">
                იურისტის გამომუშავებული ბონუსები &amp; სტატისტიკა
              </h1>
              <p className="text-body-sm font-body-sm text-text-muted mt-0.5">
                დასრულებული იურიდიული საქმეებიდან ამოღებული თანხებისა და დარიცხული ბონუსების ჯამური ანგარიშგება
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
              onClick={handleExportBonuses}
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
              ყველა დასრულებული საქმიდან ერთად
            </span>
          </div>

          <div className="p-5">
            <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block">
              სულ ამოღებული თანხა
            </span>
            <p className="text-3xl font-extrabold font-mono text-text-primary mt-1.5">
              {(summary?.totalRecoveredAmount ?? 0).toLocaleString('ka-GE')} ₾
            </p>
            <span className="text-[11px] text-text-muted mt-1 block">
              იურიდიული მომსახურებით დაბრუნებული
            </span>
          </div>

          <div className="p-5">
            <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block">
              მოქმედი ბონუსის განაკვეთი
            </span>
            <p className="text-3xl font-extrabold font-mono text-primary mt-1.5">
              {summary?.bonusPercent ?? 5}%
            </p>
            <span className="text-[11px] text-text-muted mt-1 block">
              მართულია ანალიტიკოსის მიერ ({summary?.updatedBy || 'სისტემა'})
            </span>
          </div>

          <div className="p-5">
            <span className="text-[11px] font-bold text-text-muted uppercase tracking-wider block">
              დასრულებული საქმეები
            </span>
            <p className="text-3xl font-extrabold font-mono text-text-primary mt-1.5">
              {summary?.totalCases ?? 0}
            </p>
            <span className="text-[11px] text-text-muted mt-1 block">
              ეტაპი: დასრულებული (CLOSED)
            </span>
          </div>
        </div>

        {/* Visual Distribution + Completed Cases Breakdown */}
        {summary && summary.cases.length > 0 && (
          <div className="px-4 sm:px-6 py-5 border-b border-border-subtle bg-slate-50/60 space-y-3">
            <h2 className="text-xs font-bold text-text-primary uppercase tracking-wider">
              ბონუსების განაწილება დასრულებული საქმეების მიხედვით
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {paginatedCases.map((c) => {
                const pct = Math.max(4, Math.round((c.recoveredAmount / maxRecovered) * 100));
                return (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl bg-white border border-border-subtle space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-text-primary truncate">{c.debtorName}</span>
                      <span className="font-mono font-extrabold text-emerald-700 shrink-0">
                        +{c.earnedBonus.toLocaleString('ka-GE')} ₾
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-text-muted font-mono">
                      <span>#{c.caseNumber}</span>
                      <span>ამოღებული: {c.recoveredAmount.toLocaleString('ka-GE')} ₾</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Full-Width Completed Cases Table */}
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-border-subtle text-label-md font-label-md text-text-muted uppercase tracking-wider whitespace-nowrap">
                <th className="py-3 px-4">საქმის N</th>
                <th className="py-3 px-4">დებიტორი</th>
                <th className="py-3 px-4">პ/ნ ან ს/კ</th>
                <th className="py-3 px-4">კრედიტორი</th>
                <th className="py-3 px-4 text-right">სადავო მოთხოვნა</th>
                <th className="py-3 px-4 text-right">ამოღებული თანხა</th>
                <th className="py-3 px-4 text-center">ბონუსის %</th>
                <th className="py-3 px-4 text-right">გამომუშავებული ბონუსი</th>
                <th className="py-3 px-4">დასრულების თარიღი</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle bg-white text-text-primary">
              {loading && (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-text-muted">
                    <span className="material-symbols-outlined text-2xl animate-spin text-primary block mx-auto mb-2">
                      sync
                    </span>
                    ბონუსების სტატისტიკა იტვირთება...
                  </td>
                </tr>
              )}

              {!loading && (!summary || summary.cases.length === 0) && (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-text-muted">
                    <span className="material-symbols-outlined text-3xl text-slate-300 block mx-auto mb-2">
                      workspace_premium
                    </span>
                    დასრულებული საქმეები ამოღებული თანხით ჯერ არ არის დაფიქსირებული. გადაიყვანეთ საქმე ეტაპზე „დასრულებული“ და მიუთითეთ ამოღებული თანხა.
                  </td>
                </tr>
              )}

              {!loading &&
                paginatedCases.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 whitespace-nowrap">
                    <td className="py-3 px-4 font-mono font-bold text-primary">#{c.caseNumber}</td>
                    <td className="py-3 px-4 font-medium text-text-primary">{c.debtorName}</td>
                    <td className="py-3 px-4 font-mono text-text-secondary">{c.identification}</td>
                    <td className="py-3 px-4 text-text-secondary">{c.creditorName}</td>
                    <td className="py-3 px-4 text-right font-mono text-text-secondary">
                      {c.totalClaim.toLocaleString('ka-GE')} ₾
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-text-primary">
                      {c.recoveredAmount.toLocaleString('ka-GE')} ₾
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-primary border border-blue-200 font-mono font-bold text-[11px]">
                        {c.bonusPercent}%
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-extrabold text-emerald-700 text-[13px]">
                      +{c.earnedBonus.toLocaleString('ka-GE')} ₾
                    </td>
                    <td className="py-3 px-4 font-mono text-text-muted">
                      {c.resolvedAt ? new Date(c.resolvedAt).toLocaleDateString('ka-GE') : '—'}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {!loading && (
          <div className="px-4 sm:px-6 py-4 border-t border-border-subtle bg-white">
            <PaginationBar
              totalItems={allCases.length}
              shownCount={paginatedCases.length}
              currentPage={safePage}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
}
