'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { blogService, authService, crmBackendService, bonusesService } from '@/services';
import { BlogPost } from '@/types';
import CrmCaseModal, { CrmModalTab } from '@/components/crm/CrmCaseModal';
import CrmDisputesView from '@/components/crm/CrmDisputesView';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';
import MonitoringReadOnlyAlert from '@/components/MonitoringReadOnlyAlert';
import StaffNotificationBell from '@/components/chat/StaffNotificationBell';
import DebitinfoLogo from '@/components/DebitinfoLogo';
import {
  StatuteFilterOption,
  countStatuteTones,
  formatDateDdMmYyyy,
  getStatuteHighlightState,
  getTodayUtcMidnight,
  matchesStatuteFilter,
} from '@/utils/statute';
import { StatuteFilterSelect } from '@/components/StatuteFilterControls';

type CrmTab = 'calls' | 'disputes' | 'blog';
type EntityTab = 'ALL' | 'PHYSICAL' | 'LEGAL';

interface CrmFiltersState {
  search: string;
  caseNumber: string;
  personalId: string;
  debtorName: string;
  creditorName: string;
  phone: string;
  directorName: string;
  address: string;
  disposition: string;
  priority: 'ALL' | 'HIGH' | 'CALLBACK';
  statuteStatus: StatuteFilterOption;
  rating: string;
  scheduleFilter: 'ALL' | 'HAS_SCHEDULE' | 'NO_SCHEDULE';
  minAmount: string;
  maxAmount: string;
  dateFrom: string;
  dateTo: string;
}

const INITIAL_CRM_FILTERS: CrmFiltersState = {
  search: '',
  caseNumber: '',
  personalId: '',
  debtorName: '',
  creditorName: '',
  phone: '',
  directorName: '',
  address: '',
  disposition: 'ALL',
  priority: 'ALL',
  statuteStatus: 'ALL',
  rating: 'ALL',
  scheduleFilter: 'ALL',
  minAmount: '',
  maxAmount: '',
  dateFrom: '',
  dateTo: '',
};

const DISPOSITION_LABELS: Record<string, { label: string; cls: string }> = {
  PROMISE_TO_PAY: {
    label: 'დათანხმდა',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CALLBACK: {
    label: 'გადარეკვა',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  VOICEMAIL: {
    label: 'მიუწვდომელი',
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  REFUSED: {
    label: 'უარი გადახდაზე',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  DISPUTE_RAISED: {
    label: 'დავის გახსნა',
    cls: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  WRONG_NUMBER: {
    label: 'შეცვლილია',
    cls: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

function getRatingBadgeClass(rating?: string): string {
  const grade = (rating || 'E').toUpperCase();
  if (grade === 'A') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (grade === 'B') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (grade === 'C') return 'bg-orange-50 text-orange-700 border-orange-200';
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

function splitPersonName(item: any): { firstName: string; lastName: string } {
  if (item.firstName || item.lastName) {
    return { firstName: item.firstName || '—', lastName: item.lastName || '—' };
  }
  const parts = String(item.debtorName || '').trim().split(/\s+/);
  return {
    firstName: parts[0] || '—',
    lastName: parts.slice(1).join(' ') || '—',
  };
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().split('T')[0];
}

function matchesCrmFilters(
  item: any,
  f: CrmFiltersState,
  todayUtcMs: number | null,
): boolean {
  const q = f.search.trim().toLowerCase();
  if (q) {
    const haystack = [
      item.caseNumber,
      item.agreementNumber,
      item.debtorName,
      item.debtorPersonalId,
      item.debtorPhone,
      item.debtorEmail,
      item.creditorName,
      item.directorName,
      item.legalAddress,
      item.actualAddress,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }

  if (f.caseNumber.trim()) {
    const cStr = `${item.caseNumber || ''} ${item.agreementNumber || ''}`.toLowerCase();
    if (!cStr.includes(f.caseNumber.trim().toLowerCase())) return false;
  }
  if (
    f.personalId.trim() &&
    !String(item.debtorPersonalId || '').toLowerCase().includes(f.personalId.trim().toLowerCase())
  ) {
    return false;
  }
  if (
    f.debtorName.trim() &&
    !String(item.debtorName || '').toLowerCase().includes(f.debtorName.trim().toLowerCase())
  ) {
    return false;
  }
  if (
    f.creditorName.trim() &&
    !String(item.creditorName || '').toLowerCase().includes(f.creditorName.trim().toLowerCase())
  ) {
    return false;
  }
  if (
    f.phone.trim() &&
    !String(item.debtorPhone || '').toLowerCase().includes(f.phone.trim().toLowerCase())
  ) {
    return false;
  }
  if (
    f.directorName.trim() &&
    !String(item.directorName || '').toLowerCase().includes(f.directorName.trim().toLowerCase())
  ) {
    return false;
  }
  if (f.address.trim()) {
    const addr = `${item.legalAddress || ''} ${item.actualAddress || ''}`.toLowerCase();
    if (!addr.includes(f.address.trim().toLowerCase())) return false;
  }

  if (f.disposition === 'NEW' && item.lastDisposition) return false;
  if (f.disposition !== 'ALL' && f.disposition !== 'NEW' && item.lastDisposition !== f.disposition) {
    return false;
  }

  if (f.priority === 'HIGH' && Number(item.daysOverdue || 0) < 60 && Number(item.remainingAmount || 0) < 10000) {
    return false;
  }
  if (f.priority === 'CALLBACK' && item.lastDisposition !== 'CALLBACK') {
    return false;
  }

  if (
    !matchesStatuteFilter(
      f.statuteStatus,
      item.debtOriginationDate || item.createdAt,
      item.daysOverdue,
      todayUtcMs,
    )
  ) {
    return false;
  }

  if (f.rating !== 'ALL' && String(item.rating || '').toUpperCase() !== f.rating) {
    return false;
  }

  if (f.scheduleFilter === 'HAS_SCHEDULE' && !item.hasActiveSchedule) return false;
  if (f.scheduleFilter === 'NO_SCHEDULE' && item.hasActiveSchedule) return false;

  const amount = Number(item.remainingAmount || 0);
  if (f.minAmount.trim() !== '' && !Number.isNaN(Number(f.minAmount)) && amount < Number(f.minAmount)) {
    return false;
  }
  if (f.maxAmount.trim() !== '' && !Number.isNaN(Number(f.maxAmount)) && amount > Number(f.maxAmount)) {
    return false;
  }

  const dateStr = formatShortDate(item.debtOriginationDate || item.createdAt);
  if (f.dateFrom && dateStr !== '—' && dateStr < f.dateFrom) {
    return false;
  }
  if (f.dateTo && dateStr !== '—' && dateStr > f.dateTo) {
    return false;
  }

  return true;
}

function buildCrmExcelRows(list: any[]) {
  return list.map((item, idx) => {
    const disp = item.lastDisposition
      ? DISPOSITION_LABELS[item.lastDisposition]?.label || item.lastDisposition
      : 'ახალი კონტაქტი';
    const { firstName, lastName } = splitPersonName(item);
    return {
      '#': idx + 1,
      'საქმის N': item.caseNumber,
      'ხელშეკრულება': item.agreementNumber || '—',
      'ტიპი': item.isCompany ? 'იურიდიული პირი' : 'ფიზიკური პირი',
      'პ/ნ ან ს/კ': item.debtorPersonalId,
      'მოვალე / კომპანია': item.debtorName,
      'სახელი': item.isCompany ? '—' : firstName,
      'გვარი': item.isCompany ? '—' : lastName,
      'დირექტორი': item.directorName || '—',
      'ტელეფონი': item.debtorPhone || '—',
      'ელ-ფოსტა': item.debtorEmail || '—',
      'იურიდიული მისამართი': item.legalAddress || '—',
      'ფაქტობრივი მისამართი': item.actualAddress || '—',
      'კრედიტორი': item.creditorName || '—',
      'თანხა (₾)': Number(item.remainingAmount || 0),
      'ძირი თანხა (₾)': Number(item.initialAmount || 0),
      'ჯარიმა (₾)': Number(item.penaltyAmount || 0),
      'ვადაგადაცილება (დღე)': Number(item.daysOverdue || 0),
      'ვალის წარმოქმნის თარიღი': formatDateDdMmYyyy(item.debtOriginationDate || item.createdAt),
      'ბოლო სტატუსი': disp,
      'გრაფიკი': item.hasActiveSchedule ? 'აქტიური გრაფიკი' : 'გრაფიკის გარეშე',
      'რეიტინგი': `Grade ${item.rating || 'E'}`,
      'ბოლო კომენტარი': item.lastCallNotes || '—',
    };
  });
}

export default function CrmPage() {
  const router = useRouter();
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authorized, setAuthorized] = useState(false);
  const [currentTab, setCurrentTab] = useState<CrmTab>('calls');
  const [entityTab, setEntityTab] = useState<EntityTab>('ALL');
  const [crmBonusPercent, setCrmBonusPercent] = useState<number>(2);

  const [queue, setQueue] = useState<any[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [crmStats, setCrmStats] = useState<any>({
    callsToday: 0,
    dailyTarget: 60,
    promisesCount: 0,
    unreachableCount: 0,
    promisedAmountTotal: 0,
    activeQueueCount: 0,
  });

  const [filters, setFilters] = useState<CrmFiltersState>(INITIAL_CRM_FILTERS);
  const [showFilterDrawer, setShowFilterDrawer] = useState(false);
  const [isStatusMenuOpen, setIsStatusMenuOpen] = useState(false);
  const statusMenuRef = useRef<HTMLDivElement>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [todayUtcMs, setTodayUtcMs] = useState<number | null>(null);

  useEffect(() => {
    setTodayUtcMs(getTodayUtcMidnight());
  }, []);

  useEffect(() => {
    if (!isStatusMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (statusMenuRef.current && !statusMenuRef.current.contains(e.target as Node)) {
        setIsStatusMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsStatusMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isStatusMenuOpen]);

  // Modal State
  const [modalClaim, setModalClaim] = useState<any | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<CrmModalTab>('call');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Blog CMS State (Admin only)
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [postTitle, setPostTitle] = useState('');
  const [postCategory, setPostCategory] = useState<
    'financial_literacy' | 'credit_risks' | 'tax_updates' | 'legal_mediation' | 'news'
  >('tax_updates');
  const [postExcerpt, setPostExcerpt] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postCoverImage, setPostCoverImage] = useState('');
  const [postTags, setPostTags] = useState('RS.GE, დებიტორები, რისკები');
  const [publishSuccess, setPublishSuccess] = useState(false);

  const loadQueueAndStats = useCallback(async () => {
    setLoadingQueue(true);
    try {
      const [q, stats, dispList, bonusInfo] = await Promise.all([
        crmBackendService.getQueue(),
        crmBackendService.getStats(),
        crmBackendService.getDisputes().catch(() => []),
        bonusesService.getMySummary('OPERATOR').catch(() => null),
      ]);
      setQueue(q || []);
      setCrmStats(stats || {});
      setDisputes(dispList || []);
      if (bonusInfo && typeof bonusInfo.bonusPercent === 'number') {
        setCrmBonusPercent(bonusInfo.bonusPercent);
      }
    } catch (err) {
      console.warn('Could not load CRM queue/stats:', err);
    } finally {
      setLoadingQueue(false);
    }
  }, []);

  useEffect(() => {
    const u = authService.getCurrentUser();
    if (!u) {
      router.replace('/ops?redirect=/crm');
      return;
    }
    if (!authService.canAccessPage(u, '/crm')) {
      return;
    }
    setCurrentUser(u);
    setAuthorized(true);
    loadQueueAndStats();
  }, [router, loadQueueAndStats]);

  useEffect(() => {
    if (currentTab === 'blog' && currentUser?.role !== 'ADMIN') {
      setCurrentTab('calls');
    }
  }, [currentTab, currentUser]);

  // Clear stale selections if queue reloads
  useEffect(() => {
    const valid = new Set(queue.map((item) => item.id));
    setSelectedIds((prev) => prev.filter((id) => valid.has(id)));
  }, [queue]);

  const isAdmin = currentUser?.role === 'ADMIN';

  const physicalCount = useMemo(() => queue.filter((i) => !i.isCompany).length, [queue]);
  const legalCount = useMemo(() => queue.filter((i) => i.isCompany).length, [queue]);
  const totalQueueDebt = useMemo(
    () => queue.reduce((sum, i) => sum + Number(i.remainingAmount || 0), 0),
    [queue],
  );

  const entityBaseList = useMemo(() => {
    if (entityTab === 'PHYSICAL') return queue.filter((i) => !i.isCompany);
    if (entityTab === 'LEGAL') return queue.filter((i) => i.isCompany);
    return queue;
  }, [queue, entityTab]);

  const statuteCounts = useMemo(
    () =>
      countStatuteTones(
        entityBaseList,
        (item) => ({
          debtOriginationDate: item.debtOriginationDate || item.createdAt,
          daysOverdue: item.daysOverdue,
        }),
        todayUtcMs,
      ),
    [entityBaseList, todayUtcMs],
  );

  const scheduleCounts = useMemo(() => {
    let withSchedule = 0;
    let withoutSchedule = 0;
    for (const item of entityBaseList) {
      if (item.hasActiveSchedule) withSchedule++;
      else withoutSchedule++;
    }
    return {
      total: entityBaseList.length,
      withSchedule,
      withoutSchedule,
    };
  }, [entityBaseList]);

  const dispositionCounts = useMemo(() => {
    const counts = {
      ALL: entityBaseList.length,
      NEW: 0,
      PROMISE_TO_PAY: 0,
      CALLBACK: 0,
      VOICEMAIL: 0,
      REFUSED: 0,
      DISPUTE_RAISED: 0,
      WRONG_NUMBER: 0,
    };
    for (const item of entityBaseList) {
      const d = item.lastDisposition;
      if (!d) {
        counts.NEW++;
      } else if (d in counts) {
        (counts as any)[d]++;
      }
    }
    return counts;
  }, [entityBaseList]);

  const highPriorityCount = useMemo(
    () =>
      entityBaseList.filter(
        (item) => Number(item.daysOverdue || 0) >= 60 || Number(item.remainingAmount || 0) >= 10000,
      ).length,
    [entityBaseList],
  );

  const statusDropdownOptions = useMemo(
    () => [
      { id: 'ALL', label: 'ყველა', count: dispositionCounts.ALL, dotCls: 'bg-primary' },
      { id: 'NEW', label: 'ახალი / დაურეკავი', count: dispositionCounts.NEW, dotCls: 'bg-slate-800' },
      { id: 'PROMISE_TO_PAY', label: 'დათანხმდა გადახდას', count: dispositionCounts.PROMISE_TO_PAY, dotCls: 'bg-emerald-600' },
      { id: 'CALLBACK', label: 'დაინიშნა გადარეკვა', count: dispositionCounts.CALLBACK, dotCls: 'bg-amber-600' },
      { id: 'VOICEMAIL', label: 'არ იღებს ყურმილს', count: dispositionCounts.VOICEMAIL, dotCls: 'bg-slate-600' },
      { id: 'REFUSED', label: 'უარი გადახდაზე', count: dispositionCounts.REFUSED, dotCls: 'bg-rose-600' },
      { id: 'DISPUTE_RAISED', label: 'დავის გახსნა', count: dispositionCounts.DISPUTE_RAISED, dotCls: 'bg-purple-700' },
      { id: 'WRONG_NUMBER', label: 'არასწორი ნომერი', count: dispositionCounts.WRONG_NUMBER, dotCls: 'bg-slate-400' },
    ],
    [dispositionCounts],
  );

  const openDisputesCount = useMemo(
    () => disputes.filter((d) => d.status === 'OPEN' || d.status === 'UNDER_REVIEW').length,
    [disputes],
  );

  const filteredQueue = useMemo(
    () => entityBaseList.filter((item) => matchesCrmFilters(item, filters, todayUtcMs)),
    [entityBaseList, filters, todayUtcMs],
  );

  const filteredTotalDebt = useMemo(
    () => filteredQueue.reduce((sum, i) => sum + Number(i.remainingAmount || 0), 0),
    [filteredQueue],
  );

  const totalPages = Math.max(1, Math.ceil(filteredQueue.length / pageSize));
  const paginatedQueue = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredQueue.slice(start, start + pageSize);
  }, [filteredQueue, currentPage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [entityTab, filters]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [totalPages, currentPage]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filters.search.trim()) count++;
    if (filters.caseNumber.trim()) count++;
    if (filters.personalId.trim()) count++;
    if (filters.debtorName.trim()) count++;
    if (filters.creditorName.trim()) count++;
    if (filters.phone.trim()) count++;
    if (filters.directorName.trim()) count++;
    if (filters.address.trim()) count++;
    if (filters.disposition !== 'ALL') count++;
    if (filters.priority !== 'ALL') count++;
    if (filters.statuteStatus !== 'ALL') count++;
    if (filters.rating !== 'ALL') count++;
    if (filters.scheduleFilter !== 'ALL') count++;
    if (filters.minAmount.trim()) count++;
    if (filters.maxAmount.trim()) count++;
    if (filters.dateFrom) count++;
    if (filters.dateTo) count++;
    return count;
  }, [filters]);

  const selectedList = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const set = new Set(selectedIds);
    return filteredQueue.filter((item) => set.has(item.id));
  }, [filteredQueue, selectedIds]);

  const allFilteredSelected =
    filteredQueue.length > 0 && filteredQueue.every((item) => selectedIds.includes(item.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectAllFiltered = () => {
    const ids = filteredQueue.map((i) => i.id);
    if (allFilteredSelected) {
      const drop = new Set(ids);
      setSelectedIds((prev) => prev.filter((id) => !drop.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const clearSelection = () => setSelectedIds([]);
  const resetFilters = () => setFilters(INITIAL_CRM_FILTERS);

  const updateFilter = <K extends keyof CrmFiltersState>(key: K, value: CrmFiltersState[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleCopyId = (e: React.MouseEvent, value: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(value);
    setCopiedId(value);
    setTimeout(() => setCopiedId((prev) => (prev === value ? null : prev)), 1500);
  };

  const openModalWithTab = (item: any, tab: CrmModalTab) => {
    setModalInitialTab(tab);
    setModalClaim(item);
  };

  const exportToExcel = (targetList: any[], customName?: string) => {
    if (targetList.length === 0) {
      alert('ექსპორტისთვის ჩანაწერები არ მოიძებნა.');
      return;
    }
    const rows = buildCrmExcelRows(targetList);
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'CRM სამუშაო რეესტრი');
    const dateStamp = new Date().toISOString().split('T')[0];
    XLSX.writeFile(workbook, customName || `debitinfo_crm_queue_${dateStamp}.xlsx`);
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTitle.trim() || !postContent.trim()) return;

    const categoryNamesKa: Record<string, string> = {
      financial_literacy: 'ფინანსური განათლება',
      credit_risks: 'საკრედიტო რისკები',
      tax_updates: 'საგადასახადო სიახლეები',
      legal_mediation: 'მედიაცია & კანონმდებლობა',
      news: 'პლატფორმის სიახლეები',
    };

    const newPost = await blogService.createPost({
      title: postTitle,
      slug: postTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || `post-${Date.now()}`,
      category: postCategory,
      categoryKa: categoryNamesKa[postCategory] || 'სიახლეები',
      excerpt: postExcerpt || postContent.slice(0, 150) + '...',
      content: postContent,
      coverImage:
        postCoverImage ||
        'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&q=80&w=1000',
      authorName: currentUser?.name || 'თამარ გიორგობიანი',
      authorRole: 'კრედიტ მენეჯერი / კონტენტ მენეჯერი',
      published: true,
      tags: postTags.split(',').map((t) => t.trim()).filter(Boolean),
    });

    setPosts([newPost, ...posts]);
    setPublishSuccess(true);
    setPostTitle('');
    setPostExcerpt('');
    setPostContent('');
    setPostCoverImage('');
    setTimeout(() => setPublishSuccess(false), 3500);
  };

  const handleDeletePost = async (id: string) => {
    await blogService.deletePost(id);
    setPosts(posts.filter((p) => p.id !== id));
  };

  const entityLabel =
    entityTab === 'PHYSICAL'
      ? 'ფიზიკური პირები'
      : entityTab === 'LEGAL'
        ? 'იურიდიული პირები'
        : 'ყველა ჩანაწერი';

  if (!authorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-main" suppressHydrationWarning>
        <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="bg-bg-main text-text-primary min-h-screen flex flex-col" suppressHydrationWarning>
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 w-full px-6 py-3 flex items-center justify-between gap-4 border-b border-border-subtle bg-surface-card shadow-sm">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center group">
            <DebitinfoLogo size="md" subtitle="კრედიტ მენეჯერის კონსოლი" />
          </Link>

          <nav className="hidden md:flex items-center gap-1 ml-2 bg-slate-100/80 p-1 rounded-lg border border-border-subtle">
            <button
              type="button"
              onClick={() => setCurrentTab('calls')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                currentTab === 'calls'
                  ? 'bg-white text-text-primary shadow-sm'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span>სამუშაო რეესტრი ({queue.length})</span>
              <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('disputes')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                currentTab === 'disputes'
                  ? 'bg-white text-purple-900 shadow-sm'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[15px] text-purple-700">gavel</span>
              <span>დავები ({disputes.length})</span>
              {openDisputesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold font-mono">
                  {openDisputesCount} ღია
                </span>
              )}
            </button>

            <Link
              href="/crm/bonuses"
              className="px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition text-text-secondary hover:text-text-primary"
            >
              <span className="material-symbols-outlined text-[15px]">workspace_premium</span>
              <span>ბონუსები &amp; სტატისტიკა</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                {crmBonusPercent}%
              </span>
            </Link>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setCurrentTab('blog')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  currentTab === 'blog'
                    ? 'bg-white text-text-primary shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">newspaper</span>
                <span>ბლოგი &amp; სიახლეები (CMS)</span>
              </button>
            )}
          </nav>
        </div>

        <div className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold font-mono whitespace-nowrap">
          პორტფელის ჯამი: {totalQueueDebt.toLocaleString('ka-GE')} ₾
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-border-subtle rounded-full">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-600" />
            </span>
            <span className="text-xs font-semibold text-text-primary">ონლაინ / მზადყოფნაში</span>
          </div>

          {isAdmin && (
            <Link
              href="/ops"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-primary border border-blue-200 text-xs font-semibold hover:bg-blue-100 transition"
            >
              <span className="material-symbols-outlined text-base">admin_panel_settings</span>
              <span className="hidden sm:inline">საოპერაციო ცენტრი</span>
            </Link>
          )}

          <StaffNotificationBell />

          <div className="flex items-center gap-2.5 pl-3 border-l border-border-subtle">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-bold text-text-primary">
                {currentUser?.name || currentUser?.email || 'თამარ გიორგობიანი'}
              </p>
              <p className="text-[11px] text-text-muted">
                {isAdmin ? 'HR / სისტემური ადმინისტრატორი' : 'კრედიტ მენეჯერი'}
              </p>
            </div>
            <div className="size-9 rounded-full bg-blue-50 text-primary border border-blue-200 flex items-center justify-center font-bold text-xs">
              {currentUser?.name
                ? currentUser.name.substring(0, 2).toUpperCase()
                : currentUser?.email
                  ? currentUser.email.substring(0, 2).toUpperCase()
                  : 'OP'}
            </div>
            <button
              type="button"
              onClick={() => {
                authService.logout();
                window.location.href = '/ops';
              }}
              className="p-1.5 rounded-lg text-text-muted hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
              title="სისტემიდან გამოსვლა"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      {currentTab === 'blog' ? (
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          <div className="bg-surface-card rounded-2xl p-6 border border-border-subtle shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="p-2.5 rounded-xl bg-primary/10 text-primary">
                <span className="material-symbols-outlined text-2xl">post_add</span>
              </span>
              <div>
                <h1 className="text-headline-sm font-headline-sm font-bold text-text-primary">
                  ბლოგისა &amp; სიახლეების მართვის სტუდია
                </h1>
                <p className="text-body-sm font-body-sm text-text-muted mt-0.5">
                  გამოაქვეყნეთ სტატიები და სიახლეები Debitinfo.GE-ის მთავარ პორტალზე
                </p>
              </div>
            </div>
            <Link
              href="/#blog"
              target="_blank"
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-text-primary text-xs font-semibold flex items-center gap-1.5 self-start"
            >
              <span className="material-symbols-outlined text-base">visibility</span>
              <span>საიტზე ნახვა</span>
            </Link>
          </div>

          {publishSuccess && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
              <span className="material-symbols-outlined text-emerald-600">check_circle</span>
              <span>სტატია წარმატებით გამოქვეყნდა!</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-surface-card rounded-2xl border border-border-subtle p-6 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-text-primary">ახალი სტატიის დამატება</h3>
              <MonitoringReadOnlyAlert compact />
              <form onSubmit={handlePublishPost} className="space-y-4">
                <input
                  type="text"
                  required
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder="სათაური *"
                  className="w-full px-3.5 py-2 bg-surface-bg border border-border-subtle rounded-xl text-xs focus:border-primary outline-none"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={postCategory}
                    onChange={(e: any) => setPostCategory(e.target.value)}
                    className="px-3.5 py-2 bg-surface-bg border border-border-subtle rounded-xl text-xs focus:border-primary outline-none"
                  >
                    <option value="tax_updates">საგადასახადო სიახლეები</option>
                    <option value="credit_risks">საკრედიტო რისკები</option>
                    <option value="financial_literacy">ფინანსური განათლება</option>
                    <option value="legal_mediation">მედიაცია &amp; კანონმდებლობა</option>
                    <option value="news">პლატფორმის სიახლეები</option>
                  </select>
                  <input
                    type="text"
                    value={postTags}
                    onChange={(e) => setPostTags(e.target.value)}
                    placeholder="თეგები (მძიმით)"
                    className="px-3.5 py-2 bg-surface-bg border border-border-subtle rounded-xl text-xs focus:border-primary outline-none"
                  />
                </div>
                <textarea
                  rows={2}
                  value={postExcerpt}
                  onChange={(e) => setPostExcerpt(e.target.value)}
                  placeholder="მოკლე ანოტაცია..."
                  className="w-full px-3.5 py-2 bg-surface-bg border border-border-subtle rounded-xl text-xs focus:border-primary outline-none"
                />
                <textarea
                  rows={6}
                  required
                  value={postContent}
                  onChange={(e) => setPostContent(e.target.value)}
                  placeholder="სტატიის სრული ტექსტი *"
                  className="w-full px-3.5 py-2 bg-surface-bg border border-border-subtle rounded-xl text-xs focus:border-primary outline-none"
                />
                <button
                  type="submit"
                  disabled={isMonitoringMode}
                  title={disabledTitle}
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span className="material-symbols-outlined text-base">send</span>
                  <span>გამოქვეყნება</span>
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 bg-surface-card rounded-2xl border border-border-subtle p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-text-primary">
                გამოქვეყნებული სტატიები ({posts.length})
              </h3>
              <div className="space-y-3 max-h-[600px] overflow-y-auto">
                {posts.map((post) => (
                  <div key={post.id} className="p-3.5 rounded-xl border border-border-subtle bg-surface-bg space-y-1.5">
                    <div className="flex justify-between items-center">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-primary text-[10px] font-bold">
                        {post.categoryKa}
                      </span>
                      <button
                        type="button"
                        disabled={isMonitoringMode}
                        title={disabledTitle}
                        onClick={() => handleDeletePost(post.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <span className="material-symbols-outlined text-sm">delete</span>
                      </button>
                    </div>
                    <h4 className="font-bold text-xs text-text-primary">{post.title}</h4>
                    <p className="text-[11px] text-text-muted line-clamp-2">{post.excerpt}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>
      ) : currentTab === 'disputes' ? (
        <CrmDisputesView
          disputes={disputes}
          loading={loadingQueue}
          onRefresh={loadQueueAndStats}
          onOpenCase={(d) => {
            const existing = queue.find((item) => item.id === d.claimId);
            openModalWithTab(
              existing || {
                id: d.claimId,
                caseNumber: d.caseNumber,
                agreementNumber: d.agreementNumber,
                debtorName: d.debtorName,
                debtorPersonalId: d.debtorPersonalId,
                debtorPhone: d.debtorPhone,
                debtorEmail: d.debtorEmail,
                isCompany: d.isCompany,
                creditorName: d.creditorName,
                remainingAmount: d.remainingAmount,
                initialAmount: d.initialAmount,
              },
              'documents',
            );
          }}
        />
      ) : (
        <main className="flex-1 w-full max-w-[1680px] mx-auto px-4 sm:px-6 py-6 space-y-6">
          <MonitoringReadOnlyAlert />
          {/* Compact 3-Card KPI Strip */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-surface-card rounded-xl border border-border-subtle p-4 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                  დღის ინტერაქციები / გეგმა
                </p>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-extrabold font-mono text-text-primary">
                    {crmStats.callsToday || 0}
                    <span className="text-sm font-normal text-text-muted"> / {crmStats.dailyTarget || 60}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-blue-50 text-primary text-[11px] font-bold font-mono">
                    {Math.round(((crmStats.callsToday || 0) / Math.max(1, crmStats.dailyTarget || 60)) * 100)}%
                  </span>
                </div>
              </div>
              <div className="size-10 rounded-xl bg-blue-50 border border-blue-100 text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]">support_agent</span>
              </div>
            </div>

            <div className="bg-surface-card rounded-xl border border-border-subtle p-4 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                  შეუმდგარი კავშირი
                </p>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-extrabold font-mono text-text-primary">
                    {crmStats.unreachableCount || 0}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                    მიუწვდომელი
                  </span>
                </div>
              </div>
              <div className="size-10 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]">phone_missed</span>
              </div>
            </div>

            <div className="bg-surface-card rounded-xl border border-border-subtle p-4 shadow-2xs flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">
                  შეთანხმებული თანხა დღეს
                </p>
                <p className="text-2xl font-extrabold font-mono text-primary mt-1">
                  {Number(crmStats.promisedAmountTotal || 0).toLocaleString('ka-GE')} ₾
                </p>
              </div>
              <div className="size-10 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center">
                <span className="material-symbols-outlined text-[20px]">payments</span>
              </div>
            </div>
          </section>

          {/* Standardized Full-Width CRM Queue Registry Card */}
          <section className="bg-surface-card rounded-xl border border-border-subtle p-6 shadow-sm space-y-5">
            {/* Standardized Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-1.5 bg-slate-100/80 rounded-2xl border border-slate-200">
              {/* Entity Switcher */}
              <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-border-subtle shadow-2xs">
                <button
                  type="button"
                  onClick={() => {
                    setEntityTab('ALL');
                    clearSelection();
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                    entityTab === 'ALL'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-text-secondary hover:text-text-primary hover:bg-slate-50'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">layers</span>
                  <span>ყველა</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      entityTab === 'ALL' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {queue.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEntityTab('PHYSICAL');
                    clearSelection();
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                    entityTab === 'PHYSICAL'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-text-secondary hover:text-text-primary hover:bg-slate-50'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">person</span>
                  <span>ფიზიკური პირები</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      entityTab === 'PHYSICAL'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {physicalCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEntityTab('LEGAL');
                    clearSelection();
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                    entityTab === 'LEGAL'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-text-secondary hover:text-text-primary hover:bg-slate-50'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">domain</span>
                  <span>იურიდიული პირები</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      entityTab === 'LEGAL' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {legalCount}
                  </span>
                </button>
              </div>

              {/* Right Controls */}
              <div className="flex flex-wrap items-center gap-2 px-1">
                <div className="relative flex-1 sm:flex-initial sm:w-64">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-text-muted text-[17px]">
                    search
                  </span>
                  <input
                    type="text"
                    value={filters.search}
                    onChange={(e) => updateFilter('search', e.target.value)}
                    placeholder="ძიება (სახელი, პ/ნ, ტელეფონი, საქმე)..."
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
                  onClick={loadQueueAndStats}
                  disabled={loadingQueue}
                  className="h-9 px-3.5 rounded-xl bg-white border border-border-subtle text-text-secondary hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  <span className={`material-symbols-outlined text-[17px] ${loadingQueue ? 'animate-spin' : ''}`}>
                    refresh
                  </span>
                  <span>განახლება</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportToExcel(selectedList.length > 0 ? selectedList : filteredQueue)}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">download</span>
                  <span>
                    {selectedList.length > 0
                      ? `მონიშნულის ექსპორტი (${selectedList.length})`
                      : 'Excel ექსპორტი (.xlsx)'}
                  </span>
                </button>
              </div>
            </div>

            {/* Expandable Multi-Parameter Filter Panel */}
            {showFilterDrawer && (
              <div className="p-5 rounded-2xl bg-slate-50/90 border border-slate-200 space-y-4 animate-fadeIn">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-primary">manage_search</span>
                    <h3 className="text-xs font-bold text-text-primary uppercase tracking-wider">
                      მრავალპარამეტრიანი CRM ფილტრაცია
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

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  <StatuteFilterSelect
                    value={filters.statuteStatus}
                    counts={statuteCounts}
                    onChange={(val) => updateFilter('statuteStatus', val)}
                  />
                  <div>
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                      საქმის N / ხელშეკრულება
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
                      პ/ნ ან ს/კ
                    </label>
                    <input
                      type="text"
                      value={filters.personalId}
                      onChange={(e) => updateFilter('personalId', e.target.value)}
                      placeholder="010... / 405..."
                      className="w-full h-9 px-3 rounded-lg bg-white border border-border-subtle text-xs font-mono outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                      მოვალე / კომპანია
                    </label>
                    <input
                      type="text"
                      value={filters.debtorName}
                      onChange={(e) => updateFilter('debtorName', e.target.value)}
                      placeholder="სახელი ან შპს..."
                      className="w-full h-9 px-3 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                      ტელეფონი
                    </label>
                    <input
                      type="text"
                      value={filters.phone}
                      onChange={(e) => updateFilter('phone', e.target.value)}
                      placeholder="+995..."
                      className="w-full h-9 px-3 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                      კრედიტორი
                    </label>
                    <input
                      type="text"
                      value={filters.creditorName}
                      onChange={(e) => updateFilter('creditorName', e.target.value)}
                      placeholder="კრედიტორი..."
                      className="w-full h-9 px-3 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary"
                    />
                  </div>
                  <div ref={statusMenuRef} className="relative">
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                      სტატუსების კონტროლი
                    </label>
                    {(() => {
                      const activeOpt =
                        statusDropdownOptions.find((o) => o.id === filters.disposition) ||
                        statusDropdownOptions[0];
                      const isHigh = filters.priority === 'HIGH';
                      return (
                        <button
                          type="button"
                          onClick={() => setIsStatusMenuOpen((p) => !p)}
                          aria-expanded={isStatusMenuOpen}
                          aria-haspopup="listbox"
                          className={`w-full h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition cursor-pointer ${
                            filters.disposition !== 'ALL' || isHigh
                              ? 'bg-blue-50/70 border-primary/50 text-text-primary font-semibold'
                              : 'bg-white border-border-subtle text-text-primary hover:border-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span className={`size-2 rounded-full shrink-0 ${activeOpt.dotCls}`} />
                            <span className="truncate">
                              {activeOpt.label} ({activeOpt.count})
                            </span>
                            {isHigh && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold shrink-0">
                                მაღალი
                              </span>
                            )}
                          </span>
                          <span className="material-symbols-outlined text-[17px] text-slate-500 shrink-0">
                            {isStatusMenuOpen ? 'expand_less' : 'expand_more'}
                          </span>
                        </button>
                      );
                    })()}

                    {isStatusMenuOpen && (
                      <div
                        role="listbox"
                        className="absolute left-0 mt-1.5 w-72 sm:w-80 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-40 animate-fadeIn"
                      >
                        {statusDropdownOptions.map((opt) => {
                          const isSelected = filters.disposition === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onClick={() => {
                                updateFilter('disposition', opt.id);
                                setIsStatusMenuOpen(false);
                              }}
                              className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-50 text-primary font-bold'
                                  : 'text-text-primary hover:bg-slate-50 font-medium'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className={`size-2 rounded-full shrink-0 ${opt.dotCls}`} />
                                <span className="truncate">{opt.label}</span>
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold shrink-0 ${
                                  isSelected
                                    ? 'bg-primary text-white'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {opt.count}
                              </span>
                            </button>
                          );
                        })}

                        <div className="my-1.5 border-t border-slate-200/80" />

                        <button
                          type="button"
                          onClick={() => {
                            updateFilter(
                              'priority',
                              filters.priority === 'HIGH' ? 'ALL' : 'HIGH',
                            );
                            setIsStatusMenuOpen(false);
                          }}
                          className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                            filters.priority === 'HIGH'
                              ? 'bg-rose-50 text-rose-700 font-bold'
                              : 'text-rose-700 hover:bg-rose-50/70 font-semibold'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="material-symbols-outlined text-[15px] shrink-0">
                              {filters.priority === 'HIGH' ? 'check_box' : 'check_box_outline_blank'}
                            </span>
                            <span className="truncate">
                              მაღალი პრიორიტეტი (ვადაგადაცილებული)
                            </span>
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-mono font-bold shrink-0">
                            {highPriorityCount}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                      რეიტინგი
                    </label>
                    <select
                      value={filters.rating}
                      onChange={(e) => updateFilter('rating', e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="ALL">ყველა რეიტინგი</option>
                      {['A', 'B', 'C'].map((g) => (
                        <option key={g} value={g}>
                          Grade {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                      გადახდის გრაფიკი
                    </label>
                    <select
                      value={filters.scheduleFilter}
                      onChange={(e) => updateFilter('scheduleFilter', e.target.value as any)}
                      className="w-full h-9 px-2.5 rounded-lg bg-white border border-border-subtle text-xs outline-none focus:border-primary cursor-pointer"
                    >
                      <option value="ALL">ყველა ({scheduleCounts.total})</option>
                      <option value="HAS_SCHEDULE">გრაფიკით ({scheduleCounts.withSchedule})</option>
                      <option value="NO_SCHEDULE">გრაფიკის გარეშე ({scheduleCounts.withoutSchedule})</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
                      დავალიანება (₾ -დან / -მდე)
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
                  <div className="grid grid-cols-2 gap-2">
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
              </div>
            )}

            {/* Active Selection Action Banner — houses controls & selected-row metadata */}
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-blue-50/90 border border-blue-200 text-blue-950 text-xs font-medium animate-fadeIn">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="material-symbols-outlined text-[18px] text-primary">check_circle</span>
                  <span>
                    მონიშნულია <strong className="font-mono">{selectedList.length}</strong> ჩანაწერი ({entityLabel}) — სულ {filteredQueue.length}-დან
                  </span>

                  {selectedIds.length === 1 && selectedList.length === 1 && (() => {
                    const sel = selectedList[0];
                    const selDisp = sel.lastDisposition
                      ? DISPOSITION_LABELS[sel.lastDisposition]
                      : null;
                    const selRatingCls = getRatingBadgeClass(sel.rating);
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 pl-2.5 border-l border-blue-200/90">
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white border border-blue-200 font-mono font-bold text-primary text-[11px]"
                          title="საქმის N"
                        >
                          <span>#{sel.caseNumber}</span>
                          <button
                            type="button"
                            onClick={(e) => handleCopyId(e, `#${sel.caseNumber}`)}
                            title="საქმის N კოპირება"
                            className="p-0.5 rounded hover:bg-blue-50 text-blue-400 hover:text-primary transition cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[12px]">
                              {copiedId === `#${sel.caseNumber}` ? 'check' : 'content_copy'}
                            </span>
                          </button>
                        </span>

                        {selDisp ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${selDisp.cls}`}
                            title="ბოლო სტატუსი"
                          >
                            {selDisp.label}
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"
                            title="ბოლო სტატუსი"
                          >
                            ახალი კონტაქტი
                          </span>
                        )}

                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border font-mono ${selRatingCls}`}
                          title="რეიტინგი"
                        >
                          • Grade {sel.rating || 'E'}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!allFilteredSelected && (
                    <button
                      type="button"
                      onClick={toggleSelectAllFiltered}
                      className="px-3 py-1.5 rounded-lg bg-white border border-blue-200 hover:bg-blue-100 text-primary font-bold text-[11px] transition cursor-pointer"
                    >
                      ყველას მონიშვნა ({filteredQueue.length})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={clearSelection}
                    className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold text-[11px] transition cursor-pointer"
                  >
                    მონიშვნის მოხსნა
                  </button>

                  {/* Single-Record Case File Action Button */}
                  {selectedIds.length === 1 && selectedList.length === 1 && (
                    <button
                      type="button"
                      onClick={() => openModalWithTab(selectedList[0], 'call')}
                      className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">folder_open</span>
                      <span>საქმის ბარათი</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => exportToExcel(selectedList)}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[15px]">download</span>
                    <span>მონიშნულის ექსპორტი ({selectedList.length})</span>
                  </button>
                </div>
              </div>
            )}

            {/* Summary Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-text-muted px-1">
              <div className="flex items-center gap-2">
                <span>
                  ნაჩვენებია <strong className="text-text-primary">{paginatedQueue.length}</strong> ჩანაწერი {filteredQueue.length}-დან
                </span>
                {activeFiltersCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-primary text-[11px] font-semibold">
                    ფილტრი აქტიურია ({activeFiltersCount})
                  </span>
                )}
                <span className="hidden md:inline text-[11px] text-text-muted/80">
                  • ჩანაწერის მონიშვნისას გამოჩნდება მოქმედებები • ორმაგი კლიკით იხსნება საქმის ბარათი
                </span>
              </div>
              <div>
                ნაჩვენები თანხის ჯამი:{' '}
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {filteredTotalDebt.toLocaleString('ka-GE')} ₾
                </span>
              </div>
            </div>

            {/* Standardized Table */}
            <div className="overflow-x-auto rounded-xl border border-border-subtle shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-border-subtle text-label-md font-label-md text-text-muted uppercase tracking-wider whitespace-nowrap">
                    <th className="py-3 px-3 text-center w-10">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        title="ყველას მონიშვნა"
                        className="size-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
                      />
                    </th>

                    <th className="py-3 px-4">პ/ნ ან ს/კ</th>
                    <th className="py-3 px-4">მოვალე / კომპანია</th>
                    <th className="py-3 px-4">კრედიტორი</th>
                    <th className="py-3 px-4">თანხა</th>
                    <th className="py-3 px-4">ვალის წარმოქმნის თარიღი</th>
                    <th className="py-3 px-4">გრაფიკი</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border-subtle bg-white text-text-primary">
                  {loadingQueue && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-text-muted">
                        <span className="material-symbols-outlined text-2xl animate-spin text-primary block mx-auto mb-2">
                          sync
                        </span>
                        CRM სამუშაო რეესტრი იტვირთება...
                      </td>
                    </tr>
                  )}

                  {!loadingQueue && paginatedQueue.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-text-muted">
                        <span className="material-symbols-outlined text-3xl text-slate-300 block mx-auto mb-2">
                          call_end
                        </span>
                        მითითებული ფილტრებით სამუშაო რიგში საქმეები არ მოიძებნა
                      </td>
                    </tr>
                  )}

                  {!loadingQueue &&
                    paginatedQueue.map((item) => {
                      const isSelected = selectedIds.includes(item.id);

                      const idCell = (
                        <td className="py-3 px-4 font-mono font-bold text-text-primary text-[13px]">
                          <div className="flex items-center gap-1.5">
                            <span>{item.debtorPersonalId}</span>
                            <button
                              type="button"
                              onClick={(e) => handleCopyId(e, item.debtorPersonalId)}
                              title="კოპირება"
                              className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-primary transition cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[14px]">
                                {copiedId === item.debtorPersonalId ? 'check' : 'content_copy'}
                              </span>
                            </button>
                          </div>
                        </td>
                      );

                      const creditorCell = (
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-slate-800 font-medium">
                            <span className="material-symbols-outlined text-[14px] text-slate-500">
                              account_balance
                            </span>
                            {item.creditorName || '—'}
                          </span>
                        </td>
                      );

                      const debtCell = (
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-slate-900 text-[13px]">
                            {Number(item.remainingAmount || 0).toLocaleString('ka-GE')} ₾
                          </span>
                          <span className="block text-[10px] text-text-muted font-mono">
                            ძირი: {Number(item.initialAmount || 0).toLocaleString('ka-GE')} ₾
                          </span>
                        </td>
                      );

                      const rawOrigDate = item.debtOriginationDate || item.createdAt;
                      const origDateStr = formatDateDdMmYyyy(rawOrigDate);
                      const { tone: statuteTone, tooltip: statuteTooltip } =
                        getStatuteHighlightState(
                          rawOrigDate,
                          item.daysOverdue,
                          todayUtcMs,
                        );

                      const originationDateCell = (
                        <td className="py-3 px-4 whitespace-nowrap">
                          {statuteTone === 'EXPIRED' ? (
                            <span
                              title={statuteTooltip}
                              className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300 font-mono font-bold text-xs"
                            >
                              {origDateStr}
                            </span>
                          ) : statuteTone === 'WARNING' ? (
                            <span
                              title={statuteTooltip}
                              className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-yellow-100 text-yellow-900 border border-yellow-300 font-mono font-bold text-xs"
                            >
                              {origDateStr}
                            </span>
                          ) : (
                            <span className="font-mono text-slate-700">{origDateStr}</span>
                          )}
                        </td>
                      );

                      return (
                        <tr
                          key={item.id}
                          onClick={() => toggleSelect(item.id)}
                          onDoubleClick={() => openModalWithTab(item, 'call')}
                          className={`cursor-pointer transition-colors whitespace-nowrap ${
                            isSelected
                              ? 'bg-blue-50/80 hover:bg-blue-100/70 font-medium'
                              : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td
                            className="py-3 px-3 text-center"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelect(item.id)}
                              className="size-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
                            />
                          </td>

                          {idCell}
                          <td className="py-3 px-4 font-medium text-text-primary">
                            <div className="flex items-center gap-2">
                              <span
                                className={`size-6 rounded-md flex items-center justify-center shrink-0 ${
                                  item.isCompany
                                    ? 'bg-indigo-50 text-indigo-600'
                                    : 'bg-blue-50 text-primary'
                                }`}
                              >
                                <span className="material-symbols-outlined text-[14px]">
                                  {item.isCompany ? 'domain' : 'person'}
                                </span>
                              </span>
                              <div>
                                <p className="font-medium text-text-primary leading-snug">
                                  {item.debtorName}
                                </p>
                                {item.isCompany && item.directorName && (
                                  <p className="text-[11px] text-text-muted">
                                    დირ.: {item.directorName}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          {creditorCell}
                          {debtCell}
                          {originationDateCell}
                          <td className="py-3 px-4">
                            {item.hasActiveSchedule ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
                                <span className="material-symbols-outlined text-[13px]">event_available</span>
                                გრაფიკი
                              </span>
                            ) : (
                              <span className="text-text-muted text-[11px]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-text-muted">
              <div className="flex items-center gap-3">
                <span>
                  გვერდი <strong className="text-text-primary font-mono">{currentPage}</strong> / {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <span>ჩანაწერი გვერდზე:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-1 rounded-lg border border-border-subtle bg-white text-xs font-semibold text-text-primary cursor-pointer"
                  >
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold text-text-secondary cursor-pointer"
                >
                  წინა
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold text-text-secondary cursor-pointer"
                >
                  შემდეგი
                </button>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* Case File & Control Console Modal (opened via selection action bar buttons or double-click) */}
      <CrmCaseModal
        claimSummary={modalClaim}
        initialTab={modalInitialTab}
        onClose={() => setModalClaim(null)}
        onUpdated={loadQueueAndStats}
        onExportSingle={(item) => exportToExcel([item], `crm_case_${item.caseNumber}.xlsx`)}
      />
    </div>
  );
}
