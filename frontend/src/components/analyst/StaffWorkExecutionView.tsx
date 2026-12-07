'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { analystBackendService, authService } from '@/services';
import { HrStaffAvatar } from '@/components/hr/HrStaffAvatar';
import {
  formatHrDate,
  resolveHrStatusMeta,
  ROLE_TITLES_KA,
} from '@/components/hr/hrStaffHelpers';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';

export type WorkExecutionBucket = 'COMPLETED' | 'IN_PROGRESS' | 'REMAINING';

export interface SyncedDutyItem {
  id: string;
  bucket: WorkExecutionBucket;
  dutyType: string;
  dutyTypeLabelKa: string;
  title: string;
  referenceCode: string;
  counterparty: string;
  amountGel: number | null;
  statusCode: string;
  statusLabelKa: string;
  priority: string;
  timestamp: string;
  dueDate?: string | null;
  notes?: string | null;
  visitComment?: string | null;
  isSharedQueue: boolean;
}

export interface StaffWorkEmployeeRow {
  id: string;
  personalId: string;
  email: string;
  phone?: string | null;
  internalExt?: string | null;
  fullName: string;
  photoUrl?: string | null;
  role: string;
  roleTitleKa: string;
  department: string;
  portalRoute: string;
  portalLabelKa: string;
  dutyFocusKa: string;
  systemStatus: string;
  employmentStatus: string;
  joinedDate: string;
  completedCount: number;
  inProgressCount: number;
  remainingCount: number;
  urgentCount: number;
  totalCount: number;
  completionRatePct: number;
  lastActivityAt?: string | null;
  dutyHighlights: Array<{ label: string; value: string; tone?: string }>;
  roleSpecificMetrics: Record<string, any>;
  tasks: SyncedDutyItem[];
}

export interface RoleExecutionSummary {
  role: string;
  roleTitleKa: string;
  portalRoute: string;
  portalLabelKa: string;
  dutyFocusKa: string;
  employeesCount: number;
  completedCount: number;
  inProgressCount: number;
  remainingCount: number;
  completionRatePct: number;
  portalLiveQueueLabel: string;
}

export interface StaffWorkExecutionPayload {
  syncedAt: string;
  totals: {
    employeesCount: number;
    completedCount: number;
    inProgressCount: number;
    remainingCount: number;
    urgentCount: number;
  };
  byRoleSummary: RoleExecutionSummary[];
  employees: StaffWorkEmployeeRow[];
}

const ROLE_VISUAL_STYLE: Record<
  string,
  { icon: string; badgeClass: string; cardAccentClass: string }
> = {
  FIELD_OFFICER: {
    icon: 'directions_walk',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    cardAccentClass: 'border-cyan-200 bg-cyan-50/40',
  },
  OPERATOR: {
    icon: 'support_agent',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    cardAccentClass: 'border-blue-200 bg-blue-50/40',
  },
  LEGAL: {
    icon: 'gavel',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    cardAccentClass: 'border-indigo-200 bg-indigo-50/40',
  },
  ACCOUNTANT: {
    icon: 'receipt_long',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    cardAccentClass: 'border-emerald-200 bg-emerald-50/40',
  },
  HR: {
    icon: 'manage_accounts',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
    cardAccentClass: 'border-violet-200 bg-violet-50/40',
  },
  CONTENT_MANAGER: {
    icon: 'article',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    cardAccentClass: 'border-amber-200 bg-amber-50/40',
  },
  ANALYST: {
    icon: 'analytics',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    cardAccentClass: 'border-slate-300 bg-slate-50/60',
  },
};

const HIGHLIGHT_TONE_CLASS: Record<string, string> = {
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  blue: 'bg-blue-50 text-blue-800 border-blue-200',
  indigo: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

const BUCKET_META: Record<
  WorkExecutionBucket,
  { labelKa: string; badgeClass: string; dotClass: string }
> = {
  COMPLETED: {
    labelKa: 'შესრულებული',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  IN_PROGRESS: {
    labelKa: 'მიმდინარე',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-500',
  },
  REMAINING: {
    labelKa: 'დარჩენილი',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    dotClass: 'bg-rose-500',
  },
};

function formatDateTimeKa(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ka-GE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function StaffWorkExecutionView() {
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [payload, setPayload] = useState<StaffWorkExecutionPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Role tab & search
  const [selectedRole, setSelectedRole] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Expandable filters (identical pattern to Analyst Main Console tables)
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);
  const [executionStatusFilter, setExecutionStatusFilter] = useState<string>('ALL');
  const [hrStatusFilter, setHrStatusFilter] = useState<string>('ALL');
  const [minCompletionPct, setMinCompletionPct] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  // Selection, pagination & auto-refresh
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(true);

  // Duty Dossier modal
  const [dossierEmployeeId, setDossierEmployeeId] = useState<string | null>(null);
  const [dossierBucketTab, setDossierBucketTab] = useState<'ALL' | WorkExecutionBucket>('ALL');
  const [dossierSearch, setDossierSearch] = useState<string>('');
  const [isImpersonating, setIsImpersonating] = useState<boolean>(false);

  const loadExecutionData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setErrorMsg(null);
      try {
        const res = await analystBackendService.getStaffWorkExecution({
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        });
        setPayload(res);
      } catch (err: any) {
        setErrorMsg(
          err?.message || 'თანამშრომელთა შესრულებული სამუშაოების ჩატვირთვა ვერ მოხერხდა.',
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [dateFrom, dateTo],
  );

  useEffect(() => {
    loadExecutionData(false);
  }, [loadExecutionData]);

  // Keep analyst view live-synchronized with all employee portals every 30s
  useEffect(() => {
    if (!autoSyncEnabled) return;
    const timer = setInterval(() => {
      loadExecutionData(true);
    }, 30000);
    return () => clearInterval(timer);
  }, [autoSyncEnabled, loadExecutionData]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedRole !== 'ALL') count++;
    if (executionStatusFilter !== 'ALL') count++;
    if (hrStatusFilter !== 'ALL') count++;
    if (minCompletionPct !== 'ALL') count++;
    if (dateFrom) count++;
    if (dateTo) count++;
    return count;
  }, [selectedRole, executionStatusFilter, hrStatusFilter, minCompletionPct, dateFrom, dateTo]);

  const resetAllFilters = () => {
    setSelectedRole('ALL');
    setSearchQuery('');
    setExecutionStatusFilter('ALL');
    setHrStatusFilter('ALL');
    setMinCompletionPct('ALL');
    setDateFrom('');
    setDateTo('');
    setSelectedIds([]);
    setCurrentPage(1);
  };

  const allEmployees = payload?.employees || [];

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minPct = minCompletionPct !== 'ALL' ? Number(minCompletionPct) : null;

    return allEmployees.filter((emp) => {
      if (selectedRole !== 'ALL' && emp.role !== selectedRole) return false;
      if (hrStatusFilter !== 'ALL' && emp.employmentStatus !== hrStatusFilter) return false;
      if (minPct !== null && emp.completionRatePct < minPct) return false;

      if (executionStatusFilter === 'HAS_REMAINING' && emp.remainingCount === 0) return false;
      if (executionStatusFilter === 'HAS_IN_PROGRESS' && emp.inProgressCount === 0) return false;
      if (executionStatusFilter === 'HAS_COMPLETED' && emp.completedCount === 0) return false;
      if (executionStatusFilter === 'HAS_URGENT' && emp.urgentCount === 0) return false;
      if (
        executionStatusFilter === 'COMPLETED_100' &&
        (emp.totalCount === 0 || emp.completionRatePct < 100)
      ) {
        return false;
      }

      if (q) {
        const matchEmp =
          emp.fullName.toLowerCase().includes(q) ||
          emp.personalId.toLowerCase().includes(q) ||
          emp.roleTitleKa.toLowerCase().includes(q) ||
          emp.email.toLowerCase().includes(q) ||
          (emp.phone || '').toLowerCase().includes(q);
        const matchTask = emp.tasks.some(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.referenceCode.toLowerCase().includes(q) ||
            t.counterparty.toLowerCase().includes(q),
        );
        if (!matchEmp && !matchTask) return false;
      }
      return true;
    });
  }, [
    allEmployees,
    selectedRole,
    hrStatusFilter,
    minCompletionPct,
    executionStatusFilter,
    searchQuery,
  ]);

  // Reset pagination when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedRole, hrStatusFilter, minCompletionPct, executionStatusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  const paginatedEmployees = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredEmployees.slice(start, start + pageSize);
  }, [filteredEmployees, currentPage, pageSize]);

  const filteredTotals = useMemo(() => {
    return {
      employees: filteredEmployees.length,
      completed: filteredEmployees.reduce((s, e) => s + e.completedCount, 0),
      inProgress: filteredEmployees.reduce((s, e) => s + e.inProgressCount, 0),
      remaining: filteredEmployees.reduce((s, e) => s + e.remainingCount, 0),
      urgent: filteredEmployees.reduce((s, e) => s + e.urgentCount, 0),
    };
  }, [filteredEmployees]);

  const selectedEmployeesList = useMemo(
    () => filteredEmployees.filter((e) => selectedIds.includes(e.id)),
    [filteredEmployees, selectedIds],
  );

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSelectAllPage = () => {
    const pageIds = paginatedEmployees.map((e) => e.id);
    const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const openEmployeeDossier = (
    empId: string,
    bucket: 'ALL' | WorkExecutionBucket = 'ALL',
  ) => {
    setDossierEmployeeId(empId);
    setDossierBucketTab(bucket);
    setDossierSearch('');
  };

  const dossierEmployee = useMemo(
    () => allEmployees.find((e) => e.id === dossierEmployeeId) || null,
    [allEmployees, dossierEmployeeId],
  );

  const filteredDossierTasks = useMemo(() => {
    if (!dossierEmployee) return [];
    const q = dossierSearch.trim().toLowerCase();
    return dossierEmployee.tasks.filter((t) => {
      if (dossierBucketTab !== 'ALL' && t.bucket !== dossierBucketTab) return false;
      if (q) {
        return (
          t.title.toLowerCase().includes(q) ||
          t.referenceCode.toLowerCase().includes(q) ||
          t.counterparty.toLowerCase().includes(q) ||
          t.statusLabelKa.toLowerCase().includes(q) ||
          (t.visitComment || '').toLowerCase().includes(q) ||
          (t.notes || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [dossierEmployee, dossierBucketTab, dossierSearch]);

  const handleOpenLivePortal = async (emp: StaffWorkEmployeeRow) => {
    setIsImpersonating(true);
    setErrorMsg(null);
    try {
      const res = await analystBackendService.impersonateStaff(emp.id);
      if (res && res.tokens && res.user) {
        authService.startImpersonation(res.user, res.tokens, '/analyst?view=staff-work');
        window.dispatchEvent(new Event('impersonation-changed'));
        const targetRoute =
          res.redirectUrl || authService.getPortalRouteForRole(emp.role) || emp.portalRoute;
        window.location.href = targetRoute;
      } else {
        setErrorMsg('პორტალზე გადასვლისთვის საჭირო ტოკენი ვერ დაბრუნდა.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'თანამშრომლის პორტალში შესვლა ვერ მოხერხდა.');
    } finally {
      setIsImpersonating(false);
    }
  };

  const handleExportExcel = () => {
    const rowsSource =
      selectedIds.length > 0 ? selectedEmployeesList : filteredEmployees;
    if (rowsSource.length === 0) {
      alert('ექსპორტისთვის ჩანაწერები ვერ მოიძებნა.');
      return;
    }

    const summarySheetRows = rowsSource.map((e) => ({
      'პირადი №': e.personalId,
      'თანამშრომელი': e.fullName,
      'პოზიცია / როლი': e.roleTitleKa || ROLE_TITLES_KA[e.role] || e.role,
      'პორტალი': e.portalLabelKa,
      'შესრულებული': e.completedCount,
      'მიმდინარე': e.inProgressCount,
      'დარჩენილი': e.remainingCount,
      'სასწრაფო / პრიორიტეტული': e.urgentCount,
      'სულ დავალება': e.totalCount,
      'შესრულების %': `${e.completionRatePct}%`,
      'მთავარი მაჩვენებლები': e.dutyHighlights.map((h) => `${h.label}: ${h.value}`).join(' | '),
      'ბოლო აქტივობა': formatDateTimeKa(e.lastActivityAt),
    }));

    const detailSheetRows: any[] = [];
    for (const emp of rowsSource) {
      for (const task of emp.tasks) {
        detailSheetRows.push({
          'თანამშრომელი': emp.fullName,
          'როლი': emp.roleTitleKa,
          'სტატუსის ჯგუფი': BUCKET_META[task.bucket]?.labelKa || task.bucket,
          'დავალების ტიპი': task.dutyTypeLabelKa,
          'სათაური': task.title,
          'კოდი / ნომერი': task.referenceCode,
          'კონტრაგენტი / ობიექტი': task.counterparty,
          'თანხა (₾)': task.amountGel ?? '',
          'დეტალური სტატუსი': task.statusLabelKa,
          'წყარო': task.isSharedQueue ? 'საერთო პორტალის რიგი' : 'ინდივიდუალური',
          'თარიღი': formatDateTimeKa(task.timestamp),
          'დეტალური აღწერა / ვიზიტის კომენტარი *':
            emp.role === 'FIELD_OFFICER'
              ? task.statusCode !== 'PENDING'
                ? task.visitComment || ''
                : ''
              : task.notes || '',
        });
      }
    }

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(summarySheetRows);
    XLSX.utils.book_append_sheet(wb, ws1, 'თანამშრომლების შეჯამება');
    if (detailSheetRows.length > 0) {
      const ws2 = XLSX.utils.json_to_sheet(detailSheetRows);
      XLSX.utils.book_append_sheet(wb, ws2, 'საქმის ბარათი - დეტალები');
    }
    const stamp = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `staff_work_execution_${stamp}.xlsx`);
  };

  const handleExportSingleEmployeeDossier = (emp: StaffWorkEmployeeRow) => {
    const rows = emp.tasks.map((t) => ({
      'ჯგუფი': BUCKET_META[t.bucket]?.labelKa || t.bucket,
      'მოვალეობის ტიპი': t.dutyTypeLabelKa,
      'დასახელება': t.title,
      'საქმე / კოდი': t.referenceCode,
      'ობიექტი / მხარე': t.counterparty,
      'თანხა (₾)': t.amountGel ?? '',
      'სტატუსი': t.statusLabelKa,
      'დეტალური აღწერა / ვიზიტის კომენტარი *':
        emp.role === 'FIELD_OFFICER'
          ? t.statusCode !== 'PENDING'
            ? t.visitComment || ''
            : ''
          : t.notes || '',
      'პრიორიტეტი': t.priority,
      'თარიღი': formatDateTimeKa(t.timestamp),
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'საქმის ბარათი');
    const stamp = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `${emp.fullName.replace(/\s+/g, '_')}_case_card_${stamp}.xlsx`);
  };

  const selectedRoleMeta = useMemo(
    () => (payload?.byRoleSummary || []).find((r) => r.role === selectedRole) || null,
    [payload, selectedRole],
  );

  return (
    <section className="bg-surface-card rounded-xl border border-border-subtle p-6 shadow-sm space-y-5">
      {/* Header (Aligned identically to Debtors / Creditors Registry) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-border-subtle">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-sm">
            <span className="material-symbols-outlined text-2xl">work_history</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-headline-sm font-headline-sm font-bold text-text-primary">
                თანამშრომელთა მოვალეობები &amp; შესრულებული სამუშაოები
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200 font-mono text-xs font-bold">
                {filteredTotals.employees} თანამშრომელი
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 font-mono text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
                Live Portal Sync
              </span>
            </div>
            <p className="text-body-sm font-body-sm text-text-muted mt-0.5">
              თითოეული ტიპის თანამშრომლის შესრულებული, მიმდინარე და დარჩენილი დავალებების სინქრონიზებული კონტროლი მათივე პორტალების ბაზიდან
            </p>
          </div>
        </div>

        {/* Live Counter Summary Pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
            <span className="material-symbols-outlined text-sm">task_alt</span>
            <span>შესრულებული: {filteredTotals.completed}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 font-semibold">
            <span className="material-symbols-outlined text-sm">pending_actions</span>
            <span>მიმდინარე: {filteredTotals.inProgress}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
            <span className="material-symbols-outlined text-sm">schedule</span>
            <span>დარჩენილი: {filteredTotals.remaining}</span>
          </span>
        </div>
      </div>

      {/* Synchronized Per-Department / Employee-Type Interactive Strip */}
      {payload?.byRoleSummary && payload.byRoleSummary.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          {payload.byRoleSummary.map((r) => {
            const style = ROLE_VISUAL_STYLE[r.role] || ROLE_VISUAL_STYLE.ANALYST;
            const isSelected = selectedRole === r.role;
            return (
              <button
                key={r.role}
                type="button"
                onClick={() => {
                  setSelectedRole((prev) => (prev === r.role ? 'ALL' : r.role));
                  setSelectedIds([]);
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer group ${
                  isSelected
                    ? 'bg-teal-600 text-white border-teal-600 shadow-md ring-2 ring-teal-500/25'
                    : `bg-white hover:border-teal-300 border-slate-200 hover:shadow-xs`
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs ${
                      isSelected ? 'bg-white/20 text-white' : style.badgeClass
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">{style.icon}</span>
                  </span>
                  <span
                    className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {r.employeesCount} კადრი
                  </span>
                </div>
                <div
                  className={`text-xs font-bold truncate ${
                    isSelected ? 'text-white' : 'text-text-primary'
                  }`}
                >
                  {r.roleTitleKa}
                </div>
                <div
                  className={`mt-1.5 flex items-center justify-between text-[11px] font-mono ${
                    isSelected ? 'text-teal-50' : 'text-text-muted'
                  }`}
                >
                  <span>✓ {r.completedCount}</span>
                  <span>⋯ {r.inProgressCount}</span>
                  <span>⏳ {r.remainingCount}</span>
                </div>
                <div
                  className={`mt-1.5 w-full h-1.5 rounded-full overflow-hidden ${
                    isSelected ? 'bg-white/25' : 'bg-slate-100'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      isSelected ? 'bg-white' : 'bg-teal-500'
                    }`}
                    style={{ width: `${Math.min(100, r.completionRatePct)}%` }}
                  />
                </div>
                <div
                  className={`mt-1 text-[10px] truncate ${
                    isSelected ? 'text-teal-100' : 'text-slate-500'
                  }`}
                  title={r.portalLiveQueueLabel}
                >
                  {r.portalLiveQueueLabel}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Role Focus Banner when an Employee Type is chosen */}
      {selectedRoleMeta && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-teal-50/80 border border-teal-200 text-teal-950 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-teal-700 text-[20px]">
              {ROLE_VISUAL_STYLE[selectedRoleMeta.role]?.icon || 'badge'}
            </span>
            <div>
              <span className="font-bold text-teal-900">
                არჩეული პოზიცია: {selectedRoleMeta.roleTitleKa}
              </span>
              <span className="mx-2 text-teal-400">•</span>
              <span className="text-teal-800">{selectedRoleMeta.dutyFocusKa}</span>
              <span className="mx-2 text-teal-400">•</span>
              <span className="font-mono font-semibold text-teal-900">
                პორტალის ცოცხალი მდგომარეობა: {selectedRoleMeta.portalLiveQueueLabel}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedRole('ALL')}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-teal-100 text-teal-800 border border-teal-200 font-semibold cursor-pointer"
          >
            ყველა პოზიციის ჩვენება
          </button>
        </div>
      )}

      {/* Toolbar: Role Type Selector on Left & Search/Filter/Refresh/Excel on Right */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 p-1.5 bg-slate-100/80 rounded-2xl border border-slate-200">
        {/* Quick Role Tabs */}
        <div className="flex flex-wrap items-center p-1 bg-white rounded-xl shadow-xs border border-slate-200/80 gap-1">
          <button
            type="button"
            onClick={() => {
              setSelectedRole('ALL');
              setSelectedIds([]);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              selectedRole === 'ALL'
                ? 'bg-primary text-white shadow-sm'
                : 'text-text-muted hover:text-text-primary hover:bg-slate-50'
            }`}
          >
            <span>ყველა</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                selectedRole === 'ALL' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {allEmployees.length}
            </span>
          </button>
          {(payload?.byRoleSummary || []).map((r) => (
            <button
              key={r.role}
              type="button"
              onClick={() => {
                setSelectedRole(r.role);
                setSelectedIds([]);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedRole === r.role
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-text-muted hover:text-text-primary hover:bg-slate-50'
              }`}
            >
              <span>{r.roleTitleKa}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                  selectedRole === r.role
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {r.employeesCount}
              </span>
            </button>
          ))}
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-2 text-text-muted text-[18px]">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ძიება (თანამშრომელი, პ/ნ, საქმე №)..."
              className="pl-9 pr-3 py-1.5 bg-white border border-border-subtle rounded-lg text-body-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-primary w-56 sm:w-64 shadow-2xs"
            />
          </div>

          <button
            type="button"
            onClick={() => setIsFilterPanelOpen(!isFilterPanelOpen)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer shadow-2xs ${
              isFilterPanelOpen || activeFiltersCount > 0
                ? 'bg-blue-50 border-primary text-primary'
                : 'bg-white border-border-subtle text-text-primary hover:bg-slate-50'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">tune</span>
            <span>ფილტრები</span>
            {activeFiltersCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
                {activeFiltersCount}
              </span>
            )}
          </button>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
              <span>გასუფთავება</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setAutoSyncEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
              autoSyncEnabled
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-white border-border-subtle text-slate-600'
            }`}
            title="ავტომატური 30 წამიანი სინქრონიზაცია პორტალებთან"
          >
            <span className={`w-2 h-2 rounded-full ${autoSyncEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
            <span>Auto</span>
          </button>

          <button
            type="button"
            onClick={() => loadExecutionData(false)}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 text-xs text-text-primary font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
          >
            <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>
              refresh
            </span>
            <span>განახლება</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredEmployees.length === 0}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm active:scale-95 disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[16px]">download</span>
            <span>
              {selectedIds.length > 0
                ? `Excel ექსპორტი (${selectedIds.length})`
                : 'Excel ექსპორტი'}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable Detailed Filter Panel */}
      {isFilterPanelOpen && (
        <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200 space-y-3 animate-fadeIn">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <span className="material-symbols-outlined text-primary text-[18px]">filter_list</span>
              <span>დეტალური ფილტრაცია — თანამშრომელთა ტიპები და შესრულების სტატუსი</span>
            </div>
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-xs text-primary hover:underline font-semibold cursor-pointer"
            >
              ყველა ფილტრის მოხსნა
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            {/* 1. Role Filter */}
            <div>
              <label className="block text-slate-600 font-semibold mb-1">
                თანამშრომლის ტიპი (როლი):
              </label>
              <select
                value={selectedRole}
                onChange={(e) => {
                  setSelectedRole(e.target.value);
                  setSelectedIds([]);
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
              >
                <option value="ALL">ყველა თანამშრომელი</option>
                <option value="FIELD_OFFICER">ვიზიტორი</option>
                <option value="OPERATOR">კრედიტ მენეჯერი</option>
                <option value="LEGAL">იურისტი</option>
                <option value="ACCOUNTANT">მთავარი ბუღალტერი</option>
                <option value="HR">HR მენეჯერი</option>
                <option value="CONTENT_MANAGER">კონტენტ მენეჯერი</option>
                <option value="ANALYST">ანალიტიკოსი</option>
              </select>
            </div>

            {/* 2. Execution Status Filter */}
            <div>
              <label className="block text-slate-600 font-semibold mb-1">
                დავალებების მდგომარეობა:
              </label>
              <select
                value={executionStatusFilter}
                onChange={(e) => setExecutionStatusFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
              >
                <option value="ALL">ყველა</option>
                <option value="HAS_REMAINING">აქვს დარჩენილი დავალებები</option>
                <option value="HAS_IN_PROGRESS">მიმდინარე პროცესში აქვს</option>
                <option value="HAS_URGENT">აქვს სასწრაფო / პრიორიტეტული</option>
                <option value="HAS_COMPLETED">აქვს შესრულებული (≥ 1)</option>
                <option value="COMPLETED_100">100% შესრულებული</option>
              </select>
            </div>

            {/* 3. Minimum Completion % */}
            <div>
              <label className="block text-slate-600 font-semibold mb-1">
                შესრულების მაჩვენებელი (%):
              </label>
              <select
                value={minCompletionPct}
                onChange={(e) => setMinCompletionPct(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
              >
                <option value="ALL">ნებისმიერი %</option>
                <option value="25">≥ 25% შესრულებული</option>
                <option value="50">≥ 50% შესრულებული</option>
                <option value="75">≥ 75% შესრულებული</option>
              </select>
            </div>

            {/* 4. HR / System Status */}
            <div>
              <label className="block text-slate-600 font-semibold mb-1">
                სტატუსი კომპანიაში (HR):
              </label>
              <select
                value={hrStatusFilter}
                onChange={(e) => setHrStatusFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
              >
                <option value="ALL">ყველა სტატუსი</option>
                <option value="ACTIVE">მომუშავე (აქტიური)</option>
                <option value="ON_LEAVE">შვებულებაში</option>
                <option value="SICK_LEAVE">ბიულეტინზე</option>
                <option value="PENDING_ADMIN_APPROVAL">დადასტურების მოლოდინში</option>
                <option value="TERMINATED">გაშვებული</option>
              </select>
            </div>

            {/* 5. Synced Period Date Range */}
            <div>
              <label className="block text-slate-600 font-semibold mb-1">
                სამუშაოების პერიოდი:
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-1/2 px-1.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary text-[11px]"
                />
                <span className="text-slate-400">-</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-1/2 px-1.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary text-[11px]"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Error State */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => loadExecutionData(false)}
            className="px-3 py-1 rounded-lg bg-white border border-rose-300 text-rose-700 font-semibold cursor-pointer"
          >
            ხელახლა ცდა
          </button>
        </div>
      )}

      {/* Active Selection Action Banner (Matches Debtors / Creditors Registry) */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-blue-50/90 border border-blue-200 text-blue-950 text-xs font-medium animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-[20px]">check_circle</span>
            <span>
              მონიშნულია <strong className="font-bold text-primary">{selectedIds.length}</strong> თანამშრომელი — სულ {filteredEmployees.length}-დან
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(filteredEmployees.map((e) => e.id))}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-100 text-primary border border-blue-200 text-xs font-semibold transition cursor-pointer"
            >
              ყველას მონიშვნა ({filteredEmployees.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-semibold transition cursor-pointer"
            >
              მონიშვნის მოხსნა
            </button>
            {selectedIds.length === 1 && selectedEmployeesList.length === 1 && (
              <button
                type="button"
                onClick={() => openEmployeeDossier(selectedEmployeesList[0].id, 'ALL')}
                className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs active:scale-95"
              >
                <span className="material-symbols-outlined text-[16px]">badge</span>
                <span>საქმის ბარათი</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 transition cursor-pointer shadow-2xs active:scale-95"
            >
              <span className="material-symbols-outlined text-[16px]">file_download</span>
              <span>Excel ({selectedIds.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Standardized Execution Table */}
      <div className="overflow-x-auto rounded-xl border border-border-subtle shadow-2xs">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/90 text-text-secondary border-b border-border-subtle font-semibold uppercase tracking-wider text-[11px] whitespace-nowrap">
              <th className="py-3 px-3 text-center w-10">
                <input
                  type="checkbox"
                  checked={
                    paginatedEmployees.length > 0 &&
                    paginatedEmployees.every((e) => selectedIds.includes(e.id))
                  }
                  onChange={toggleSelectAllPage}
                  className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer accent-primary"
                  title="მიმდინარე გვერდის მონიშვნა"
                />
              </th>
              <th className="py-3 px-4">თანამშრომელი</th>
              <th className="py-3 px-4">პოზიცია / პორტალი</th>
              <th className="py-3 px-4">მოვალეობები &amp; სინქრონიზაცია</th>
              <th className="py-3 px-4 text-center">შესრულებული</th>
              <th className="py-3 px-4 text-center">მიმდინარე</th>
              <th className="py-3 px-4 text-center">დარჩენილი</th>
              <th className="py-3 px-4">შესრულების %</th>
              <th className="py-3 px-4">ბოლო აქტივობა</th>
              <th className="py-3 px-4 text-right">მოქმედებები</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle bg-white text-text-primary">
            {loading && !payload ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-text-muted">
                  <div className="inline-flex items-center gap-2 text-sm">
                    <span className="w-5 h-5 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                    <span>პორტალებიდან ცოცხალი მონაცემების სინქრონიზაცია...</span>
                  </div>
                </td>
              </tr>
            ) : paginatedEmployees.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-text-muted">
                  <span className="material-symbols-outlined text-4xl text-slate-300 block mb-2">
                    work_off
                  </span>
                  <span>მითითებული ფილტრებით თანამშრომლები ვერ მოიძებნა</span>
                  {activeFiltersCount > 0 && (
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="px-3 py-1.5 rounded-lg border border-primary text-primary hover:bg-blue-50 text-xs font-semibold cursor-pointer"
                      >
                        ფილტრების გასუფთავება
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              paginatedEmployees.map((emp) => {
                const roleStyle = ROLE_VISUAL_STYLE[emp.role] || ROLE_VISUAL_STYLE.ANALYST;
                const hrMeta = resolveHrStatusMeta(emp);
                const isSelected = selectedIds.includes(emp.id);

                return (
                  <tr
                    key={emp.id}
                    onClick={() => toggleSelectOne(emp.id)}
                    className={`transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/80 hover:bg-blue-100/70'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(emp.id)}
                        className="w-4 h-4 rounded text-primary focus:ring-primary cursor-pointer accent-primary"
                      />
                    </td>

                    {/* Employee Info */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <HrStaffAvatar photoUrl={emp.photoUrl} name={emp.fullName} size="md" rounded="xl" />
                        <div>
                          <div className="font-bold text-text-primary text-[13px]">{emp.fullName}</div>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono text-text-muted mt-0.5">
                            <span>{emp.personalId}</span>
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded border text-[10px] font-sans font-semibold ${hrMeta.badgeClass}`}
                            >
                              {hrMeta.shortLabel}
                            </span>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Role & Portal */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-bold text-[11px] ${roleStyle.badgeClass}`}
                      >
                        <span className="material-symbols-outlined text-[15px]">{roleStyle.icon}</span>
                        <span>{emp.roleTitleKa || ROLE_TITLES_KA[emp.role] || emp.role}</span>
                      </span>
                      <div className="text-[11px] text-text-muted mt-1">{emp.portalLabelKa}</div>
                    </td>

                    {/* Synchronized Role Highlights / Duties */}
                    <td className="py-3 px-4 min-w-[270px]">
                      <div className="flex flex-wrap gap-1.5">
                        {emp.dutyHighlights.map((h, idx) => (
                          <div
                            key={idx}
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] ${
                              HIGHLIGHT_TONE_CLASS[h.tone || 'slate'] || HIGHLIGHT_TONE_CLASS.slate
                            }`}
                          >
                            <span className="opacity-80">{h.label}:</span>
                            <span className="font-mono font-bold">{h.value}</span>
                          </div>
                        ))}
                      </div>
                    </td>

                    {/* Completed */}
                    <td className="py-3 px-4 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEmployeeDossier(emp.id, 'COMPLETED')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono font-bold text-xs transition cursor-pointer"
                        title="შესრულებული დავალებების სია"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>{emp.completedCount}</span>
                      </button>
                    </td>

                    {/* In Progress */}
                    <td className="py-3 px-4 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEmployeeDossier(emp.id, 'IN_PROGRESS')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-mono font-bold text-xs transition cursor-pointer"
                        title="მიმდინარე დავალებების სია"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                        <span>{emp.inProgressCount}</span>
                      </button>
                    </td>

                    {/* Remaining */}
                    <td className="py-3 px-4 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEmployeeDossier(emp.id, 'REMAINING')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-mono font-bold text-xs transition cursor-pointer ${
                          emp.remainingCount > 0
                            ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
                            : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}
                        title="დარჩენილი დავალებების სია"
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            emp.remainingCount > 0 ? 'bg-rose-500' : 'bg-slate-400'
                          }`}
                        />
                        <span>{emp.remainingCount}</span>
                        {emp.urgentCount > 0 && (
                          <span className="ml-0.5 px-1 py-0.2 rounded bg-rose-600 text-white text-[9px]">
                            !{emp.urgentCount}
                          </span>
                        )}
                      </button>
                    </td>

                    {/* Completion Progress Bar */}
                    <td className="py-3 px-4 whitespace-nowrap min-w-[130px]">
                      <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                        <span className="font-bold text-text-primary">{emp.completionRatePct}%</span>
                        <span className="text-text-muted">
                          {emp.completedCount}/{emp.totalCount}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden border border-slate-200/70">
                        <div
                          className={`h-full rounded-full transition-all ${
                            emp.completionRatePct >= 75
                              ? 'bg-emerald-500'
                              : emp.completionRatePct >= 40
                              ? 'bg-sky-500'
                              : 'bg-amber-500'
                          }`}
                          style={{ width: `${Math.min(100, emp.completionRatePct)}%` }}
                        />
                      </div>
                    </td>

                    {/* Last Activity */}
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600">
                      {emp.lastActivityAt ? formatDateTimeKa(emp.lastActivityAt) : formatHrDate(emp.joinedDate)}
                    </td>

                    {/* Row Actions */}
                    <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEmployeeDossier(emp.id, 'ALL')}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-primary bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                          title="საქმის ბარათის ნახვა"
                        >
                          <span className="material-symbols-outlined text-[14px]">badge</span>
                          <span>საქმის ბარათი ({emp.totalCount})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenLivePortal(emp)}
                          disabled={isImpersonating || isMonitoringMode}
                          className="px-2 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-300 transition cursor-pointer inline-flex items-center gap-1 shadow-2xs disabled:opacity-45 disabled:cursor-not-allowed"
                          title={disabledTitle || `${emp.portalLabelKa} — პორტალის გახსნა`}
                        >
                          <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination & Sync Timestamp Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-text-muted">
        <div className="flex items-center gap-2">
          <span>
            ნაჩვენებია{' '}
            <strong className="text-text-primary">
              {filteredEmployees.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–
              {Math.min(currentPage * pageSize, filteredEmployees.length)}
            </strong>{' '}
            სულ <strong className="text-text-primary">{filteredEmployees.length}</strong> თანამშრომლიდან
          </span>
          {payload?.syncedAt && (
            <span className="hidden sm:inline font-mono text-[11px] text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
              ბოლო სინქრონიზაცია: {formatDateTimeKa(payload.syncedAt)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="px-2 py-1 rounded-lg border border-border-subtle bg-white text-xs text-text-primary"
          >
            <option value={10}>10 / გვერდზე</option>
            <option value={15}>15 / გვერდზე</option>
            <option value={30}>30 / გვერდზე</option>
          </select>

          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="px-2.5 py-1 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            წინა
          </button>
          <span className="font-mono font-bold text-text-primary">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="px-2.5 py-1 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            შემდეგი
          </button>
        </div>
      </div>

      {/* Synchronized Employee Duty Dossier Modal */}
      {dossierEmployee && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDossierEmployeeId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-border-subtle shadow-2xl w-full max-w-6xl overflow-hidden animate-fadeIn"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 bg-slate-50 border-b border-border-subtle flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <HrStaffAvatar
                  photoUrl={dossierEmployee.photoUrl}
                  name={dossierEmployee.fullName}
                  size="lg"
                  rounded="xl"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-text-primary">
                      საქმის ბარათი — {dossierEmployee.fullName}
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                        (ROLE_VISUAL_STYLE[dossierEmployee.role] || ROLE_VISUAL_STYLE.ANALYST)
                          .badgeClass
                      }`}
                    >
                      {dossierEmployee.roleTitleKa}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-mono font-bold">
                      {dossierEmployee.portalLabelKa} • Sync OK
                    </span>
                  </div>
                  <p className="text-xs text-text-muted mt-0.5">
                    პ/ნ: <span className="font-mono">{dossierEmployee.personalId}</span> •{' '}
                    {dossierEmployee.dutyFocusKa}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportSingleEmployeeDossier(dossierEmployee)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">download</span>
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDossierEmployeeId(null)}
                  className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-slate-200/70 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            </div>

            {/* Modal Summary & Highlight Metrics */}
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-[11px] text-emerald-700 font-semibold">შესრულებული</div>
                  <div className="text-xl font-bold font-mono text-emerald-900 mt-0.5">
                    {dossierEmployee.completedCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
                  <div className="text-[11px] text-sky-700 font-semibold">მიმდინარე</div>
                  <div className="text-xl font-bold font-mono text-sky-900 mt-0.5">
                    {dossierEmployee.inProgressCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-[11px] text-rose-700 font-semibold">დარჩენილი</div>
                  <div className="text-xl font-bold font-mono text-rose-900 mt-0.5">
                    {dossierEmployee.remainingCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200">
                  <div className="text-[11px] text-slate-600 font-semibold">შესრულების %</div>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-0.5">
                    {dossierEmployee.completionRatePct}%
                  </div>
                </div>
              </div>

              {/* Filter Tabs & Search inside Dossier */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-100/80 p-2 rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center gap-1">
                  {[
                    {
                      key: 'ALL' as const,
                      label: `ყველა (${dossierEmployee.totalCount})`,
                    },
                    {
                      key: 'COMPLETED' as const,
                      label: `შესრულებული (${dossierEmployee.completedCount})`,
                    },
                    {
                      key: 'IN_PROGRESS' as const,
                      label: `მიმდინარე (${dossierEmployee.inProgressCount})`,
                    },
                    {
                      key: 'REMAINING' as const,
                      label: `დარჩენილი (${dossierEmployee.remainingCount})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDossierBucketTab(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        dossierBucketTab === tab.key
                          ? 'bg-primary text-white shadow-xs'
                          : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <span className="material-symbols-outlined absolute left-2.5 top-1.5 text-slate-400 text-[16px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={dossierSearch}
                    onChange={(e) => setDossierSearch(e.target.value)}
                    placeholder="ფილტრი დავალებებში..."
                    className="pl-8 pr-3 py-1 bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-primary w-52"
                  />
                </div>
              </div>

              {/* Synced Case Card Tasks Table */}
              <div className="overflow-x-auto rounded-xl border border-border-subtle">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-text-secondary border-b border-border-subtle text-[11px] font-semibold uppercase">
                      <th className="py-2.5 px-3">მდგომარეობა</th>
                      <th className="py-2.5 px-3">მოვალეობა / სათაური</th>
                      <th className="py-2.5 px-3">კოდი</th>
                      <th className="py-2.5 px-3">ობიექტი / მხარე</th>
                      <th className="py-2.5 px-3 text-right">თანხა</th>
                      <th className="py-2.5 px-3">დეტალური სტატუსი</th>
                      <th className="py-2.5 px-3 min-w-[230px]">
                        {dossierEmployee.role === 'FIELD_OFFICER'
                          ? 'დეტალური აღწერა / ვიზიტის კომენტარი *'
                          : 'დეტალური აღწერა / კომენტარი'}
                      </th>
                      <th className="py-2.5 px-3">თარიღი</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle bg-white">
                    {filteredDossierTasks.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-text-muted">
                          ამ კატეგორიაში დავალებები არ ფიქსირდება
                        </td>
                      </tr>
                    ) : (
                      filteredDossierTasks.map((task) => {
                        const bMeta = BUCKET_META[task.bucket];
                        const commentText =
                          dossierEmployee.role === 'FIELD_OFFICER'
                            ? task.statusCode !== 'PENDING'
                              ? task.visitComment || null
                              : null
                            : task.notes || null;
                        return (
                          <tr key={task.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${bMeta.badgeClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${bMeta.dotClass}`} />
                                {bMeta.labelKa}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-text-primary">{task.title}</div>
                              <div className="flex items-center gap-1.5 text-[10px] text-text-muted mt-0.5">
                                <span>{task.dutyTypeLabelKa}</span>
                                {task.isSharedQueue && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                                    პორტალის საერთო რიგი
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-700 whitespace-nowrap">
                              {task.referenceCode}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 max-w-[200px] truncate" title={task.counterparty}>
                              {task.counterparty}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap">
                              {task.amountGel !== null && task.amountGel !== undefined
                                ? `${task.amountGel.toLocaleString('ka-GE')} ₾`
                                : '—'}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-medium">
                                {task.statusLabelKa}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 max-w-[280px]">
                              {commentText ? (
                                <div
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] text-slate-700 leading-relaxed whitespace-normal break-words"
                                  title={commentText}
                                >
                                  {commentText}
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {formatDateTimeKa(task.timestamp)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
