'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  authService,
  paymentsService,
  bonusesService,
  PaymentReceiptItem,
  AccountantCompanyGroup,
  AuthUser,
} from '@/services';
import { BASE_URL } from '@/services/apiClient';
import { getStaffLoginPath, resolveBrowserPortalMode } from '@/services/portalMode';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';
import MonitoringReadOnlyAlert from '@/components/MonitoringReadOnlyAlert';
import StaffNotificationBell from '@/components/chat/StaffNotificationBell';

interface AccountantFiltersState {
  search: string;
  creditorName: string;
  receiptNumber: string;
  caseNumber: string;
  debtorQuery: string;
  senderRole: string;
  status: string;
  minAmount: string;
  maxAmount: string;
  dateFrom: string;
  dateTo: string;
}

const INITIAL_ACCOUNTANT_FILTERS: AccountantFiltersState = {
  search: '',
  creditorName: 'ALL',
  receiptNumber: '',
  caseNumber: '',
  debtorQuery: '',
  senderRole: 'ALL',
  status: 'ALL',
  minAmount: '',
  maxAmount: '',
  dateFrom: '',
  dateTo: '',
};

const SENDER_ROLE_LABELS: Record<string, { label: string; cls: string }> = {
  ANALYST: { label: 'ანალიტიკოსი', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  OPERATOR: { label: 'კრედიტ მენეჯერი', cls: 'bg-purple-50 text-purple-800 border-purple-200' },
  LEGAL: { label: 'იურისტი', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  FIELD_OFFICER: { label: 'ვიზიტორი', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  ACCOUNTANT: { label: 'ბუღალტერი', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
  DEBTOR: { label: 'დებიტორი', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
};

const REJECTION_PRESETS = [
  'საბანკო ამონაწერში ჩარიცხვა არ ფიქსირდება (შესაძლო არასწორი / ყალბი ქვითარი)',
  'დოკუმენტში მითითებული თანხა არ ემთხვევა საქმის ჩარიცხვას',
  'ქვითარი გაურკვეველია / აკლია საბანკო რეკვიზიტები',
  'დუბლირებული გადახდის დოკუმენტი — უკვე ასახულია სისტემაში',
];

export default function AccountantDashboardPage() {
  const router = useRouter();
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [receipts, setReceipts] = useState<PaymentReceiptItem[]>([]);
  const [companyGroups, setCompanyGroups] = useState<AccountantCompanyGroup[]>([]);
  const [metrics, setMetrics] = useState({
    totalCount: 0,
    pendingCount: 0,
    confirmedByCreditorCount: 0,
    confirmedByAccountantCount: 0,
    rejectedCount: 0,
    totalConfirmedGEL: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [myBonusPercent, setMyBonusPercent] = useState<number>(1);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // CRM-format Filters & Grouping
  const [filters, setFilters] = useState<AccountantFiltersState>(INITIAL_ACCOUNTANT_FILTERS);
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [groupByCompany, setGroupByCompany] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Confirm Modal State
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentReceiptItem | null>(null);
  const [orderRationale, setOrderRationale] = useState('კრედიტორის სატელეფონო დასტურის საფუძველზე');
  const [orderNotes, setOrderNotes] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [confirmSuccess, setConfirmSuccess] = useState(false);

  // Reject / Return Modal State
  const [rejectTarget, setRejectTarget] = useState<PaymentReceiptItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const loadAccountantData = async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const [data, bonusInfo] = await Promise.all([
        paymentsService.getAccountantPayments(),
        bonusesService.getMySummary('ACCOUNTANT').catch(() => null),
      ]);
      if (data) {
        setReceipts(data.receipts || []);
        setCompanyGroups(data.groupedByCompany || []);
        setMetrics({
          totalCount: data.metrics?.totalCount || 0,
          pendingCount: data.metrics?.pendingCount || 0,
          confirmedByCreditorCount: data.metrics?.confirmedByCreditorCount || 0,
          confirmedByAccountantCount: data.metrics?.confirmedByAccountantCount || 0,
          rejectedCount: data.metrics?.rejectedCount || 0,
          totalConfirmedGEL: data.metrics?.totalConfirmedGEL || 0,
        });
      }
      if (bonusInfo && typeof bonusInfo.bonusPercent === 'number') {
        setMyBonusPercent(bonusInfo.bonusPercent);
      }
    } catch (err) {
      console.warn('Could not load accountant data:', err);
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  };

  useEffect(() => {
    let isMounted = true;
    async function init() {
      try {
        const me = await authService.getMe();
        if (!isMounted) return;
        const portalMode = resolveBrowserPortalMode();
        if (!me) {
          router.replace(`${getStaffLoginPath(portalMode)}?redirect=/accountant`);
          return;
        }
        if (portalMode === 'accountant' && me.role !== 'ACCOUNTANT') {
          authService.clearSession();
          window.location.href = '/?denied=role';
          return;
        }
        if (!authService.canAccessPage(me, '/accountant')) {
          if (portalMode !== 'accountant' && me.role !== 'ACCOUNTANT' && me.role !== 'ADMIN') {
            router.replace(authService.getFirstAllowedRoute(me));
          } else {
            setLoading(false);
          }
          return;
        }
        setCurrentUser(me);
        await loadAccountantData(false);
      } catch (err) {
        console.warn('Accountant init error:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    init();
    return () => {
      isMounted = false;
    };
  }, [router]);

  const handleLogout = async () => {
    await authService.logout();
    window.location.href = getStaffLoginPath();
  };

  const updateFilter = <K extends keyof AccountantFiltersState>(
    key: K,
    val: AccountantFiltersState[K],
  ) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
    setCurrentPage(1);
  };

  const resetFilters = () => {
    setFilters(INITIAL_ACCOUNTANT_FILTERS);
    setCurrentPage(1);
  };

  const activeFiltersCount = useMemo(() => {
    let c = 0;
    if (filters.search.trim()) c++;
    if (filters.creditorName !== 'ALL') c++;
    if (filters.receiptNumber.trim()) c++;
    if (filters.caseNumber.trim()) c++;
    if (filters.debtorQuery.trim()) c++;
    if (filters.senderRole !== 'ALL') c++;
    if (filters.status !== 'ALL') c++;
    if (filters.minAmount.trim()) c++;
    if (filters.maxAmount.trim()) c++;
    if (filters.dateFrom) c++;
    if (filters.dateTo) c++;
    return c;
  }, [filters]);

  const companyOptions = useMemo(() => {
    const set = new Set<string>();
    receipts.forEach((r) => {
      if (r.creditorName) set.add(r.creditorName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ka'));
  }, [receipts]);

  const filteredReceipts = useMemo(() => {
    const res = receipts.filter((r) => {
      if (filters.status !== 'ALL' && r.status !== filters.status) return false;
      if (filters.creditorName !== 'ALL' && r.creditorName !== filters.creditorName) return false;
      const senderRole = r.submittedByRole || 'DEBTOR';
      if (filters.senderRole !== 'ALL' && senderRole !== filters.senderRole) return false;

      if (filters.receiptNumber.trim()) {
        const q = filters.receiptNumber.toLowerCase().trim();
        const hit =
          (r.receiptNumber || '').toLowerCase().includes(q) ||
          (r.accountantOrderNumber || '').toLowerCase().includes(q);
        if (!hit) return false;
      }

      if (filters.caseNumber.trim()) {
        const q = filters.caseNumber.replace(/^#/, '').toLowerCase().trim();
        if (!(r.caseNumber || r.claim?.caseNumber || '').toLowerCase().includes(q)) return false;
      }

      if (filters.debtorQuery.trim()) {
        const q = filters.debtorQuery.toLowerCase().trim();
        const hit =
          (r.debtorName || '').toLowerCase().includes(q) ||
          (r.debtorIdentification || '').includes(q);
        if (!hit) return false;
      }

      const amt = Number(r.amount || 0);
      if (filters.minAmount.trim() && amt < Number(filters.minAmount)) return false;
      if (filters.maxAmount.trim() && amt > Number(filters.maxAmount)) return false;

      if (filters.dateFrom) {
        const dStr = new Date(r.paymentDate).toISOString().slice(0, 10);
        if (dStr < filters.dateFrom) return false;
      }
      if (filters.dateTo) {
        const dStr = new Date(r.paymentDate).toISOString().slice(0, 10);
        if (dStr > filters.dateTo) return false;
      }

      if (filters.search.trim()) {
        const q = filters.search.toLowerCase().trim();
        const hay = [
          r.receiptNumber,
          r.accountantOrderNumber,
          r.documentTitle,
          r.debtorName,
          r.debtorIdentification,
          r.creditorName,
          r.submittedByName,
          r.caseNumber || r.claim?.caseNumber,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    // Always order cleanly by Company (creditorName) first, then newest paymentDate
    return res.sort((a, b) => {
      const cmp = (a.creditorName || '').localeCompare(b.creditorName || '', 'ka');
      if (cmp !== 0) return cmp;
      return new Date(b.paymentDate).getTime() - new Date(a.paymentDate).getTime();
    });
  }, [receipts, filters]);

  const groupedFilteredByCompany = useMemo(() => {
    const map = new Map<
      string,
      {
        creditorName: string;
        creditorTaxId: string | null;
        items: PaymentReceiptItem[];
        pendingCount: number;
        confirmedGEL: number;
      }
    >();

    for (const r of filteredReceipts) {
      const key = r.creditorName || 'კომპანია მითითებული არაა';
      if (!map.has(key)) {
        map.set(key, {
          creditorName: key,
          creditorTaxId: r.creditorTaxId || null,
          items: [],
          pendingCount: 0,
          confirmedGEL: 0,
        });
      }
      const g = map.get(key)!;
      g.items.push(r);
      if (r.status === 'PENDING_CONFIRMATION') g.pendingCount += 1;
      if (r.status === 'CONFIRMED_BY_ACCOUNTANT' || r.status === 'CONFIRMED_BY_CREDITOR') {
        g.confirmedGEL += Number(r.amount || 0);
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.creditorName.localeCompare(b.creditorName, 'ka'),
    );
  }, [filteredReceipts]);

  const totalPages = Math.max(1, Math.ceil(filteredReceipts.length / pageSize));
  const paginatedFlatReceipts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredReceipts.slice(start, start + pageSize);
  }, [filteredReceipts, currentPage]);

  const handleConfirmByAccountant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReceipt) return;
    setConfirming(true);
    try {
      const fullNotes = `${orderRationale}${orderNotes ? ' - ' + orderNotes : ''}`;
      const updated = await paymentsService.confirmByAccountant(selectedReceipt.id, fullNotes);
      setConfirmSuccess(true);
      setToastMessage(`დოკუმენტი #${updated.receiptNumber} დადასტურდა და ასახულია სისტემაში!`);
      await loadAccountantData(false);
      setTimeout(() => {
        setConfirmSuccess(false);
        setSelectedReceipt(null);
        setOrderNotes('');
        openOfficialDocument(updated);
      }, 900);
    } catch (err: any) {
      alert(err?.message || 'ბრძანების დამოწმება ვერ მოხერხდა');
    } finally {
      setConfirming(false);
    }
  };

  const handleRejectByAccountant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectionReason.trim()) {
      alert('მიუთითეთ უარყოფის მიზეზი, რათა დოკუმენტი უკან დაუბრუნდეს გამომგზავნს.');
      return;
    }

    setRejecting(true);
    try {
      const updated = await paymentsService.rejectByAccountant(
        rejectTarget.id,
        rejectionReason.trim(),
      );
      setRejectTarget(null);
      setRejectionReason('');
      setToastMessage(
        `დოკუმენტი #${updated.receiptNumber} უარყოფილია და დაუბრუნდა გამომგზავნს (${updated.submittedByName || 'ავტორს'}).`,
      );
      await loadAccountantData(false);
    } catch (err: any) {
      alert(err?.message || 'უარყოფა ვერ მოხერხდა');
    } finally {
      setRejecting(false);
    }
  };

  const openDocumentAttachment = (r: PaymentReceiptItem) => {
    if (r.receiptFileUrl && r.receiptFileUrl.startsWith('/uploads/')) {
      window.open(`${BASE_URL}${r.receiptFileUrl}`, '_blank');
      return;
    }
    openOfficialDocument(r);
  };

  const openOfficialDocument = (receipt: PaymentReceiptItem) => {
    const isAccountant = receipt.status === 'CONFIRMED_BY_ACCOUNTANT';
    const docWindow = window.open('', '_blank');
    if (!docWindow) return;

    docWindow.document.write(`
      <!DOCTYPE html>
      <html lang="ka">
      <head>
        <meta charset="utf-8">
        <title>${isAccountant ? 'ბუღალტრის დასტურის ბრძანება' : 'გადახდის დოკუმენტი'} - #${receipt.receiptNumber}</title>
        <style>
          body { font-family: system-ui, -apple-system, sans-serif; padding: 40px; color: #0f172a; line-height: 1.6; max-width: 800px; margin: 0 auto; }
          .header { border-bottom: 2px solid ${isAccountant ? '#b45309' : '#002984'}; padding-bottom: 20px; margin-bottom: 25px; display: flex; justify-content: space-between; align-items: center; }
          .brand { font-size: 22px; font-weight: bold; color: ${isAccountant ? '#b45309' : '#002984'}; }
          .badge { background: ${isAccountant ? '#fef3c7' : '#ecfdf5'}; color: ${isAccountant ? '#92400e' : '#065f46'}; border: 1px solid ${isAccountant ? '#fde68a' : '#a7f3d0'}; padding: 6px 14px; border-radius: 9999px; font-size: 13px; font-weight: bold; }
          .title { font-size: 20px; font-weight: bold; text-align: center; margin: 25px 0 8px; color: #0f172a; }
          .table { width: 100%; border-collapse: collapse; margin: 25px 0; }
          .table th, .table td { border: 1px solid #e2e8f0; padding: 12px 16px; text-align: left; font-size: 14px; }
          .table th { background: #f8fafc; font-weight: 600; width: 38%; color: #475569; }
          .amount-tag { font-size: 18px; font-weight: bold; color: #059669; }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="brand">Debitinfo.GE • ფინანსური მოდული</div>
          <div class="badge">${isAccountant ? '✓ ბუღალტრის დასტური (#' + (receipt.accountantOrderNumber || '') + ')' : receipt.status}</div>
        </div>
        <div class="title">${isAccountant ? 'ბუღალტრული დასტურის ბრძანება' : 'საგადახდო დოკუმენტი'}</div>
        <table class="table">
          <tr><th>დოკუმენტის #</th><td><strong>#${receipt.receiptNumber}</strong></td></tr>
          <tr><th>კომპანია (კრედიტორი)</th><td>${receipt.creditorName}</td></tr>
          <tr><th>დებიტორი (გადამხდელი)</th><td>${receipt.debtorName}</td></tr>
          <tr><th>გამომგზავნი</th><td>${receipt.submittedByName || receipt.debtorName} (${receipt.submittedByRole || 'DEBTOR'})</td></tr>
          <tr><th>გადახდილი თანხა</th><td class="amount-tag">${Number(receipt.amount).toLocaleString('ka-GE')} ₾</td></tr>
          <tr><th>გადახდის თარიღი</th><td>${new Date(receipt.paymentDate).toLocaleDateString('ka-GE')}</td></tr>
          <tr><th>სტატუსი</th><td><strong>${receipt.status}</strong></td></tr>
          ${isAccountant ? `<tr><th>ბრძანების #</th><td><strong>${receipt.accountantOrderNumber || 'ACC-ORD-2026'}</strong></td></tr>` : ''}
          ${receipt.accountantOrderNotes ? `<tr><th>ბუღალტრის საფუძველი</th><td>${receipt.accountantOrderNotes}</td></tr>` : ''}
          ${receipt.rejectionReason ? `<tr><th>უარყოფის მიზეზი</th><td style="color:#b91c1c">${receipt.rejectionReason}</td></tr>` : ''}
        </table>
        <div class="no-print" style="margin-top: 30px; text-align: center;">
          <button onclick="window.print()" style="padding: 10px 24px; background: #002984; color: white; border: none; border-radius: 8px; cursor: pointer;">ბეჭდვა / PDF</button>
        </div>
      </body>
      </html>
    `);
    docWindow.document.close();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-bg" suppressHydrationWarning>
        <div className="p-8 rounded-2xl bg-surface-card border border-border-subtle shadow-xl flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-700">
            <span className="material-symbols-outlined text-2xl animate-spin">sync</span>
          </div>
          <div>
            <h3 className="font-headline-sm text-body-md font-semibold text-text-primary">
              ბუღალტერიის კონსოლის ჩატვირთვა...
            </h3>
          </div>
        </div>
      </div>
    );
  }

  const staffName = currentUser?.staffProfile?.fullName || currentUser?.email || 'მარიამ წიკლაური';
  const staffDept = currentUser?.staffProfile?.department || 'Financial & Accounting';

  const renderDocumentStatusBadge = (r: PaymentReceiptItem) => {
    if (r.status === 'PENDING_CONFIRMATION') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
          მოლოდინშია
        </span>
      );
    }
    if (r.status === 'CONFIRMED_BY_CREDITOR') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold">
          <span className="material-symbols-outlined text-[13px]">check_circle</span>
          კრედიტორით დადასტურებული
        </span>
      );
    }
    if (r.status === 'CONFIRMED_BY_ACCOUNTANT') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-xs font-semibold">
          <span className="material-symbols-outlined text-[13px]">verified</span>
          ბუღალტრით დადასტურებული
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-xs font-bold">
        <span className="material-symbols-outlined text-[13px]">cancel</span>
        უარყოფილი / დაბრუნებული
      </span>
    );
  };

  const renderDocumentRow = (r: PaymentReceiptItem) => {
    const isPending = r.status === 'PENDING_CONFIRMATION';
    const isConfirmedAccountant = r.status === 'CONFIRMED_BY_ACCOUNTANT';
    const isRejected = r.status === 'REJECTED';
    const senderMeta = SENDER_ROLE_LABELS[r.submittedByRole || 'DEBTOR'] || SENDER_ROLE_LABELS.DEBTOR;

    return (
      <tr
        key={r.id}
        className={`transition-colors ${
          isRejected
            ? 'bg-rose-50/35 hover:bg-rose-50/60'
            : isPending
            ? 'bg-amber-50/20 hover:bg-amber-50/50'
            : 'hover:bg-slate-50/70'
        }`}
      >
        <td className="py-3 px-3.5 font-data-mono-md">
          <div className="font-bold text-text-primary">#{r.receiptNumber}</div>
          <div className="text-[11px] text-text-muted font-sans truncate max-w-[190px]">
            {r.documentTitle || 'გადახდის დოკუმენტი'}
          </div>
          <div className="text-[11px] text-text-muted">
            {new Date(r.paymentDate).toLocaleDateString('ka-GE')}
            {r.caseNumber ? ` • საქმე #${r.caseNumber}` : ''}
          </div>
        </td>
        <td className="py-3 px-3.5">
          <div className="font-semibold text-text-primary text-xs">{r.creditorName}</div>
          {r.creditorTaxId && (
            <div className="text-[11px] text-text-muted font-mono">ს/კ: {r.creditorTaxId}</div>
          )}
        </td>
        <td className="py-3 px-3.5">
          <div className="font-medium text-text-primary">{r.debtorName}</div>
          {r.debtorIdentification && (
            <div className="text-[11px] text-text-muted font-mono">{r.debtorIdentification}</div>
          )}
        </td>
        <td className="py-3 px-3.5">
          <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${senderMeta.cls}`}>
            {senderMeta.label}
          </span>
          <div className="text-[11px] text-text-muted mt-0.5">{r.submittedByName || r.debtorName}</div>
        </td>
        <td className="py-3 px-3.5 text-right font-data-mono-md font-bold text-emerald-700 whitespace-nowrap">
          +{Number(r.amount).toLocaleString('ka-GE')} ₾
        </td>
        <td className="py-3 px-3.5 text-center">
          <div className="flex flex-col items-center gap-1">
            {renderDocumentStatusBadge(r)}
            {isRejected && r.rejectionReason && (
              <span
                className="text-[11px] text-rose-700 max-w-[200px] truncate"
                title={r.rejectionReason}
              >
                {r.rejectionReason}
              </span>
            )}
          </div>
        </td>
        <td className="py-3 px-3.5 text-right">
          <div className="flex items-center justify-end gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => openDocumentAttachment(r)}
              className="px-2.5 py-1 rounded-md border border-border-subtle hover:bg-slate-100 text-primary text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              title="დოკუმენტის გახსნა / შემოწმება"
            >
              <span className="material-symbols-outlined text-[14px]">
                {r.receiptFileUrl?.startsWith('/uploads/')
                  ? 'description'
                  : isConfirmedAccountant
                  ? 'picture_as_pdf'
                  : 'visibility'}
              </span>
              <span>{r.receiptFileUrl?.startsWith('/uploads/') ? 'დოკუმენტი' : isConfirmedAccountant ? 'ბრძანება' : 'ნახვა'}</span>
            </button>

            {isPending && (
              <>
                <button
                  type="button"
                  disabled={isMonitoringMode}
                  title={disabledTitle}
                  onClick={() => setSelectedReceipt(r)}
                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  დადასტურება
                </button>
                <button
                  type="button"
                  disabled={isMonitoringMode}
                  title={disabledTitle}
                  onClick={() => {
                    setRejectTarget(r);
                    setRejectionReason('');
                  }}
                  className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  უარყოფა
                </button>
              </>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div
      className="bg-surface-bg text-text-primary antialiased min-h-screen flex flex-col font-body-md text-body-md"
      suppressHydrationWarning
    >
      {/* HEADER */}
      <header className="bg-surface-card sticky top-0 z-40 border-b border-border-subtle shadow-xs">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/accountant" className="flex items-center gap-2 group">
              <div className="w-9 h-9 rounded-lg bg-amber-600 flex items-center justify-center text-white shadow-xs">
                <span className="material-symbols-outlined text-[20px]">account_balance_wallet</span>
              </div>
              <div className="flex items-baseline">
                <span className="font-headline-sm font-bold text-text-primary">Debitinfo</span>
                <span className="font-headline-sm font-bold text-amber-600">.Finance</span>
              </div>
            </Link>
            <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold">
              ბუღალტერიის პორტალი
            </span>
            <nav className="hidden md:flex items-center gap-1 ml-2 bg-slate-100/80 p-1 rounded-lg border border-border-subtle">
              <Link
                href="/accountant"
                className="px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition bg-white text-text-primary shadow-sm"
              >
                <span>გადახდის დოკუმენტები</span>
                <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
              </Link>
              <Link
                href="/accountant/bonuses"
                className="px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition text-text-secondary hover:text-text-primary"
              >
                <span className="material-symbols-outlined text-[15px]">workspace_premium</span>
                <span>ბონუსები &amp; სტატისტიკა</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                  {myBonusPercent}%
                </span>
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <StaffNotificationBell />
            <div className="hidden md:flex flex-col text-right">
              <span className="text-body-sm font-semibold text-text-primary">{staffName}</span>
              <span className="text-[11px] text-text-muted">{staffDept}</span>
            </div>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-lg border border-border-subtle hover:bg-slate-100 text-text-muted hover:text-text-primary text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
              type="button"
            >
              <span className="material-symbols-outlined text-sm">logout</span>
              <span className="hidden sm:inline">გასვლა</span>
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-7xl mx-auto px-4 lg:px-8 py-8 space-y-6 flex-1 w-full">
        <MonitoringReadOnlyAlert />
        {/* HERO TITLE (clean, no repeated bonus button or extra subtitle per requirements) */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-card p-6 rounded-2xl border border-border-subtle shadow-xs">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
              ფინანსური აღრიცხვა &amp; გადახდის დასტურის მართვა
            </span>
            <h1 className="text-2xl font-bold text-text-primary mt-1">
              ბუღალტრული საგადახდო რეესტრი &amp; ბრძანებები
            </h1>
          </div>
          <div className="flex items-center gap-2 self-start md:self-center">
            <button
              type="button"
              onClick={() => {
                resetFilters();
                document.getElementById('accountant-documents-registry')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">receipt_long</span>
              <span>გადახდის დოკუმენტები ({metrics.totalCount})</span>
            </button>
          </div>
        </div>

        {toastMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-emerald-600 text-[18px]">check_circle</span>
              <span>{toastMessage}</span>
            </div>
            <button type="button" onClick={() => setToastMessage(null)} className="cursor-pointer">
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          </div>
        )}

        {/* METRICS CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-surface-card p-5 rounded-xl border border-border-subtle shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-text-muted uppercase">ჯამური დადასტურებული</span>
              <span className="material-symbols-outlined text-emerald-600">payments</span>
            </div>
            <div className="text-2xl font-bold font-data-mono-md text-text-primary mt-2">
              {metrics.totalConfirmedGEL.toLocaleString('ka-GE')} ₾
            </div>
            <span className="text-xs text-text-muted mt-1 block">სისტემაში ასახული თანხა</span>
          </div>

          <div className="bg-surface-card p-5 rounded-xl border border-amber-300 bg-amber-50/30 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-amber-900 uppercase">დასადასტურებელი</span>
              <span className="material-symbols-outlined text-amber-700">pending_actions</span>
            </div>
            <div className="text-2xl font-bold font-data-mono-md text-amber-900 mt-2">
              {metrics.pendingCount} დოკუმენტი
            </div>
            <span className="text-xs text-amber-800 mt-1 block">
              შემოწმებას ელის ({companyGroups.filter((c) => c.pendingDocs > 0).length} კომპანია)
            </span>
          </div>

          <div className="bg-surface-card p-5 rounded-xl border border-border-subtle shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-text-muted uppercase">დადასტურებული</span>
              <span className="material-symbols-outlined text-blue-600">verified</span>
            </div>
            <div className="text-2xl font-bold font-data-mono-md text-blue-700 mt-2">
              {metrics.confirmedByAccountantCount + metrics.confirmedByCreditorCount}
            </div>
            <span className="text-xs text-text-muted mt-1 block">
              ბუღალტრით: {metrics.confirmedByAccountantCount} • კრედიტორით: {metrics.confirmedByCreditorCount}
            </span>
          </div>

          <div className="bg-surface-card p-5 rounded-xl border border-rose-200 bg-rose-50/20 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-rose-900 uppercase">უარყოფილი / დაბრუნებული</span>
              <span className="material-symbols-outlined text-rose-600">assignment_return</span>
            </div>
            <div className="text-2xl font-bold font-data-mono-md text-rose-700 mt-2">
              {metrics.rejectedCount}
            </div>
            <span className="text-xs text-rose-700 mt-1 block">გამომგზავნთან დაბრუნებული</span>
          </div>
        </div>

        {/* COMPREHENSIVE PAYMENT DOCUMENTS REGISTRY (CRM-STYLE FILTER WORKSPACE) */}
        <section
          id="accountant-documents-registry"
          className="bg-surface-card rounded-2xl border border-border-subtle p-6 shadow-xs space-y-4"
        >
          {/* Top Bar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border-subtle pb-4">
            <div>
              <h2 className="font-bold text-body-lg text-text-primary flex items-center gap-2">
                <span>გადახდის დოკუმენტების სამუშაო რეესტრი</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-mono">
                  {filteredReceipts.length}
                </span>
              </h2>
              <p className="text-xs text-text-muted">
                ანალიტიკოსების, კრედიტ მენეჯერების, იურისტების, ვიზიტორებისა და დებიტორების გამოგზავნილი დოკუმენტები კომპანიების მიხედვით
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial sm:w-64">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-text-muted text-[17px]">
                  search
                </span>
                <input
                  type="text"
                  value={filters.search}
                  onChange={(e) => updateFilter('search', e.target.value)}
                  placeholder="ძიება (დოკუმენტი #, კომპანია, დებიტორი)..."
                  className="w-full h-9 pl-9 pr-3 bg-white border border-border-subtle rounded-xl text-xs focus:ring-2 focus:ring-primary/20 focus:border-primary outline-none transition placeholder:text-text-muted"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowFilterDrawer((prev) => !prev)}
                className={`h-9 px-3.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  showFilterDrawer || activeFiltersCount > 0
                    ? 'bg-blue-50 text-primary border-blue-200 shadow-2xs'
                    : 'bg-white text-text-secondary border-border-subtle hover:bg-slate-50'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">tune</span>
                <span>ფილტრები</span>
                {activeFiltersCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-primary text-white text-[10px] font-mono">
                    {activeFiltersCount}
                  </span>
                )}
              </button>

              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="h-9 px-3 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                  <span>გასუფთავება</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setGroupByCompany((p) => !p)}
                className={`h-9 px-3.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  groupByCompany
                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                    : 'bg-white text-text-secondary border-border-subtle hover:bg-slate-50'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">domain</span>
                <span>კომპანიებით დაჯგუფება</span>
              </button>

              <button
                type="button"
                onClick={() => loadAccountantData(true)}
                disabled={refreshing}
                className="h-9 px-3.5 rounded-xl bg-white border border-border-subtle text-text-secondary hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <span className={`material-symbols-outlined text-[17px] ${refreshing ? 'animate-spin' : ''}`}>
                  refresh
                </span>
                <span>განახლება</span>
              </button>
            </div>
          </div>

          {/* Quick Status Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL', label: `ყველა (${receipts.length})`, cls: 'bg-primary text-white border-primary' },
              {
                id: 'PENDING_CONFIRMATION',
                label: `დასადასტურებელი (${metrics.pendingCount})`,
                cls: 'bg-amber-600 text-white border-amber-600',
              },
              {
                id: 'CONFIRMED_BY_ACCOUNTANT',
                label: `ბუღალტერიით (${metrics.confirmedByAccountantCount})`,
                cls: 'bg-blue-600 text-white border-blue-600',
              },
              {
                id: 'CONFIRMED_BY_CREDITOR',
                label: `კრედიტორით (${metrics.confirmedByCreditorCount})`,
                cls: 'bg-emerald-600 text-white border-emerald-600',
              },
              {
                id: 'REJECTED',
                label: `უარყოფილი / დაბრუნებული (${metrics.rejectedCount})`,
                cls: 'bg-rose-600 text-white border-rose-600',
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => updateFilter('status', pill.id)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                  filters.status === pill.id
                    ? `${pill.cls} shadow-2xs`
                    : 'bg-slate-50 border-border-subtle text-text-secondary hover:bg-slate-100'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Expandable Multi-Parameter Accounting Filter Panel (CRM format, Accounting-only fields) */}
          {showFilterDrawer && (
            <div className="p-5 rounded-2xl bg-slate-50/90 border border-slate-200 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px] text-primary">manage_search</span>
                  <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider">
                    მრავალპარამეტრიანი საბუღალტრო ფილტრაცია
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">restart_alt</span>
                  ყველას გასუფთავება
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                    კომპანია (კრედიტორი)
                  </label>
                  <select
                    value={filters.creditorName}
                    onChange={(e) => updateFilter('creditorName', e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary cursor-pointer"
                  >
                    <option value="ALL">ყველა კომპანია</option>
                    {companyOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                    დოკუმენტის / ბრძანების №
                  </label>
                  <input
                    type="text"
                    value={filters.receiptNumber}
                    onChange={(e) => updateFilter('receiptNumber', e.target.value)}
                    placeholder="REC-... ან ACC-ORD-..."
                    className="w-full h-9 px-3 rounded-lg bg-white border border-border-subtle text-xs font-mono outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                    საქმის N
                  </label>
                  <input
                    type="text"
                    value={filters.caseNumber}
                    onChange={(e) => updateFilter('caseNumber', e.target.value)}
                    placeholder="#DI-2025..."
                    className="w-full h-9 px-3 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                    დებიტორი / პ/ნ
                  </label>
                  <input
                    type="text"
                    value={filters.debtorQuery}
                    onChange={(e) => updateFilter('debtorQuery', e.target.value)}
                    placeholder="სახელი ან პირადი ნომერი..."
                    className="w-full h-9 px-3 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                    გამომგზავნი წყარო / პოზიცია
                  </label>
                  <select
                    value={filters.senderRole}
                    onChange={(e) => updateFilter('senderRole', e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary cursor-pointer"
                  >
                    <option value="ALL">ყველა გამომგზავნი</option>
                    <option value="ANALYST">ანალიტიკოსი</option>
                    <option value="OPERATOR">კრედიტ მენეჯერი</option>
                    <option value="LEGAL">იურისტი</option>
                    <option value="FIELD_OFFICER">ვიზიტორი</option>
                    <option value="DEBTOR">დებიტორი</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                    გადახდის თანხა (₾ -დან / -მდე)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      value={filters.minAmount}
                      onChange={(e) => updateFilter('minAmount', e.target.value)}
                      placeholder="მინ"
                      className="w-full h-9 px-2 rounded-lg bg-white border border-border-subtle text-xs font-mono outline-none focus:border-primary"
                    />
                    <input
                      type="number"
                      value={filters.maxAmount}
                      onChange={(e) => updateFilter('maxAmount', e.target.value)}
                      placeholder="მაქს"
                      className="w-full h-9 px-2 rounded-lg bg-white border border-border-subtle text-xs font-mono outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                    თარიღი (-დან)
                  </label>
                  <input
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => updateFilter('dateFrom', e.target.value)}
                    className="w-full h-9 px-2 rounded-lg bg-white border border-border-subtle text-[11px] outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                    თარიღი (-მდე)
                  </label>
                  <input
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => updateFilter('dateTo', e.target.value)}
                    className="w-full h-9 px-2 rounded-lg bg-white border border-border-subtle text-[11px] outline-none focus:border-primary"
                  />
                </div>
              </div>
            </div>
          )}

          {/* DOCUMENTS TABLE — COMPANY-GROUPED OR FLAT COMPANY-SORTED */}
          {filteredReceipts.length === 0 ? (
            <div className="py-10 text-center text-text-muted border border-dashed border-border-subtle rounded-xl">
              მითითებული ფილტრებით გადახდის დოკუმენტები ვერ მოიძებნა
            </div>
          ) : groupByCompany ? (
            <div className="space-y-5">
              {groupedFilteredByCompany.map((group) => (
                <div
                  key={group.creditorName}
                  className="rounded-xl border border-border-subtle overflow-hidden bg-white shadow-2xs"
                >
                  <div className="px-4 py-3 bg-slate-50 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
                        <span className="material-symbols-outlined text-[18px]">domain</span>
                      </div>
                      <div>
                        <div className="font-bold text-sm text-text-primary">{group.creditorName}</div>
                        <div className="text-[11px] text-text-muted font-mono">
                          {group.creditorTaxId ? `ს/კ: ${group.creditorTaxId} • ` : ''}
                          {group.items.length} დოკუმენტი
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs">
                      {group.pendingCount > 0 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 font-bold">
                          {group.pendingCount} დასადასტურებელი
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono font-bold">
                        დადასტურებული: {group.confirmedGEL.toLocaleString('ka-GE')} ₾
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50/60 border-b border-border-subtle text-text-muted text-[11px] uppercase tracking-wider font-semibold">
                          <th className="py-2.5 px-3.5">დოკუმენტის # / თარიღი</th>
                          <th className="py-2.5 px-3.5">კომპანია</th>
                          <th className="py-2.5 px-3.5">დებიტორი</th>
                          <th className="py-2.5 px-3.5">გამომგზავნი</th>
                          <th className="py-2.5 px-3.5 text-right">თანხა</th>
                          <th className="py-2.5 px-3.5 text-center">ვერიფიკაციის სტატუსი</th>
                          <th className="py-2.5 px-3.5 text-right">ბუღალტრის მოქმედება</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle text-body-sm text-text-primary">
                        {group.items.map(renderDocumentRow)}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-border-subtle">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-border-subtle text-text-muted text-[11px] uppercase tracking-wider font-semibold">
                      <th className="py-3 px-3.5">დოკუმენტის # / თარიღი</th>
                      <th className="py-3 px-3.5">კომპანია</th>
                      <th className="py-3 px-3.5">დებიტორი</th>
                      <th className="py-3 px-3.5">გამომგზავნი</th>
                      <th className="py-3 px-3.5 text-right">თანხა</th>
                      <th className="py-3 px-3.5 text-center">ვერიფიკაციის სტატუსი</th>
                      <th className="py-3 px-3.5 text-right">ბუღალტრის მოქმედება</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-body-sm text-text-primary bg-white">
                    {paginatedFlatReceipts.map(renderDocumentRow)}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              <div className="pt-2 flex items-center justify-between text-xs text-text-muted">
                <span>
                  გვერდი <strong className="font-mono text-text-primary">{currentPage}</strong> / {totalPages} ({filteredReceipts.length} ჩანაწერი)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    წინა
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    შემდეგი
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>

      {/* ACCOUNTANT CONFIRMATION & ORDER GENERATION MODAL */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-card rounded-2xl max-w-lg w-full p-6 border border-border-subtle shadow-2xl space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div className="flex items-center gap-2 text-emerald-700">
                <span className="material-symbols-outlined text-2xl">verified</span>
                <h3 className="font-bold text-headline-sm text-text-primary">
                  გადახდის დოკუმენტის დადასტურება
                </h3>
              </div>
              <button
                onClick={() => setSelectedReceipt(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-text-muted cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {confirmSuccess ? (
              <div className="p-6 text-center space-y-2">
                <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                  <span className="material-symbols-outlined text-2xl">check</span>
                </div>
                <h4 className="font-bold text-text-primary">დოკუმენტი დადასტურდა!</h4>
                <p className="text-body-sm text-text-muted">
                  ჩარიცხვა ასახულია სისტემაში და გაიცა ბუღალტრული ბრძანება.
                </p>
              </div>
            ) : (
              <form onSubmit={handleConfirmByAccountant} className="space-y-4">
                <MonitoringReadOnlyAlert compact />
                <div className="p-4 rounded-xl bg-slate-50 border border-border-subtle space-y-2 text-body-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-text-muted">კომპანია:</span>
                    <span className="font-semibold text-text-primary">{selectedReceipt.creditorName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-text-muted">დებიტორი:</span>
                    <span className="font-semibold text-text-primary">{selectedReceipt.debtorName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-text-muted">გამომგზავნი:</span>
                    <span className="font-medium text-text-primary">
                      {selectedReceipt.submittedByName || selectedReceipt.debtorName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-text-muted">თანხა:</span>
                    <span className="font-bold font-data-mono-md text-emerald-700">
                      +{Number(selectedReceipt.amount).toLocaleString('ka-GE')} ₾
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-body-sm font-semibold text-text-primary">
                    დადასტურების საფუძველი *
                  </label>
                  <select
                    value={orderRationale}
                    onChange={(e) => setOrderRationale(e.target.value)}
                    className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-body-sm text-text-primary"
                  >
                    <option value="საბანკო ამონაწერის პირდაპირი შემოწმებით">
                      საბანკო ამონაწერის პირდაპირი შემოწმებით
                    </option>
                    <option value="კრედიტორის სატელეფონო დასტურის საფუძველზე">
                      კრედიტორის სატელეფონო დასტურის საფუძველზე
                    </option>
                    <option value="კრედიტორის წერილობითი მომართვის საფუძველზე">
                      კრედიტორის წერილობითი მომართვის საფუძველზე
                    </option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-body-sm font-semibold text-text-primary">
                    დამატებითი შენიშვნა
                  </label>
                  <input
                    type="text"
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    placeholder="ბუღალტრული ოქმის დეტალი..."
                    className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-body-sm"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border-subtle">
                  <button
                    onClick={() => setSelectedReceipt(null)}
                    className="px-4 py-2 rounded-lg border border-border-subtle text-text-primary hover:bg-slate-50 text-body-sm font-medium cursor-pointer"
                    type="button"
                  >
                    გაუქმება
                  </button>
                  <button
                    disabled={confirming || isMonitoringMode}
                    title={disabledTitle}
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-body-sm font-semibold shadow-md cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    type="submit"
                  >
                    {confirming ? 'ფორმდება...' : 'დადასტურება & ბრძანების გაცემა'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ACCOUNTANT REJECTION / RETURN-TO-SENDER MODAL */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-card rounded-2xl max-w-lg w-full p-6 border border-rose-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div className="flex items-center gap-2 text-rose-700">
                <span className="material-symbols-outlined text-2xl">gpp_bad</span>
                <h3 className="font-bold text-base text-text-primary">
                  დოკუმენტის უარყოფა &amp; უკან დაბრუნება
                </h3>
              </div>
              <button
                onClick={() => setRejectTarget(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-text-muted cursor-pointer"
                type="button"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
              <div>
                <strong>დოკუმენტი #{rejectTarget.receiptNumber}</strong> • {rejectTarget.creditorName} •{' '}
                <strong>{Number(rejectTarget.amount).toLocaleString('ka-GE')} ₾</strong>
              </div>
              <div>
                უარყოფის შემდეგ თანხა <strong>არ აისახება</strong> სისტემაში და დოკუმენტი უკან დაუბრუნდება გამომგზავნს (
                {rejectTarget.submittedByName || rejectTarget.debtorName}).
              </div>
            </div>

            <form onSubmit={handleRejectByAccountant} className="space-y-3">
              <MonitoringReadOnlyAlert compact />
              <div className="flex flex-wrap gap-1.5">
                {REJECTION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRejectionReason(preset)}
                    className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-rose-50 border border-border-subtle hover:border-rose-200 text-[11px] text-left cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-primary mb-1">
                  უარყოფისა და დაბრუნების მიზეზი *
                </label>
                <textarea
                  rows={3}
                  required
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="მიუთითეთ კონკრეტული ხარვეზი ან გადაუმოწმებლობის მიზეზი..."
                  className="w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-xs focus:border-rose-500 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 rounded-lg border border-border-subtle text-text-muted hover:bg-slate-50 text-xs font-medium cursor-pointer"
                >
                  გაუქმება
                </button>
                <button
                  type="submit"
                  disabled={rejecting || isMonitoringMode}
                  title={disabledTitle}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {rejecting ? 'ბრუნდება...' : 'უარყოფა & გამომგზავნთან დაბრუნება'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FOOTER */}
      <footer className="bg-surface-card border-t border-border-subtle py-6 mt-auto">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-text-muted">
          <p>© 2026 Debitinfo.GE. ფინანსური მართვისა და აღრიცხვის ქვესისტემა.</p>
        </div>
      </footer>
    </div>
  );
}
