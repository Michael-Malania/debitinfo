'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { analystBackendService } from '@/services';
import { HrStaffAvatar } from '@/components/hr/HrStaffAvatar';
import {
  formatHrDate,
  resolveHrStatusMeta,
  ROLE_TITLES_KA,
} from '@/components/hr/hrStaffHelpers';

export interface CriterionDefinition {
  key: string;
  labelKa: string;
  tone: string;
}

export interface CriterionCountItem extends CriterionDefinition {
  count: number;
}

export interface SyncedDutyItem {
  id: string;
  criterionKey: string;
  criterionLabelKa: string;
  criterionTone: string;
  criteriaKeys: string[];
  dutyType: string;
  dutyTypeLabelKa: string;
  title: string;
  referenceCode: string;
  creditorName?: string;
  debtorName?: string;
  counterparty: string;
  locationHint?: string | null;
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
  urgentCount: number;
  totalCount: number;
  lastActivityAt?: string | null;
  criteriaCounts: Record<string, number>;
  criteriaItems: CriterionCountItem[];
  dutyHighlights: Array<{ key?: string; label: string; value: string; tone?: string }>;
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
  portalLiveQueueLabel: string;
  criteriaDefinitions?: CriterionDefinition[];
  criteriaTotals?: CriterionCountItem[];
}

export interface StaffWorkExecutionPayload {
  syncedAt: string;
  roleCriteriaDefinitions?: Record<string, CriterionDefinition[]>;
  totals: {
    employeesCount: number;
    urgentCount: number;
  };
  byRoleSummary: RoleExecutionSummary[];
  employees: StaffWorkEmployeeRow[];
}

const FALLBACK_ROLE_CRITERIA: Record<string, CriterionDefinition[]> = {
  OPERATOR: [
    { key: 'SCHEDULED_CALL', labelKa: 'ჩანიშნული ზარი', tone: 'sky' },
    { key: 'CALLS_MADE', labelKa: 'განხორციელებული ზარები', tone: 'blue' },
    { key: 'AGREEMENT_REACHED', labelKa: 'მიღწეული შეთანხმება', tone: 'emerald' },
    { key: 'SCHEDULE_CREATED', labelKa: 'შედგენილი გრაფიკი', tone: 'teal' },
    { key: 'PROMISE', labelKa: 'დაპირება', tone: 'indigo' },
    { key: 'COMMENT_ADDED', labelKa: 'დადებული კომენტარი', tone: 'amber' },
  ],
  FIELD_OFFICER: [
    { key: 'SCHEDULED_VISITS', labelKa: 'ჩანიშნული ვიზიტები', tone: 'sky' },
    { key: 'EXECUTED_VISITS', labelKa: 'განხორციელებული ვიზიტები', tone: 'blue' },
    { key: 'VISIT', labelKa: 'ვიზიტი', tone: 'slate' },
    { key: 'AGREEMENT_REACHED', labelKa: 'მიღწეული შეთანხმება', tone: 'emerald' },
    { key: 'SCHEDULE_CREATED', labelKa: 'შედგენილი გრაფიკი', tone: 'teal' },
    { key: 'PROMISE', labelKa: 'დაპირება', tone: 'indigo' },
    { key: 'COMMENT_ADDED', labelKa: 'დადებული კომენტარი', tone: 'amber' },
  ],
  LEGAL: [
    { key: 'LAWSUIT_FILED', labelKa: 'შეტანილი სარჩელი', tone: 'blue' },
    { key: 'AGREEMENT_REACHED', labelKa: 'მიღწეული შეთანხმება', tone: 'emerald' },
    { key: 'WON_DISPUTE', labelKa: 'მოგებული დავა', tone: 'teal' },
    { key: 'SCHEDULE_APPLIED', labelKa: 'დადებული გრაფიკი', tone: 'indigo' },
    { key: 'ENFORCEMENT', labelKa: 'სააღსრულებო წარმოება', tone: 'amber' },
  ],
};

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
};

const TONE_BADGE_CLASS: Record<string, string> = {
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  teal: 'bg-teal-50 text-teal-800 border-teal-200',
  blue: 'bg-blue-50 text-blue-800 border-blue-200',
  sky: 'bg-sky-50 text-sky-800 border-sky-200',
  indigo: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

const TONE_KPI_CARD_CLASS: Record<string, { box: string; label: string; value: string }> = {
  emerald: {
    box: 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100/70',
    label: 'text-emerald-700',
    value: 'text-emerald-950',
  },
  teal: {
    box: 'bg-teal-50 border-teal-200 hover:bg-teal-100/70',
    label: 'text-teal-700',
    value: 'text-teal-950',
  },
  blue: {
    box: 'bg-blue-50 border-blue-200 hover:bg-blue-100/70',
    label: 'text-blue-700',
    value: 'text-blue-950',
  },
  sky: {
    box: 'bg-sky-50 border-sky-200 hover:bg-sky-100/70',
    label: 'text-sky-700',
    value: 'text-sky-950',
  },
  indigo: {
    box: 'bg-indigo-50 border-indigo-200 hover:bg-indigo-100/70',
    label: 'text-indigo-700',
    value: 'text-indigo-950',
  },
  amber: {
    box: 'bg-amber-50 border-amber-200 hover:bg-amber-100/70',
    label: 'text-amber-800',
    value: 'text-amber-950',
  },
  rose: {
    box: 'bg-rose-50 border-rose-200 hover:bg-rose-100/70',
    label: 'text-rose-700',
    value: 'text-rose-950',
  },
  slate: {
    box: 'bg-slate-100 border-slate-200 hover:bg-slate-200/70',
    label: 'text-slate-700',
    value: 'text-slate-900',
  },
};

const TONE_DOT_CLASS: Record<string, string> = {
  emerald: 'bg-emerald-500',
  teal: 'bg-teal-500',
  blue: 'bg-blue-500',
  sky: 'bg-sky-500',
  indigo: 'bg-indigo-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  slate: 'bg-slate-500',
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

function getCriteriaForRole(
  role: string,
  payload?: StaffWorkExecutionPayload | null,
): CriterionDefinition[] {
  return (
    payload?.roleCriteriaDefinitions?.[role] ||
    FALLBACK_ROLE_CRITERIA[role] ||
    []
  );
}

export default function StaffWorkExecutionView() {
  const [payload, setPayload] = useState<StaffWorkExecutionPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Role tab & role-specific evaluation criterion filter
  const [selectedRole, setSelectedRole] = useState<string>('ALL');
  const [criterionFilter, setCriterionFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Expandable filters
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState<boolean>(false);
  const [hrStatusFilter, setHrStatusFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  // Selection, pagination & auto-refresh
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(true);

  // Duty Case Card (Dossier) modal
  const [dossierEmployeeId, setDossierEmployeeId] = useState<string | null>(null);
  const [dossierCriterionTab, setDossierCriterionTab] = useState<string>('ALL');
  const [dossierSearch, setDossierSearch] = useState<string>('');
  const [dossierPage, setDossierPage] = useState<number>(1);
  const [dossierPageSize, setDossierPageSize] = useState<number>(10);
  const dossierTableScrollRef = useRef<HTMLDivElement | null>(null);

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
          err?.message || 'თანამშრომელთა საქმიანობის ჩატვირთვა ვერ მოხერხდა.',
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

  useEffect(() => {
    if (!autoSyncEnabled) return;
    const timer = setInterval(() => {
      loadExecutionData(true);
    }, 30000);
    return () => clearInterval(timer);
  }, [autoSyncEnabled, loadExecutionData]);

  const handleSelectRole = (nextRole: string) => {
    setSelectedRole(nextRole);
    setCriterionFilter('ALL');
    setSelectedIds([]);
  };

  const selectedRoleCriteria = useMemo(() => {
    if (selectedRole === 'ALL') return [];
    return getCriteriaForRole(selectedRole, payload);
  }, [selectedRole, payload]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedRole !== 'ALL') count++;
    if (criterionFilter !== 'ALL') count++;
    if (hrStatusFilter !== 'ALL') count++;
    if (dateFrom) count++;
    if (dateTo) count++;
    return count;
  }, [selectedRole, criterionFilter, hrStatusFilter, dateFrom, dateTo]);

  const resetAllFilters = () => {
    setSelectedRole('ALL');
    setCriterionFilter('ALL');
    setSearchQuery('');
    setHrStatusFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setSelectedIds([]);
    setCurrentPage(1);
  };

  const allEmployees = payload?.employees || [];

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return allEmployees.filter((emp) => {
      if (selectedRole !== 'ALL' && emp.role !== selectedRole) return false;
      if (hrStatusFilter !== 'ALL' && emp.employmentStatus !== hrStatusFilter) return false;

      if (criterionFilter !== 'ALL') {
        if (criterionFilter === 'HAS_ACTIVITY') {
          if (emp.totalCount === 0) return false;
        } else if ((emp.criteriaCounts?.[criterionFilter] || 0) === 0) {
          return false;
        }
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
            (t.creditorName || '').toLowerCase().includes(q) ||
            (t.debtorName || '').toLowerCase().includes(q) ||
            t.referenceCode.toLowerCase().includes(q) ||
            t.counterparty.toLowerCase().includes(q) ||
            (t.criterionLabelKa || '').toLowerCase().includes(q),
        );
        if (!matchEmp && !matchTask) return false;
      }
      return true;
    });
  }, [allEmployees, selectedRole, hrStatusFilter, criterionFilter, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedRole, hrStatusFilter, criterionFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  const paginatedEmployees = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredEmployees.slice(start, start + pageSize);
  }, [filteredEmployees, currentPage, pageSize]);

  // Role-specific header summary totals across filtered employees
  const selectedRoleHeaderTotals = useMemo(() => {
    if (selectedRole === 'ALL') return [];
    return selectedRoleCriteria.map((c) => ({
      ...c,
      count: filteredEmployees.reduce(
        (sum, emp) => sum + (emp.criteriaCounts?.[c.key] || 0),
        0,
      ),
    }));
  }, [selectedRole, selectedRoleCriteria, filteredEmployees]);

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
    const allPageSelected =
      pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const openEmployeeDossier = (empId: string, criterionKey = 'ALL') => {
    setDossierEmployeeId(empId);
    setDossierCriterionTab(criterionKey);
    setDossierSearch('');
    setDossierPage(1);
  };

  const dossierEmployee = useMemo(
    () => allEmployees.find((e) => e.id === dossierEmployeeId) || null,
    [allEmployees, dossierEmployeeId],
  );

  const dossierCriteria = useMemo<CriterionCountItem[]>(() => {
    if (!dossierEmployee) return [];
    if (dossierEmployee.criteriaItems && dossierEmployee.criteriaItems.length > 0) {
      return dossierEmployee.criteriaItems;
    }
    const defs = getCriteriaForRole(dossierEmployee.role, payload);
    return defs.map((def) => ({
      ...def,
      count: dossierEmployee.tasks.filter((t) => t.criteriaKeys?.includes(def.key)).length,
    }));
  }, [dossierEmployee, payload]);

  const filteredDossierTasks = useMemo(() => {
    if (!dossierEmployee) return [];
    const q = dossierSearch.trim().toLowerCase();
    return dossierEmployee.tasks.filter((t) => {
      if (dossierCriterionTab !== 'ALL') {
        const matchesTab =
          (t.criteriaKeys || []).includes(dossierCriterionTab) ||
          t.criterionKey === dossierCriterionTab;
        if (!matchesTab) return false;
      }
      if (q) {
        return (
          (t.creditorName || '').toLowerCase().includes(q) ||
          (t.debtorName || '').toLowerCase().includes(q) ||
          t.referenceCode.toLowerCase().includes(q) ||
          t.counterparty.toLowerCase().includes(q) ||
          t.statusLabelKa.toLowerCase().includes(q) ||
          (t.criterionLabelKa || '').toLowerCase().includes(q) ||
          (t.visitComment || '').toLowerCase().includes(q) ||
          (t.notes || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [dossierEmployee, dossierCriterionTab, dossierSearch]);

  useEffect(() => {
    setDossierPage(1);
  }, [dossierEmployeeId, dossierCriterionTab, dossierSearch]);

  const dossierTotalPages = Math.max(
    1,
    Math.ceil(filteredDossierTasks.length / dossierPageSize),
  );
  const safeDossierPage = Math.min(dossierPage, dossierTotalPages);

  const paginatedDossierTasks = useMemo(() => {
    const start = (safeDossierPage - 1) * dossierPageSize;
    return filteredDossierTasks.slice(start, start + dossierPageSize);
  }, [filteredDossierTasks, safeDossierPage, dossierPageSize]);

  const dossierPageNumbers = useMemo(() => {
    const pages: (number | 'ellipsis-start' | 'ellipsis-end')[] = [];
    if (dossierTotalPages <= 7) {
      for (let i = 1; i <= dossierTotalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safeDossierPage > 3) pages.push('ellipsis-start');
      const start = Math.max(2, safeDossierPage - 1);
      const end = Math.min(dossierTotalPages - 1, safeDossierPage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (safeDossierPage < dossierTotalPages - 2) pages.push('ellipsis-end');
      pages.push(dossierTotalPages);
    }
    return pages;
  }, [safeDossierPage, dossierTotalPages]);

  const goToDossierPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(dossierTotalPages, nextPage));
    setDossierPage(clamped);
    dossierTableScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExportExcel = () => {
    const rowsSource =
      selectedIds.length > 0 ? selectedEmployeesList : filteredEmployees;
    if (rowsSource.length === 0) {
      alert('ექსპორტისთვის ჩანაწერები ვერ მოიძებნა.');
      return;
    }

    const summarySheetRows = rowsSource.map((e) => {
      const base: Record<string, any> = {
        'პირადი №': e.personalId,
        'თანამშრომელი': e.fullName,
        'პოზიცია / როლი': e.roleTitleKa || ROLE_TITLES_KA[e.role] || e.role,
        'პორტალი': e.portalLabelKa,
      };
      for (const c of e.criteriaItems || []) {
        base[c.labelKa] = c.count;
      }
      base['სულ ჩანაწერი'] = e.totalCount;
      base['ბოლო აქტივობა'] = formatDateTimeKa(e.lastActivityAt);
      return base;
    });

    const detailSheetRows: any[] = [];
    for (const emp of rowsSource) {
      for (const task of emp.tasks) {
        detailSheetRows.push({
          'თანამშრომელი': emp.fullName,
          'როლი': emp.roleTitleKa,
          'შეფასების კრიტერიუმი': task.criterionLabelKa,
          'კრედიტორი': task.creditorName || '',
          'დებიტორი': task.debtorName || task.counterparty || '',
          'კოდი / საქმე №': task.referenceCode,
          'ტიპი': task.dutyTypeLabelKa,
          'თანხა (₾)': task.amountGel ?? '',
          'დეტალური სტატუსი': task.statusLabelKa,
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
    XLSX.utils.book_append_sheet(wb, ws1, 'თანამშრომლების შეფასება');
    if (detailSheetRows.length > 0) {
      const ws2 = XLSX.utils.json_to_sheet(detailSheetRows);
      XLSX.utils.book_append_sheet(wb, ws2, 'საქმის ბარათი - დეტალები');
    }
    const stamp = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `staff_evaluation_${stamp}.xlsx`);
  };

  const handleExportSingleEmployeeDossier = (emp: StaffWorkEmployeeRow) => {
    const rows = emp.tasks.map((t) => ({
      'შეფასების კრიტერიუმი': t.criterionLabelKa,
      'კრედიტორი': t.creditorName || '',
      'დებიტორი': t.debtorName || t.counterparty || '',
      'კოდი / საქმე №': t.referenceCode,
      'ტიპი': t.dutyTypeLabelKa,
      'თანხა (₾)': t.amountGel ?? '',
      'დეტალური სტატუსი': t.statusLabelKa,
      'დეტალური აღწერა / ვიზიტის კომენტარი *':
        emp.role === 'FIELD_OFFICER'
          ? t.statusCode !== 'PENDING'
            ? t.visitComment || ''
            : ''
          : t.notes || '',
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
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-5 border-b border-border-subtle">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-sm shrink-0">
            <span className="material-symbols-outlined text-2xl">work_history</span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-headline-sm font-headline-sm font-bold text-text-primary">
                თანამშრომელთა მოვალეობები &amp; შესრულებული სამუშაოები
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200 font-mono text-xs font-bold">
                {filteredEmployees.length} თანამშრომელი
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 font-mono text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-pulse" />
                Live Portal Sync
              </span>
            </div>
            <p className="text-body-sm font-body-sm text-text-muted mt-0.5">
              თითოეული პოზიციის შეფასების კრიტერიუმების სინქრონიზებული კონტროლი — აირჩიეთ თანამშრომლის ტიპი დეტალური კრიტერიუმების სანახავად
            </p>
          </div>
        </div>

        {/* Role-Specific Criteria Summary Pills (or Department Breakdown in ALL view) */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {selectedRole !== 'ALL' ? (
            selectedRoleHeaderTotals.map((c) => {
              const active = criterionFilter === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() =>
                    setCriterionFilter((prev) => (prev === c.key ? 'ALL' : c.key))
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-primary text-white border-primary shadow-xs'
                      : TONE_BADGE_CLASS[c.tone] || TONE_BADGE_CLASS.slate
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-white' : TONE_DOT_CLASS[c.tone] || TONE_DOT_CLASS.slate
                    }`}
                  />
                  <span>
                    {c.labelKa}: {c.count}
                  </span>
                </button>
              );
            })
          ) : (
            (payload?.byRoleSummary || []).map((r) => {
              const style = ROLE_VISUAL_STYLE[r.role] || ROLE_VISUAL_STYLE.OPERATOR;
              return (
                <button
                  key={r.role}
                  type="button"
                  onClick={() => handleSelectRole(r.role)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold transition cursor-pointer hover:opacity-90 ${style.badgeClass}`}
                >
                  <span className="material-symbols-outlined text-[15px]">{style.icon}</span>
                  <span>
                    {r.roleTitleKa}: {r.employeesCount}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Interactive Employee-Type Cards Showing Role-Specific Evaluation Criteria */}
      {payload?.byRoleSummary && payload.byRoleSummary.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {payload.byRoleSummary.map((r) => {
            const style = ROLE_VISUAL_STYLE[r.role] || ROLE_VISUAL_STYLE.OPERATOR;
            const isSelected = selectedRole === r.role;
            const roleCriteriaTotals = r.criteriaTotals || [];
            return (
              <button
                key={r.role}
                type="button"
                onClick={() => handleSelectRole(isSelected ? 'ALL' : r.role)}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer group ${
                  isSelected
                    ? 'bg-teal-600 text-white border-teal-600 shadow-md ring-2 ring-teal-500/25'
                    : 'bg-white hover:border-teal-300 border-slate-200 hover:shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                        isSelected ? 'bg-white/20 text-white' : style.badgeClass
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">{style.icon}</span>
                    </span>
                    <div
                      className={`text-xs font-bold truncate ${
                        isSelected ? 'text-white' : 'text-text-primary'
                      }`}
                    >
                      {r.roleTitleKa}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {r.employeesCount} კადრი
                  </span>
                </div>

                {/* Role-Specific Criteria Micro-Summary inside each Role Card */}
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {roleCriteriaTotals.map((c) => (
                    <span
                      key={c.key}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                        isSelected
                          ? 'bg-white/15 text-white border-white/25'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {c.labelKa}: <strong className="font-mono">{c.count}</strong>
                    </span>
                  ))}
                </div>

                <div
                  className={`mt-2 text-[10px] truncate ${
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

      {/* Selected Role Focus Banner */}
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
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleSelectRole('ALL')}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-teal-100 text-teal-800 border border-teal-200 font-semibold cursor-pointer"
          >
            ყველა პოზიციის ჩვენება
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 p-1.5 bg-slate-100/80 rounded-2xl border border-slate-200">
        <div className="flex flex-wrap items-center p-1 bg-white rounded-xl shadow-xs border border-slate-200/80 gap-1">
          <button
            type="button"
            onClick={() => handleSelectRole('ALL')}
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
              onClick={() => handleSelectRole(r.role)}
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
            <span
              className={`w-2 h-2 rounded-full ${
                autoSyncEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
              }`}
            />
            <span>Auto</span>
          </button>

          <button
            type="button"
            onClick={() => loadExecutionData(false)}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 text-xs text-text-primary font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
          >
            <span
              className={`material-symbols-outlined text-[16px] ${
                loading ? 'animate-spin' : ''
              }`}
            >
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

      {/* Expandable Filter Panel */}
      {isFilterPanelOpen && (
        <div className="p-4 rounded-xl bg-slate-50/90 border border-slate-200 space-y-3 animate-fadeIn">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <span className="material-symbols-outlined text-primary text-[18px]">filter_list</span>
              <span>დეტალური ფილტრაცია — თანამშრომლის პოზიცია და შეფასების კრიტერიუმები</span>
            </div>
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-xs text-primary hover:underline font-semibold cursor-pointer"
            >
              ყველა ფილტრის მოხსნა
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {/* 1. Role Filter */}
            <div>
              <label className="block text-slate-600 font-semibold mb-1">
                თანამშრომლის ტიპი (როლი):
              </label>
              <select
                value={selectedRole}
                onChange={(e) => handleSelectRole(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
              >
                <option value="ALL">ყველა თანამშრომელი</option>
                <option value="FIELD_OFFICER">ვიზიტორი</option>
                <option value="OPERATOR">კრედიტ მენეჯერი</option>
                <option value="LEGAL">იურისტი</option>
              </select>
            </div>

            {/* 2. Role-Specific Evaluation Criterion Filter */}
            <div>
              <label className="block text-slate-600 font-semibold mb-1">
                შეფასების კრიტერიუმი:
              </label>
              <select
                value={criterionFilter}
                onChange={(e) => setCriterionFilter(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
              >
                <option value="ALL">ყველა მაჩვენებელი</option>
                <option value="HAS_ACTIVITY">მხოლოდ აქტიური ჩანაწერების მქონე</option>
                {selectedRoleCriteria.map((c) => (
                  <option key={c.key} value={c.key}>
                    აქვს: {c.labelKa} (≥ 1)
                  </option>
                ))}
              </select>
            </div>

            {/* 3. HR / System Status */}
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

            {/* 4. Period Date Range */}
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

      {/* Selection Banner */}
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

      {/* Main Dynamic Evaluation Table */}
      <div className="overflow-x-auto rounded-xl border border-border-subtle shadow-2xs">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100/90 text-text-secondary border-b border-border-subtle font-semibold uppercase tracking-wider text-[11px]">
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
              <th className="py-3 px-4 whitespace-nowrap">თანამშრომელი</th>
              {selectedRole === 'ALL' ? (
                <>
                  <th className="py-3 px-4 whitespace-nowrap">პოზიცია / პორტალი</th>
                  <th className="py-3 px-4">შეფასების კრიტერიუმები (პოზიციის მიხედვით)</th>
                  <th className="py-3 px-4 text-center whitespace-nowrap">სულ ჩანაწერი</th>
                </>
              ) : (
                selectedRoleCriteria.map((criterion) => (
                  <th
                    key={criterion.key}
                    className="py-2.5 px-2.5 text-center leading-tight min-w-[96px] max-w-[130px]"
                  >
                    {criterion.labelKa}
                  </th>
                ))
              )}
              <th className="py-3 px-4 whitespace-nowrap">ბოლო აქტივობა</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">მოქმედებები</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle bg-white text-text-primary">
            {loading && !payload ? (
              <tr>
                <td
                  colSpan={selectedRole === 'ALL' ? 7 : selectedRoleCriteria.length + 4}
                  className="py-12 text-center text-text-muted"
                >
                  <div className="inline-flex items-center gap-2 text-sm">
                    <span className="w-5 h-5 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                    <span>პორტალებიდან ცოცხალი მონაცემების სინქრონიზაცია...</span>
                  </div>
                </td>
              </tr>
            ) : paginatedEmployees.length === 0 ? (
              <tr>
                <td
                  colSpan={selectedRole === 'ALL' ? 7 : selectedRoleCriteria.length + 4}
                  className="py-12 text-center text-text-muted"
                >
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
                const roleStyle = ROLE_VISUAL_STYLE[emp.role] || ROLE_VISUAL_STYLE.OPERATOR;
                const hrMeta = resolveHrStatusMeta(emp);
                const isSelected = selectedIds.includes(emp.id);
                const rowCriteria = emp.criteriaItems || [];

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
                        <HrStaffAvatar
                          photoUrl={emp.photoUrl}
                          name={emp.fullName}
                          size="md"
                          rounded="xl"
                        />
                        <div>
                          <div className="font-bold text-text-primary text-[13px]">
                            {emp.fullName}
                          </div>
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

                    {selectedRole === 'ALL' ? (
                      <>
                        {/* Role & Portal */}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectRole(emp.role);
                            }}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-bold text-[11px] cursor-pointer hover:opacity-85 ${roleStyle.badgeClass}`}
                            title={`${emp.roleTitleKa}-ის კრიტერიუმებზე გადართვა`}
                          >
                            <span className="material-symbols-outlined text-[15px]">
                              {roleStyle.icon}
                            </span>
                            <span>
                              {emp.roleTitleKa || ROLE_TITLES_KA[emp.role] || emp.role}
                            </span>
                          </button>
                          <div className="text-[11px] text-text-muted mt-1">
                            {emp.portalLabelKa}
                          </div>
                        </td>

                        {/* Role-Specific Criteria Chips (clickable -> Case Card filtered to that criterion) */}
                        <td
                          className="py-3 px-4 min-w-[320px]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-wrap gap-1.5">
                            {rowCriteria.map((c) => (
                              <button
                                key={c.key}
                                type="button"
                                onClick={() => openEmployeeDossier(emp.id, c.key)}
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] transition hover:opacity-85 cursor-pointer ${
                                  TONE_BADGE_CLASS[c.tone] || TONE_BADGE_CLASS.slate
                                }`}
                                title={`საქმის ბარათში ნახვა: ${c.labelKa}`}
                              >
                                <span>{c.labelKa}:</span>
                                <span className="font-mono font-bold">{c.count}</span>
                              </button>
                            ))}
                          </div>
                        </td>

                        {/* Total Synced Items */}
                        <td
                          className="py-3 px-4 text-center whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openEmployeeDossier(emp.id, 'ALL')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-mono font-bold text-xs transition cursor-pointer"
                          >
                            {emp.totalCount}
                          </button>
                        </td>
                      </>
                    ) : (
                      selectedRoleCriteria.map((criterion) => {
                        const val = emp.criteriaCounts?.[criterion.key] || 0;
                        const badgeCls =
                          val > 0
                            ? TONE_BADGE_CLASS[criterion.tone] || TONE_BADGE_CLASS.slate
                            : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100';
                        return (
                          <td
                            key={criterion.key}
                            className="py-3 px-2.5 text-center whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => openEmployeeDossier(emp.id, criterion.key)}
                              className={`inline-flex items-center justify-center min-w-[40px] gap-1 px-2.5 py-1 rounded-lg border font-mono font-bold text-xs transition cursor-pointer hover:opacity-85 ${badgeCls}`}
                              title={`${emp.fullName} — ${criterion.labelKa}: ${val}`}
                            >
                              {val > 0 && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    TONE_DOT_CLASS[criterion.tone] || TONE_DOT_CLASS.slate
                                  }`}
                                />
                              )}
                              <span>{val}</span>
                            </button>
                          </td>
                        );
                      })
                    )}

                    {/* Last Activity */}
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-slate-600">
                      {emp.lastActivityAt
                        ? formatDateTimeKa(emp.lastActivityAt)
                        : formatHrDate(emp.joinedDate)}
                    </td>

                    {/* Row Actions */}
                    <td
                      className="py-3 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openEmployeeDossier(emp.id, 'ALL')}
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-primary bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                        title="საქმის ბარათის ნახვა"
                      >
                        <span className="material-symbols-outlined text-[14px]">badge</span>
                        <span>საქმის ბარათი ({emp.totalCount})</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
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

      {/* Synchronized Employee Case Card Modal ("საქმის ბარათი") */}
      {dossierEmployee && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          onClick={() => setDossierEmployeeId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-border-subtle shadow-2xl w-[96vw] max-w-[1720px] h-[92vh] max-h-[94vh] flex flex-col overflow-hidden animate-fadeIn"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="shrink-0 px-6 py-4 bg-slate-50 border-b border-border-subtle flex flex-wrap items-center justify-between gap-4">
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
                        (ROLE_VISUAL_STYLE[dossierEmployee.role] || ROLE_VISUAL_STYLE.OPERATOR)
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

            {/* Role-Specific Evaluation Criteria KPI Cards & Filter Tabs inside Case Card */}
            <div className="p-5 space-y-4 flex-1 min-h-0 flex flex-col overflow-hidden">
              <div
                className={`shrink-0 grid gap-2.5 ${
                  dossierCriteria.length >= 7
                    ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-7'
                    : dossierCriteria.length === 6
                    ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'
                    : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
                }`}
              >
                {dossierCriteria.map((c) => {
                  const toneStyle =
                    TONE_KPI_CARD_CLASS[c.tone] || TONE_KPI_CARD_CLASS.slate;
                  const isActive = dossierCriterionTab === c.key;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() =>
                        setDossierCriterionTab((prev) => (prev === c.key ? 'ALL' : c.key))
                      }
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        toneStyle.box
                      } ${isActive ? 'ring-2 ring-primary shadow-xs' : ''}`}
                    >
                      <div className={`text-[11px] font-semibold leading-snug ${toneStyle.label}`}>
                        {c.labelKa}
                      </div>
                      <div className={`text-xl font-bold font-mono mt-1 ${toneStyle.value}`}>
                        {c.count}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Filter Tabs by Role Criterion & Search inside Case Card */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 bg-slate-100/80 p-2 rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setDossierCriterionTab('ALL')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      dossierCriterionTab === 'ALL'
                        ? 'bg-primary text-white shadow-xs'
                        : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200'
                    }`}
                  >
                    ყველა ({dossierEmployee.totalCount})
                  </button>
                  {dossierCriteria.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setDossierCriterionTab(c.key)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        dossierCriterionTab === c.key
                          ? 'bg-primary text-white shadow-xs'
                          : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200'
                      }`}
                    >
                      {c.labelKa} ({c.count})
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
                    placeholder="ფილტრი ჩანაწერებში..."
                    className="pl-8 pr-3 py-1 bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-primary w-52"
                  />
                </div>
              </div>

              {/* Synced Case Card Tasks Table */}
              <div
                ref={dossierTableScrollRef}
                className="flex-1 min-h-0 overflow-auto rounded-xl border border-border-subtle bg-white"
              >
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead className="sticky top-0 z-10 bg-slate-100 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
                    <tr className="text-text-secondary text-xs font-semibold">
                      <th className="py-3 px-3.5 whitespace-nowrap min-w-[190px]">შეფასების კრიტერიუმი</th>
                      <th className="py-3 px-3.5 whitespace-nowrap min-w-[175px]">კრედიტორი</th>
                      <th className="py-3 px-3.5 whitespace-nowrap min-w-[190px]">დებიტორი</th>
                      <th className="py-3 px-3.5 whitespace-nowrap min-w-[155px]">კოდი / საქმე №</th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap min-w-[105px]">თანხა</th>
                      <th className="py-3 px-3.5 whitespace-nowrap min-w-[165px]">დეტალური სტატუსი</th>
                      <th className="py-3 px-3.5 min-w-[300px]">
                        {dossierEmployee.role === 'FIELD_OFFICER'
                          ? 'დეტალური აღწერა / ვიზიტის კომენტარი *'
                          : 'დეტალური აღწერა / კომენტარი'}
                      </th>
                      <th className="py-3 px-3.5 whitespace-nowrap min-w-[130px]">თარიღი</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle bg-white">
                    {filteredDossierTasks.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-16 text-center text-text-muted text-sm">
                          ამ კრიტერიუმში ჩანაწერები არ ფიქსირდება
                        </td>
                      </tr>
                    ) : (
                      paginatedDossierTasks.map((task) => {
                        const activeTabCriterion =
                          dossierCriterionTab !== 'ALL'
                            ? dossierCriteria.find((c) => c.key === dossierCriterionTab)
                            : null;
                        const badgeLabel = activeTabCriterion?.labelKa || task.criterionLabelKa;
                        const badgeTone = activeTabCriterion?.tone || task.criterionTone || 'slate';
                        const secondaryCriteria = dossierCriteria.filter(
                          (c) =>
                            (task.criteriaKeys || []).includes(c.key) &&
                            c.labelKa !== badgeLabel,
                        );

                        const commentText =
                          dossierEmployee.role === 'FIELD_OFFICER'
                            ? task.statusCode !== 'PENDING'
                              ? task.visitComment || null
                              : null
                            : task.notes || null;

                        return (
                          <tr key={task.id} className="hover:bg-slate-50/70 align-top">
                            <td className="py-3 px-3.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${
                                  TONE_BADGE_CLASS[badgeTone] || TONE_BADGE_CLASS.slate
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    TONE_DOT_CLASS[badgeTone] || TONE_DOT_CLASS.slate
                                  }`}
                                />
                                {badgeLabel}
                              </span>
                              {secondaryCriteria.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {secondaryCriteria.map((sc) => (
                                    <span
                                      key={sc.key}
                                      className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold whitespace-nowrap"
                                    >
                                      + {sc.labelKa}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td
                              className="py-3 px-3.5 font-semibold text-text-primary min-w-[175px] max-w-[240px] whitespace-normal break-words leading-snug"
                              title={task.creditorName || '—'}
                            >
                              {task.creditorName || '—'}
                            </td>
                            <td
                              className="py-3 px-3.5 min-w-[190px] max-w-[260px]"
                              title={task.counterparty || task.debtorName || '—'}
                            >
                              <div className="font-semibold text-slate-800 whitespace-normal break-words leading-snug">
                                {task.debtorName || task.counterparty || '—'}
                              </div>
                              {task.locationHint && (
                                <div className="text-[11px] text-text-muted whitespace-normal break-words mt-0.5">
                                  {task.locationHint}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <div className="font-mono font-bold text-slate-700">
                                {task.referenceCode}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-text-muted mt-0.5">
                                <span>{task.dutyTypeLabelKa}</span>
                                {task.isSharedQueue && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                                    პორტალის საერთო რიგი
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3.5 text-right font-mono font-bold whitespace-nowrap">
                              {task.amountGel !== null && task.amountGel !== undefined
                                ? `${task.amountGel.toLocaleString('ka-GE')} ₾`
                                : '—'}
                            </td>
                            <td className="py-3 px-3.5 whitespace-nowrap">
                              <span className="inline-block px-2.5 py-1 rounded bg-slate-100 text-slate-800 border border-slate-200 text-xs font-medium">
                                {task.statusLabelKa}
                              </span>
                            </td>
                            <td className="py-3 px-3.5 min-w-[300px] max-w-[460px]">
                              {commentText ? (
                                <div
                                  className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-700 leading-relaxed whitespace-normal break-words"
                                  title={commentText}
                                >
                                  {commentText}
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                              {formatDateTimeKa(task.timestamp)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Case Card Table Pagination Footer */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-text-muted">
                <div>
                  ნაჩვენებია{' '}
                  <strong className="text-text-primary font-mono">
                    {filteredDossierTasks.length === 0
                      ? 0
                      : (safeDossierPage - 1) * dossierPageSize + 1}
                    –
                    {Math.min(
                      safeDossierPage * dossierPageSize,
                      filteredDossierTasks.length,
                    )}
                  </strong>{' '}
                  სულ{' '}
                  <strong className="text-text-primary font-mono">
                    {filteredDossierTasks.length}
                  </strong>{' '}
                  ჩანაწერიდან
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={dossierPageSize}
                    onChange={(e) => {
                      setDossierPageSize(Number(e.target.value));
                      setDossierPage(1);
                      dossierTableScrollRef.current?.scrollTo({ top: 0 });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-border-subtle bg-white text-xs text-text-primary cursor-pointer"
                  >
                    <option value={10}>10 / გვერდზე</option>
                    <option value={20}>20 / გვერდზე</option>
                    <option value={50}>50 / გვერდზე</option>
                  </select>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safeDossierPage <= 1}
                      onClick={() => goToDossierPage(safeDossierPage - 1)}
                      className="px-2.5 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed font-medium text-text-primary"
                    >
                      წინა
                    </button>

                    {dossierPageNumbers.map((item) =>
                      typeof item === 'number' ? (
                        <button
                          key={item}
                          type="button"
                          onClick={() => goToDossierPage(item)}
                          className={`min-w-[30px] px-2 py-1.5 rounded-lg border text-xs font-mono font-bold transition cursor-pointer ${
                            safeDossierPage === item
                              ? 'bg-primary text-white border-primary shadow-2xs'
                              : 'bg-white text-slate-700 border-border-subtle hover:bg-slate-50'
                          }`}
                        >
                          {item}
                        </button>
                      ) : (
                        <span key={item} className="px-1 text-slate-400 select-none">
                          ...
                        </span>
                      ),
                    )}

                    <button
                      type="button"
                      disabled={safeDossierPage >= dossierTotalPages}
                      onClick={() => goToDossierPage(safeDossierPage + 1)}
                      className="px-2.5 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed font-medium text-text-primary"
                    >
                      შემდეგი
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
