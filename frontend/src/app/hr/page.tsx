'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authService, opsBackendService } from '@/services';
import HrSidebar, { HrSidebarViewType } from '@/components/hr/HrSidebar';

const HR_STAFF_ROLE_OPTIONS = [
  {
    role: 'FIELD_OFFICER' as const,
    department: 'საველე მონიტორინგი & ინსპექცია',
    label: '📍 საველე ვიზიტორი — საველე მონიტორინგი & ინსპექცია (Field Visits & Inspection)',
  },
  {
    role: 'ANALYST' as const,
    department: 'რისკების ანალიტიკა & რეესტრი',
    label: '📊 ფინანსური ანალიტიკოსი — რისკების ანალიტიკა & რეესტრი (Risk Analysis & Registry)',
  },
  {
    role: 'OPERATOR' as const,
    department: 'ქოლ-ცენტრი & მოლაპარაკებები (CRM)',
    label: '🎧 კრედიტ მენეჯერი — მოლაპარაკებები & CRM (Call Center)',
  },
  {
    role: 'LEGAL' as const,
    department: 'იურიდიული დეპარტამენტი & სააღსრულებო',
    label: '⚖️ იურისტი — იურიდიული დეპარტამენტი & სააღსრულებო (Legal & Enforcement)',
  },
  {
    role: 'ACCOUNTANT' as const,
    department: 'ფინანსური აღრიცხვა & ბუღალტერია',
    label: '💼 მთავარი ბუღალტერი — ფინანსური აღრიცხვა & გადახდების დასტური (Finance & Accounting)',
  },
  {
    role: 'CONTENT_MANAGER' as const,
    department: 'საიტის კონტენტი & მედია მართვა (CMS)',
    label: '📰 კონტენტ მენეჯერი — საიტის სექციები, მედია & სიახლეები (CMS)',
  },
];

export interface QuotaAlert {
  id: string;
  level: 'CRITICAL' | 'WARNING' | 'NEUTRAL' | 'POSITIVE';
  badge: string;
  title: string;
  description: string;
  action: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
  icon: string;
}

export interface StaffQuotas {
  critical: number;
  warning: number;
  neutral: number;
  positive: number;
  total: number;
  criticalLimit: number;
  warningLimit: number;
  neutralLimit: number;
  positiveLimit: number;
  criticalTriggered: boolean;
  warningTriggered: boolean;
  neutralTriggered: boolean;
  positiveTriggered: boolean;
  activeAlerts: QuotaAlert[];
}

export function getStaffQuotas(recommendations: any[] = []): StaffQuotas {
  const critical = recommendations.filter((r) => r.rating === 'CRITICAL').length;
  const warning = recommendations.filter((r) => r.rating === 'WARNING').length;
  const neutral = recommendations.filter((r) => r.rating === 'NEUTRAL').length;
  const positive = recommendations.filter((r) => r.rating === 'POSITIVE').length;
  const total = recommendations.length;

  const criticalLimit = 3;
  const warningLimit = 5;
  const neutralLimit = 10;
  const positiveLimit = 10;

  const criticalTriggered = critical >= criticalLimit;
  const warningTriggered = warning >= warningLimit;
  const neutralTriggered = neutral >= neutralLimit;
  const positiveTriggered = positive >= positiveLimit;

  const activeAlerts: QuotaAlert[] = [];

  if (criticalTriggered) {
    activeAlerts.push({
      id: 'critical',
      level: 'CRITICAL',
      badge: `🚨 ${critical} კრიტიკული შეფასება`,
      title: `კრიტიკული კვოტა გადაჭარბებულია (${critical}/${criticalLimit})`,
      description: 'თანამშრომელს დაუფიქსირდა 3 ან მეტი კრიტიკული შეფასება ანალიტიკოსისგან.',
      action: 'საჭიროა დაუყოვნებლივი დისციპლინური რეაგირება და შიდა გასაუბრების ოქმის წარმოება!',
      bgClass: 'bg-rose-50',
      borderClass: 'border-rose-200',
      textClass: 'text-rose-900',
      icon: 'dangerous',
    });
  }

  if (warningTriggered) {
    activeAlerts.push({
      id: 'warning',
      level: 'WARNING',
      badge: `⚠️ ${warning} შენიშვნა`,
      title: `შენიშვნების კვოტა გადაჭარბებულია (${warning}/${warningLimit})`,
      description: 'თანამშრომელმა მიიღო 5 ან მეტი გაფრთხილება / შენიშვნა.',
      action: 'საჭიროა გადამზადების კურსის გავლა ან ოფიციალური გაფრთხილება / საყვედური.',
      bgClass: 'bg-amber-50',
      borderClass: 'border-amber-200',
      textClass: 'text-amber-900',
      icon: 'warning',
    });
  }

  if (neutralTriggered) {
    activeAlerts.push({
      id: 'neutral',
      level: 'NEUTRAL',
      badge: `🟡 ${neutral} საშუალო შეფასება`,
      title: `საშუალო შეფასებების ლიმიტი მიღწეულია (${neutral}/${neutralLimit})`,
      description: 'თანამშრომელს დაუგროვდა 10 საშუალო / ნეიტრალური შეფასება.',
      action: 'საჭიროა მოტივაციური ჩართულობა, მენტორობა და კვალიფიკაციის ამაღლება.',
      bgClass: 'bg-blue-50',
      borderClass: 'border-blue-200',
      textClass: 'text-blue-900',
      icon: 'trending_flat',
    });
  }

  if (positiveTriggered) {
    activeAlerts.push({
      id: 'positive',
      level: 'POSITIVE',
      badge: `🌟 ${positive} დადებითი (ბონუსი)`,
      title: `წახალისების კვოტა შესრულებულია! (${positive}/${positiveLimit})`,
      description: 'თანამშრომელმა დააგროვა 10 ან მეტი მაღალი / დადებითი შეფასება!',
      action: 'თანამშრომელი წარდგენილია კვარტალურ ფულად ბონუსზე, მადლობის სიგელზე ან დაწინაურებაზე.',
      bgClass: 'bg-emerald-50',
      borderClass: 'border-emerald-200',
      textClass: 'text-emerald-900',
      icon: 'military_tech',
    });
  }

  return {
    critical,
    warning,
    neutral,
    positive,
    total,
    criticalLimit,
    warningLimit,
    neutralLimit,
    positiveLimit,
    criticalTriggered,
    warningTriggered,
    neutralTriggered,
    positiveTriggered,
    activeAlerts,
  };
}

export function getRecommendationBadge(rating: string) {
  switch (rating) {
    case 'POSITIVE':
      return {
        label: 'დადებითი შეფასება',
        bg: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        icon: 'thumb_up',
      };
    case 'NEUTRAL':
      return {
        label: 'საშუალო / ნორმა',
        bg: 'bg-blue-50 text-blue-800 border-blue-200',
        icon: 'remove',
      };
    case 'WARNING':
      return {
        label: 'შენიშვნა / გაფრთხილება',
        bg: 'bg-amber-50 text-amber-900 border-amber-200',
        icon: 'warning',
      };
    case 'CRITICAL':
      return {
        label: 'კრიტიკული შეფასება',
        bg: 'bg-rose-50 text-rose-900 border-rose-200',
        icon: 'dangerous',
      };
    default:
      return {
        label: rating,
        bg: 'bg-slate-50 text-slate-800 border-slate-200',
        icon: 'info',
      };
  }
}

export default function HrPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authorized, setAuthorized] = useState(false);

  // Live Staff State
  const [staffList, setStaffList] = useState<any[]>([]);
  const [selectedStaff, setSelectedStaff] = useState<any>(null);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');

  // Modals & Collapsible Sidebar State
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [activeDossierTab, setActiveDossierTab] = useState<'tab-docs' | 'tab-bank' | 'tab-discipline' | 'tab-access'>('tab-docs');
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // New staff form state (matches 4-step HR modal design)
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newPersonalId, setNewPersonalId] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+995 599 ');
  const [newRole, setNewRole] = useState<'ANALYST' | 'OPERATOR' | 'FIELD_OFFICER' | 'LEGAL' | 'ACCOUNTANT' | 'CONTENT_MANAGER'>('FIELD_OFFICER');
  const [newDepartment, setNewDepartment] = useState('საველე მონიტორინგი & ინსპექცია');
  const [newLegalAddress, setNewLegalAddress] = useState('');
  const [newActualAddress, setNewActualAddress] = useState('');
  const [isSameAddress, setIsSameAddress] = useState(true);
  const [isContactSectionOpen, setIsContactSectionOpen] = useState(false);
  const [contactFirstName, setContactFirstName] = useState('');
  const [contactLastName, setContactLastName] = useState('');
  const [contactPhone, setContactPhone] = useState('+995 ');
  const [contactEmail, setContactEmail] = useState('');
  const [contactAddress, setContactAddress] = useState('');
  const [contactRelationType, setContactRelationType] = useState('EMERGENCY');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // HR Employment Status Control
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [terminationReasonInput, setTerminationReasonInput] = useState('');

  const toggleSidebar = () => {
    setIsSidebarOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('debitinfo_hr_sidebar_open', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const loadStaffData = async () => {
    setLoadingStaff(true);
    try {
      const data = await opsBackendService.getHrEmployees();
      setStaffList(data || []);
      if (data && data.length > 0) {
        setSelectedStaff((prev: any) => {
          if (!prev) return data[0];
          const found = data.find((s: any) => s.id === prev.id);
          return found || data[0];
        });
      }
    } catch (err) {
      console.warn('Could not load HR employees:', err);
    } finally {
      setLoadingStaff(false);
    }
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem('debitinfo_hr_sidebar_open');
      if (saved !== null) setIsSidebarOpen(saved === 'true');
    } catch {
      // ignore
    }

    const u = authService.getCurrentUser();
    if (!u) {
      router.replace('/ops?redirect=/hr');
      return;
    }
    if (!authService.canAccessPage(u, '/hr')) {
      const firstAllowed = authService.getFirstAllowedRoute(u);
      if (!firstAllowed || firstAllowed === '/hr') {
        authService.clearSession();
        router.replace('/ops');
      } else {
        router.replace(firstAllowed);
      }
      return;
    }
    setCurrentUser(u);
    setAuthorized(true);
    loadStaffData();

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('register') === '1') {
        setIsRegisterModalOpen(true);
      }
      const f = params.get('filter');
      if (f === 'PENDING' || f === 'TERMINATED' || f === 'ALL') {
        setDeptFilter(f);
      }
    }
  }, [router]);

  const handleRegisterEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFirstName.trim() || !newLastName.trim() || !newPersonalId.trim() || !newEmail.trim()) {
      alert('გთხოვთ შეავსოთ ყველა სავალდებულო ველი');
      return;
    }
    if (newPersonalId.trim().length !== 11) {
      alert('პირადი ნომერი უნდა შედგებოდეს 11 ციფრისგან');
      return;
    }

    const effectiveActualAddress = isSameAddress ? newLegalAddress.trim() : newActualAddress.trim();
    const contactPersonPayload =
      contactFirstName.trim() && contactLastName.trim() && contactPhone.trim()
        ? {
            firstName: contactFirstName.trim(),
            lastName: contactLastName.trim(),
            phone: contactPhone.trim(),
            email: contactEmail.trim() || undefined,
            address: contactAddress.trim() || undefined,
            relationType: contactRelationType || 'EMERGENCY',
          }
        : undefined;

    setIsSubmitting(true);
    try {
      const res = await opsBackendService.createHrEmployee({
        firstName: newFirstName.trim(),
        lastName: newLastName.trim(),
        fullName: `${newFirstName.trim()} ${newLastName.trim()}`,
        personalId: newPersonalId.trim(),
        email: newEmail.trim().toLowerCase(),
        phone: newPhone.trim(),
        role: newRole,
        department:
          newDepartment.trim() ||
          HR_STAFF_ROLE_OPTIONS.find((o) => o.role === newRole)?.department ||
          'საოპერაციო დეპარტამენტი',
        legalAddress: newLegalAddress.trim() || undefined,
        actualAddress: effectiveActualAddress || undefined,
        contactPerson: contactPersonPayload,
      });

      setActionSuccessMessage(
        res?.message ||
          `თანამშრომელი ${newFirstName} ${newLastName} დარეგისტრირდა HR რეესტრში და გადაეცა ადმინისტრატორს გვერდებზე წვდომის დასადასტურებლად.`,
      );
      setIsRegisterModalOpen(false);
      setNewFirstName('');
      setNewLastName('');
      setNewPersonalId('');
      setNewEmail('');
      setNewPhone('+995 599 ');
      setNewLegalAddress('');
      setNewActualAddress('');
      setIsSameAddress(true);
      setNewRole('FIELD_OFFICER');
      setNewDepartment('საველე მონიტორინგი & ინსპექცია');
      setContactFirstName('');
      setContactLastName('');
      setContactPhone('+995 ');
      setContactEmail('');
      setContactAddress('');
      setContactRelationType('EMERGENCY');
      setIsContactSectionOpen(false);
      setTimeout(() => setActionSuccessMessage(null), 6000);
      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'თანამშრომლის რეგისტრაცია ვერ მოხერხდა');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChangeEmploymentStatus = async (
    staffId: string,
    nextStatus: 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED',
  ) => {
    if (
      nextStatus === 'TERMINATED' &&
      !confirm(
        'ნამდვილად გსურთ თანამშრომლის სტატუსის შეცვლა „გაშვებულზე“ (TERMINATED)? უშუალოდ გვერდებზე წვდომის შეწყვეტას განახორციელებს ადმინისტრატორი.',
      )
    ) {
      return;
    }

    setIsUpdatingStatus(true);
    try {
      const res = await opsBackendService.updateHrEmploymentStatus(staffId, {
        status: nextStatus,
        reason: terminationReasonInput.trim() || undefined,
      });
      setActionSuccessMessage(res?.message || 'თანამშრომლის დასაქმების სტატუსი განახლდა!');
      setTerminationReasonInput('');
      setTimeout(() => setActionSuccessMessage(null), 6000);
      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'სტატუსის განახლება ვერ მოხერხდა');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Filtered staff list
  const filteredStaff = staffList.filter((s) => {
    if (deptFilter === 'PENDING') {
      if (s.status !== 'PENDING_ADMIN_APPROVAL') return false;
    } else if (deptFilter === 'TERMINATED') {
      if (s.employmentStatus !== 'TERMINATED') return false;
    } else if (deptFilter !== 'ALL' && s.role !== deptFilter) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const name = s.staffProfile?.fullName?.toLowerCase() || '';
    const email = s.email.toLowerCase();
    const pin = s.personalId || '';
    const dept = s.staffProfile?.department?.toLowerCase() || '';
    return name.includes(q) || email.includes(q) || pin.includes(q) || dept.includes(q);
  });

  const overallQuotaStats = useMemo(() => {
    let criticalQuotaCount = 0;
    let warningQuotaCount = 0;
    let bonusQuotaCount = 0;
    let neutralQuotaCount = 0;
    let totalRecommendationsCount = 0;

    staffList.forEach((s) => {
      const q = getStaffQuotas(s.recommendations || []);
      if (q.criticalTriggered) criticalQuotaCount++;
      if (q.warningTriggered) warningQuotaCount++;
      if (q.positiveTriggered) bonusQuotaCount++;
      if (q.neutralTriggered) neutralQuotaCount++;
      totalRecommendationsCount += q.total;
    });

    return {
      criticalQuotaCount,
      warningQuotaCount,
      bonusQuotaCount,
      neutralQuotaCount,
      totalRecommendationsCount,
    };
  }, [staffList]);

  const selectedQuotas = useMemo(() => {
    return getStaffQuotas(selectedStaff?.recommendations || []);
  }, [selectedStaff]);

  if (!authorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-bg" suppressHydrationWarning>
        <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" suppressHydrationWarning />
      </div>
    );
  }

  const roleTitlesKa: Record<string, string> = {
    ADMIN: 'სისტემური ადმინისტრატორი',
    HR: 'HR მენეჯერი',
    ANALYST: 'ფინანსური ანალიტიკოსი',
    LEGAL: 'იურისტი',
    OPERATOR: 'კრედიტ მენეჯერი',
    FIELD_OFFICER: 'საველე ვიზიტორი',
    ACCOUNTANT: 'მთავარი ბუღალტერი',
    CONTENT_MANAGER: 'კონტენტ მენეჯერი',
  };

  return (
    <div className="h-full text-text-primary bg-surface-bg flex flex-col font-body-md text-body-md antialiased overflow-hidden">
      <div>
        {/* TOP APP BAR */}
        <header className="docked full-width top-0 sticky z-40 border-b border-border-subtle shadow-sm flex justify-between items-center w-full px-space-lg h-16 bg-surface-container-lowest">
          <div className="flex items-center gap-space-lg">
            <Link href="/" className="flex items-center gap-space-xs group cursor-pointer">
              <span className="text-headline-sm font-headline-sm font-bold text-primary tracking-tight group-hover:underline">
                Debitinfo.GE
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-label-sm font-label-sm bg-indigo-50 text-indigo-800 border border-indigo-200 ml-2 font-semibold">
                {currentUser?.role === 'HR' ? 'HR მენეჯერის კაბინეტი Live' : 'HR & ადმინისტრატორი Live'}
              </span>
            </Link>
            {/* Search Bar */}
            <div className="relative w-80 md:w-96">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-text-muted text-[18px]">
                search
              </span>
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-surface-container-lowest border border-border-subtle rounded-lg pl-9 pr-4 py-1.5 text-body-md font-body-md text-text-primary placeholder:text-text-muted focus:outline-none focus:border-secondary-container focus:ring-2 focus:ring-secondary-container/20 transition-all"
                placeholder="მოძებნეთ თანამშრომელი სახელით, პ/ნ, როლით..."
                type="text"
              />
            </div>
          </div>

          {/* Trailing Actions & User info */}
          <div className="flex items-center gap-space-md">
            {currentUser?.role === 'ADMIN' && (
              <Link
                href="/ops"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-primary border border-blue-200 text-xs font-semibold hover:bg-blue-100 transition shadow-2xs"
                title="ადმინისტრატორის კონსოლში გადასვლა"
              >
                <span className="material-symbols-outlined text-base">admin_panel_settings</span>
                <span className="hidden sm:inline">ადმინის კონსოლი</span>
              </Link>
            )}

            <div className="h-6 w-px bg-border-subtle" />
            {/* Profile Section */}
            <div className="flex items-center gap-space-sm pl-1">
              <div className="w-9 h-9 rounded-full bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold text-body-sm border border-indigo-200">
                HR
              </div>
              <div className="hidden sm:flex flex-col text-left">
                <span className="text-body-sm font-body-sm font-semibold text-text-primary leading-tight">
                  {currentUser?.name || currentUser?.email || 'HR მენეჯერი'}
                </span>
                <span className="text-label-sm font-label-sm text-text-muted">
                  {currentUser?.role === 'HR' ? 'HR მენეჯერი' : 'ადმინისტრატორი'}
                </span>
              </div>
            </div>

            <button
              onClick={() => {
                authService.logout();
                window.location.href = '/ops';
              }}
              className="p-1.5 rounded-lg text-text-muted hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
              title="სისტემიდან გამოსვლა"
            >
              <span className="material-symbols-outlined text-[20px]">logout</span>
            </button>
          </div>
        </header>

        {actionSuccessMessage && (
          <div className="max-w-[1720px] mx-auto px-4 lg:px-8 mt-3">
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-lg flex items-center gap-2 animate-fadeIn">
              <span className="material-symbols-outlined text-emerald-600 text-base">check_circle</span>
              <span className="font-medium">{actionSuccessMessage}</span>
            </div>
          </div>
        )}

        {/* BODY CONTENT AREA WITH COLLAPSIBLE HR SIDEBAR */}
        <div className="flex flex-1 overflow-hidden relative">
          <HrSidebar
            activeFilter={deptFilter}
            onSelectFilter={(f: HrSidebarViewType) => setDeptFilter(f)}
            onOpenRegisterModal={() => setIsRegisterModalOpen(true)}
            totalCount={staffList.length}
            pendingCount={staffList.filter((s) => s.status === 'PENDING_ADMIN_APPROVAL').length}
            terminatedCount={staffList.filter((s) => s.employmentStatus === 'TERMINATED').length}
            isOpen={isSidebarOpen}
            onToggleOpen={toggleSidebar}
          />
          <main className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-border-subtle">
              <div>
                <h1 className="text-headline-lg font-headline-lg text-text-primary font-bold">
                  თანამშრომელთა მენეჯმენტი და პერსონალის დოსიე
                </h1>
              </div>
              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={loadStaffData}
                  disabled={loadingStaff}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface-card border border-border-subtle rounded-lg text-xs font-medium text-text-primary hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  <span className={`material-symbols-outlined text-[16px] ${loadingStaff ? 'animate-spin' : ''}`}>
                    autorenew
                  </span>
                  <span>განახლება</span>
                </button>
              </div>
            </div>

            {/* 4 KPI SUMMARY CARDS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-surface-card border border-border-subtle rounded-xl p-4 shadow-sm">
                <span className="text-body-sm font-medium text-text-muted">სულ თანამშრომელი</span>
                <div className="mt-2 text-headline-lg font-bold text-text-primary">{staffList.length}</div>
                <div className="mt-2 text-xs text-text-muted border-t border-border-subtle pt-2">
                  აქტიური: {staffList.filter((s) => s.status === 'ACTIVE').length} • მოლოდინში: {staffList.filter((s) => s.status === 'PENDING_ADMIN_APPROVAL').length}
                </div>
              </div>
              <div className="bg-surface-card border border-border-subtle rounded-xl p-4 shadow-sm">
                <span className="text-body-sm font-medium text-text-muted">იურისტები &amp; სააღსრულებო</span>
                <div className="mt-2 text-headline-lg font-bold text-primary">
                  {staffList.filter((s) => s.role === 'LEGAL').length}
                </div>
                <div className="mt-2 text-xs text-text-muted border-t border-border-subtle pt-2">სასამართლო &amp; აღსრულება</div>
              </div>
              <div className="bg-surface-card border border-border-subtle rounded-xl p-4 shadow-sm">
                <span className="text-body-sm font-medium text-text-muted">კრედიტ მენეჯერები</span>
                <div className="mt-2 text-headline-lg font-bold text-emerald-700">
                  {staffList.filter((s) => s.role === 'OPERATOR').length}
                </div>
                <div className="mt-2 text-xs text-text-muted border-t border-border-subtle pt-2">CRM კომუნიკაციები</div>
              </div>
              <div className="bg-surface-card border border-border-subtle rounded-xl p-4 shadow-sm">
                <span className="text-body-sm font-medium text-text-muted">ვიზიტორები &amp; გაშვებული</span>
                <div className="mt-2 text-headline-lg font-bold text-amber-700">
                  {staffList.filter((s) => s.role === 'FIELD_OFFICER').length} / {staffList.filter((s) => s.employmentStatus === 'TERMINATED').length}
                </div>
                <div className="mt-2 text-xs text-text-muted border-t border-border-subtle pt-2">
                  ბუღალტერი: {staffList.filter((s) => s.role === 'ACCOUNTANT').length} • CMS: {staffList.filter((s) => s.role === 'CONTENT_MANAGER').length} • გაშვებული
                </div>
              </div>
            </div>

            {/* HR Quota Alert Summary Bar */}
            {(overallQuotaStats.criticalQuotaCount > 0 ||
              overallQuotaStats.warningQuotaCount > 0 ||
              overallQuotaStats.bonusQuotaCount > 0) && (
              <div className="p-3.5 rounded-xl bg-gradient-to-r from-rose-50 via-amber-50 to-emerald-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-rose-600 text-xl">admin_panel_settings</span>
                  <span className="font-bold text-xs text-slate-900">
                    HR კვოტის შეტყობინებები გუნდზე:
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {overallQuotaStats.criticalQuotaCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 text-white text-xs font-bold shadow-2xs">
                      <span className="material-symbols-outlined text-[14px]">dangerous</span>
                      {overallQuotaStats.criticalQuotaCount} თანამშრომელი კრიტიკულ ზღვარზე (≥3)
                    </span>
                  )}
                  {overallQuotaStats.warningQuotaCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500 text-white text-xs font-bold shadow-2xs">
                      <span className="material-symbols-outlined text-[14px]">warning</span>
                      {overallQuotaStats.warningQuotaCount} თანამშრომელი შენიშვნის ზღვარზე (≥5)
                    </span>
                  )}
                  {overallQuotaStats.bonusQuotaCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 text-white text-xs font-bold shadow-2xs">
                      <span className="material-symbols-outlined text-[14px]">military_tech</span>
                      {overallQuotaStats.bonusQuotaCount} თანამშრომელი წარდგენილია ბონუსზე (≥10)
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* MAIN SPLIT WORKSPACE: Employee Registry (Left) + Dossier Preview (Right) */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* LEFT/CENTER: Employee Registry */}
              <div className="xl:col-span-7 flex flex-col gap-4">
                <div className="bg-surface-card border border-border-subtle rounded-xl p-4 shadow-sm">
                  {/* Department Filter Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-3 border-b border-border-subtle">
                    {[
                      { key: 'ALL', label: `ყველა (${staffList.length})` },
                      { key: 'PENDING', label: `⏳ მოლოდინში (${staffList.filter((s) => s.status === 'PENDING_ADMIN_APPROVAL').length})` },
                      { key: 'TERMINATED', label: `🚫 გაშვებული (${staffList.filter((s) => s.employmentStatus === 'TERMINATED').length})` },
                      { key: 'ANALYST', label: `ანალიტიკოსები (${staffList.filter((s) => s.role === 'ANALYST').length})` },
                      { key: 'LEGAL', label: `იურისტები (${staffList.filter((s) => s.role === 'LEGAL').length})` },
                      { key: 'OPERATOR', label: `ქოლ-ცენტრი (${staffList.filter((s) => s.role === 'OPERATOR').length})` },
                      { key: 'FIELD_OFFICER', label: `ვიზიტორები (${staffList.filter((s) => s.role === 'FIELD_OFFICER').length})` },
                      { key: 'ACCOUNTANT', label: `ბუღალტერი (${staffList.filter((s) => s.role === 'ACCOUNTANT').length})` },
                      { key: 'CONTENT_MANAGER', label: `კონტენტ მენეჯერი (${staffList.filter((s) => s.role === 'CONTENT_MANAGER').length})` },
                    ].map((tab) => (
                      <button
                        key={tab.key}
                        onClick={() => setDeptFilter(tab.key)}
                        className={`px-3 py-1.5 rounded-lg text-body-sm font-medium shrink-0 transition-colors cursor-pointer ${
                          deptFilter === tab.key
                            ? 'bg-primary text-on-primary font-semibold'
                            : 'text-text-muted hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Employee Table */}
                  <div className="overflow-x-auto mt-2">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F1F5F9] text-text-muted text-label-sm font-label-sm uppercase tracking-wider">
                          <th className="py-2.5 px-3">თანამშრომელი</th>
                          <th className="py-2.5 px-3">პოზიცია &amp; დეპარტამენტი</th>
                          <th className="py-2.5 px-3">კონტაქტი</th>
                          <th className="py-2.5 px-3 text-center">სტატუსი</th>
                          <th className="py-2.5 px-3 text-right">ქმედებები</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle text-body-sm font-body-sm">
                        {loadingStaff && (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-text-muted">
                              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                              თანამშრომლები იტვირთება...
                            </td>
                          </tr>
                        )}
                        {!loadingStaff && filteredStaff.length === 0 && (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-text-muted">
                              თანამშრომლები არ მოიძებნა
                            </td>
                          </tr>
                        )}
                        {filteredStaff.map((staff) => {
                          const isSelected = selectedStaff?.id === staff.id;
                          const name = staff.staffProfile?.fullName || staff.email;
                          const quotas = getStaffQuotas(staff.recommendations || []);

                          return (
                            <tr
                              key={staff.id}
                              onClick={() => setSelectedStaff(staff)}
                              className={`cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-[#EFF6FF] border-l-4 border-l-primary'
                                  : 'hover:bg-surface-bg'
                              }`}
                            >
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                                    {name.substring(0, 2)}
                                  </div>
                                  <div className="flex flex-col">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-semibold text-text-primary">{name}</span>
                                      {quotas.criticalTriggered && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                          <span className="material-symbols-outlined text-[11px]">dangerous</span>
                                          {quotas.critical} კრიტიკული
                                        </span>
                                      )}
                                      {quotas.warningTriggered && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                          <span className="material-symbols-outlined text-[11px]">warning</span>
                                          {quotas.warning} შენიშვნა
                                        </span>
                                      )}
                                      {quotas.positiveTriggered && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                          <span className="material-symbols-outlined text-[11px]">military_tech</span>
                                          ბონუსი ({quotas.positive})
                                        </span>
                                      )}
                                      {quotas.neutralTriggered && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-300">
                                          10 საშუალო
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2 mt-0.5">
                                      <span className="font-label-sm text-label-sm text-text-muted font-mono">
                                        {staff.personalId}
                                      </span>
                                      {quotas.total > 0 && !quotas.criticalTriggered && !quotas.warningTriggered && !quotas.positiveTriggered && !quotas.neutralTriggered && (
                                        <span className="text-[10px] text-slate-500 font-medium">
                                          • {quotas.total} შეფასება
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex flex-col">
                                  <span className="font-medium text-text-primary">{roleTitlesKa[staff.role] || staff.role}</span>
                                  <span className="text-text-muted text-[11px]">{staff.staffProfile?.department || 'დეპარტამენტი'}</span>
                                </div>
                              </td>
                              <td className="py-3 px-3 font-label-sm text-label-sm">
                                <div className="flex flex-col">
                                  <span className="text-text-primary">{staff.phone || staff.email}</span>
                                  <span className="text-text-muted text-[11px]">{staff.email}</span>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-center">
                                <div className="flex flex-col items-center gap-1">
                                  {staff.employmentStatus === 'TERMINATED' ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                      HR: გაშვებული
                                    </span>
                                  ) : staff.employmentStatus === 'ON_LEAVE' ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-100 text-sky-800">
                                      შვებულებაში
                                    </span>
                                  ) : staff.status === 'PENDING_ADMIN_APPROVAL' ? (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                      დადასტურების მოლოდინში
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-accent-mint/20 text-[#047857]">
                                      მომუშავე
                                    </span>
                                  )}
                                  <span className="text-[10px] text-text-muted">
                                    {staff.status === 'ACTIVE'
                                      ? `წვდომა: ${(staff.allowedPages || []).length} გვერდი`
                                      : staff.status === 'PENDING_ADMIN_APPROVAL'
                                      ? 'ელოდება ადმინს'
                                      : 'წვდომა შეწყვეტილია'}
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-right">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedStaff(staff);
                                  }}
                                  className="p-1 rounded text-primary hover:bg-white shadow-xs cursor-pointer"
                                  title="დოსიეს ნახვა"
                                >
                                  <span className="material-symbols-outlined text-[18px]">visibility</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* RIGHT: Selected Staff Dossier */}
              <div className="xl:col-span-5 flex flex-col gap-4">
                {selectedStaff ? (
                  <>
                    <div className="bg-surface-card border border-border-subtle rounded-xl shadow-sm overflow-hidden flex flex-col">
                    <div className="p-4 bg-gradient-to-r from-[#F8FAFC] to-[#EFF6FF] border-b border-border-subtle">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-14 h-14 rounded-full bg-primary-container text-white flex items-center justify-center font-bold text-lg shadow-sm">
                            {(selectedStaff.staffProfile?.fullName || selectedStaff.email).substring(0, 2)}
                          </div>
                          <div className="flex flex-col">
                            <h2 className="text-headline-sm font-headline-sm font-bold text-text-primary">
                              {selectedStaff.staffProfile?.fullName || selectedStaff.email}
                            </h2>
                            <span className="text-body-sm font-body-sm text-text-muted">
                              {roleTitlesKa[selectedStaff.role] || selectedStaff.role} • {selectedStaff.staffProfile?.department}
                            </span>
                            <span className="text-label-sm font-label-sm text-text-muted font-mono mt-0.5">
                              პ/ნ: {selectedStaff.personalId} | {selectedStaff.email}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-border-subtle/70 text-body-sm font-body-sm">
                        <div>
                          <span className="text-label-sm text-text-muted block">ტელეფონი:</span>
                          <span className="font-medium text-text-primary font-mono">{selectedStaff.phone || 'მითითებული არაა'}</span>
                        </div>
                        <div>
                          <span className="text-label-sm text-text-muted block">სისტემური როლი:</span>
                          <span className="font-medium text-primary font-semibold">{selectedStaff.role}</span>
                        </div>
                      </div>

                      {/* HR Employment Status & Termination Control */}
                      <div className="mt-3 pt-3 border-t border-border-subtle/70 space-y-2.5">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="text-xs font-bold text-text-primary flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm text-indigo-600">badge</span>
                            HR დასაქმების სტატუსი &amp; წვდომის კონტროლი
                          </span>
                          <span className="text-[11px] font-mono text-text-muted">
                            წვდომა: {(selectedStaff.allowedPages || []).length} გვერდი
                          </span>
                        </div>

                        {selectedStaff.status === 'PENDING_ADMIN_APPROVAL' && (
                          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                            თანამშრომელი ელოდება <strong>ადმინისტრატორის</strong> მიერ გვერდებზე წვდომის დადასტურებას და ერთჯერადი პაროლის გაგზავნას ელფოსტაზე.
                          </div>
                        )}

                        {selectedStaff.employmentStatus === 'TERMINATED' && (
                          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
                            <strong>HR სტატუსი: გაშვებული (TERMINATED)</strong>
                            {selectedStaff.terminationReason ? ` — ${selectedStaff.terminationReason}` : ''}
                            <div className="mt-0.5 text-[11px]">
                              {selectedStaff.needsAccessRevocation
                                ? '⚠️ კონკრეტულ გვერდებზე წვდომის შეწყვეტას ახორციელებს ადმინისტრატორი (/ops).'
                                : '✅ გვერდებზე წვდომა შეწყვეტილია ადმინისტრატორის მიერ.'}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={terminationReasonInput}
                            onChange={(e) => setTerminationReasonInput(e.target.value)}
                            placeholder="მიზეზი / შენიშვნა სტატუსის ცვლილებაზე (არასავალდებულო)"
                            className="flex-1 px-2.5 py-1.5 bg-white border border-border-subtle rounded-lg text-xs"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={isUpdatingStatus || selectedStaff.employmentStatus === 'ACTIVE'}
                            onClick={() => handleChangeEmploymentStatus(selectedStaff.id, 'ACTIVE')}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
                          >
                            აქტიური (მომუშავე)
                          </button>
                          <button
                            type="button"
                            disabled={isUpdatingStatus || selectedStaff.employmentStatus === 'ON_LEAVE'}
                            onClick={() => handleChangeEmploymentStatus(selectedStaff.id, 'ON_LEAVE')}
                            className="px-2.5 py-1 rounded-md text-xs font-semibold border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 disabled:opacity-40 cursor-pointer"
                          >
                            შვებულებაში
                          </button>
                          <button
                            type="button"
                            disabled={isUpdatingStatus || selectedStaff.employmentStatus === 'TERMINATED'}
                            onClick={() => handleChangeEmploymentStatus(selectedStaff.id, 'TERMINATED')}
                            className="px-2.5 py-1 rounded-md text-xs font-bold border border-rose-300 bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40 cursor-pointer"
                          >
                            გაშვება (TERMINATED)
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 space-y-4">
                      {/* Address Snapshot */}
                      <div className="bg-slate-50 p-3 rounded-lg border border-border-subtle text-xs space-y-1">
                        <div className="font-semibold text-text-primary flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-sm text-primary">home</span>
                          მისამართის რეკვიზიტები
                        </div>
                        <p className="text-text-muted">
                          <strong>იურიდიული:</strong> {selectedStaff.staffProfile?.legalAddress || 'მითითებული არაა'}
                        </p>
                        <p className="text-text-muted">
                          <strong>ფაქტობრივი:</strong> {selectedStaff.staffProfile?.actualAddress || 'მითითებული არაა'}
                        </p>
                      </div>

                      {/* Contact Person Details */}
                      {selectedStaff.staffProfile?.contactPersons && selectedStaff.staffProfile.contactPersons.length > 0 ? (
                        <div className="bg-blue-50/60 p-3 rounded-lg border border-blue-200 text-xs space-y-1">
                          <div className="font-semibold text-primary flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-sm">contact_emergency</span>
                            საკონტაქტო / სანდო პირი (მინდობილი)
                          </div>
                          {selectedStaff.staffProfile.contactPersons.map((cp: any, idx: number) => (
                            <div key={idx} className="pt-1 border-t border-blue-100 first:border-0 first:pt-0">
                              <p className="font-semibold text-slate-800">
                                {cp.firstName} {cp.lastName} ({cp.relationType})
                              </p>
                              <p className="text-slate-600 font-mono">ტელ: {cp.phone}</p>
                              {cp.email && <p className="text-slate-600">ელფოსტა: {cp.email}</p>}
                              {cp.address && <p className="text-slate-600">მისამართი: {cp.address}</p>}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-3 rounded-lg border border-dashed border-border-subtle text-xs text-text-muted text-center">
                          საკონტაქტო პირი ჯერ არ არის დამატებული
                        </div>
                      )}
                    </div>
                  </div>

                  {/* RECOMMENDATIONS & HR QUOTA MONITORING CARD */}
                  <div className="bg-surface-card border border-border-subtle rounded-xl shadow-sm overflow-hidden flex flex-col">
                    {/* Header */}
                    <div className="p-4 bg-gradient-to-r from-slate-50 to-blue-50/50 border-b border-border-subtle flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
                          <span className="material-symbols-outlined text-[20px]">rate_review</span>
                        </div>
                        <div>
                          <h3 className="font-bold text-sm text-text-primary">
                            ანალიტიკოსის შეფასებები & HR კვოტა
                          </h3>
                          <p className="text-[11px] text-text-muted">
                            კვოტები: 3 კრიტიკული • 5 შენიშვნა • 10 საშუალო • 10 დადებითი
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
                        {selectedQuotas.total} შეფასება
                      </span>
                    </div>

                    <div className="p-4 space-y-4">
                      {/* 4 Quota Threshold Cards */}
                      <div className="grid grid-cols-2 gap-2.5">
                        {/* 1. Critical Quota (Limit: 3) */}
                        <div
                          className={`p-3 rounded-lg border transition ${
                            selectedQuotas.criticalTriggered
                              ? 'bg-rose-50/90 border-rose-300 ring-2 ring-rose-400/30'
                              : 'bg-slate-50 border-border-subtle'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-rose-800 flex items-center gap-1">
                              <span className="material-symbols-outlined text-[15px]">dangerous</span>
                              კრიტიკული
                            </span>
                            <span
                              className={`font-mono font-bold text-xs ${
                                selectedQuotas.criticalTriggered ? 'text-rose-700' : 'text-slate-600'
                              }`}
                            >
                              {selectedQuotas.critical} / 3
                            </span>
                          </div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                selectedQuotas.criticalTriggered ? 'bg-rose-600' : 'bg-rose-400'
                              }`}
                              style={{ width: `${Math.min(100, (selectedQuotas.critical / 3) * 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-500 mt-1 block font-medium">
                            {selectedQuotas.criticalTriggered
                              ? '🚨 დისციპლინური კვოტა გადაჭარბებულია!'
                              : `დარჩენილია ${Math.max(0, 3 - selectedQuotas.critical)} კრიტიკული`}
                          </span>
                        </div>

                        {/* 2. Warning Quota (Limit: 5) */}
                        <div
                          className={`p-3 rounded-lg border transition ${
                            selectedQuotas.warningTriggered
                              ? 'bg-amber-50/90 border-amber-300 ring-2 ring-amber-400/30'
                              : 'bg-slate-50 border-border-subtle'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-amber-800 flex items-center gap-1">
                              <span className="material-symbols-outlined text-[15px]">warning</span>
                              შენიშვნა
                            </span>
                            <span
                              className={`font-mono font-bold text-xs ${
                                selectedQuotas.warningTriggered ? 'text-amber-700' : 'text-slate-600'
                              }`}
                            >
                              {selectedQuotas.warning} / 5
                            </span>
                          </div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                selectedQuotas.warningTriggered ? 'bg-amber-600' : 'bg-amber-400'
                              }`}
                              style={{ width: `${Math.min(100, (selectedQuotas.warning / 5) * 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-500 mt-1 block font-medium">
                            {selectedQuotas.warningTriggered
                              ? '⚠️ გადამზადების კვოტა გადაჭარბებულია!'
                              : `დარჩენილია ${Math.max(0, 5 - selectedQuotas.warning)} შენიშვნა`}
                          </span>
                        </div>

                        {/* 3. Neutral Quota (Limit: 10) */}
                        <div
                          className={`p-3 rounded-lg border transition ${
                            selectedQuotas.neutralTriggered
                              ? 'bg-blue-50/90 border-blue-300 ring-2 ring-blue-400/30'
                              : 'bg-slate-50 border-border-subtle'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-blue-800 flex items-center gap-1">
                              <span className="material-symbols-outlined text-[15px]">trending_flat</span>
                              საშუალო
                            </span>
                            <span
                              className={`font-mono font-bold text-xs ${
                                selectedQuotas.neutralTriggered ? 'text-blue-700' : 'text-slate-600'
                              }`}
                            >
                              {selectedQuotas.neutral} / 10
                            </span>
                          </div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                selectedQuotas.neutralTriggered ? 'bg-blue-600' : 'bg-blue-400'
                              }`}
                              style={{ width: `${Math.min(100, (selectedQuotas.neutral / 10) * 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-500 mt-1 block font-medium">
                            {selectedQuotas.neutralTriggered
                              ? '🟡 მოტივაციის ლიმიტი მიღწეულია'
                              : `დარჩენილია ${Math.max(0, 10 - selectedQuotas.neutral)} საშუალო`}
                          </span>
                        </div>

                        {/* 4. Positive Quota (Limit: 10) */}
                        <div
                          className={`p-3 rounded-lg border transition ${
                            selectedQuotas.positiveTriggered
                              ? 'bg-emerald-50/90 border-emerald-300 ring-2 ring-emerald-400/30'
                              : 'bg-slate-50 border-border-subtle'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-emerald-800 flex items-center gap-1">
                              <span className="material-symbols-outlined text-[15px]">military_tech</span>
                              დადებითი
                            </span>
                            <span
                              className={`font-mono font-bold text-xs ${
                                selectedQuotas.positiveTriggered ? 'text-emerald-700' : 'text-slate-600'
                              }`}
                            >
                              {selectedQuotas.positive} / 10
                            </span>
                          </div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                selectedQuotas.positiveTriggered ? 'bg-emerald-600' : 'bg-emerald-400'
                              }`}
                              style={{ width: `${Math.min(100, (selectedQuotas.positive / 10) * 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-500 mt-1 block font-medium">
                            {selectedQuotas.positiveTriggered
                              ? '🌟 ეკუთვნის ბონუსი / დაწინაურება!'
                              : `დარჩენილია ${Math.max(0, 10 - selectedQuotas.positive)} დადებითი`}
                          </span>
                        </div>
                      </div>

                      {/* Active Quota Action Alerts Banners */}
                      {selectedQuotas.activeAlerts.map((alert) => (
                        <div
                          key={alert.id}
                          className={`p-3.5 rounded-xl border flex items-start gap-3 shadow-2xs animate-fadeIn ${alert.bgClass} ${alert.borderClass}`}
                        >
                          <span className={`material-symbols-outlined text-[24px] shrink-0 ${alert.textClass}`}>
                            {alert.icon}
                          </span>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <h4 className={`text-xs font-bold ${alert.textClass}`}>{alert.title}</h4>
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-white/80 shadow-2xs">
                                {alert.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-700 leading-relaxed">{alert.description}</p>
                            <div className="text-[11px] font-semibold text-slate-900 pt-1.5 border-t border-black/5 flex items-center gap-1">
                              <span className="material-symbols-outlined text-xs text-primary">task_alt</span>
                              <span>{alert.action}</span>
                            </div>
                          </div>
                        </div>
                      ))}

                      {/* Chronological List of Recommendations */}
                      <div className="space-y-2 pt-2 border-t border-border-subtle">
                        <div className="flex items-center justify-between text-xs font-semibold text-text-primary">
                          <span className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm text-primary">history</span>
                            მიღებული შეფასებების რეესტრი
                          </span>
                          <span className="text-text-muted font-normal text-[11px]">
                            {selectedStaff.recommendations?.length || 0} ჩანაწერი
                          </span>
                        </div>

                        {(!selectedStaff.recommendations || selectedStaff.recommendations.length === 0) ? (
                          <div className="p-6 rounded-lg border border-dashed border-border-subtle text-center text-xs text-text-muted">
                            <span className="material-symbols-outlined text-2xl text-slate-300 block mb-1">chat</span>
                            თანამშრომელზე ანალიტიკოსის შეფასება ჯერ არ დაფიქსირებულა
                          </div>
                        ) : (
                          <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                            {selectedStaff.recommendations.map((rec: any) => {
                              const badge = getRecommendationBadge(rec.rating);
                              const dateStr = new Date(rec.createdAt).toLocaleDateString('ka-GE', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              });

                              return (
                                <div
                                  key={rec.id}
                                  className="p-3 rounded-lg border border-border-subtle bg-slate-50/70 hover:bg-slate-50 transition space-y-1.5 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.bg}`}
                                    >
                                      <span className="material-symbols-outlined text-[12px]">{badge.icon}</span>
                                      {badge.label}
                                    </span>
                                    <span className="text-[10px] text-text-muted font-mono">{dateStr}</span>
                                  </div>

                                  {rec.title && (
                                    <h5 className="font-bold text-slate-900 text-xs">{rec.title}</h5>
                                  )}

                                  <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-wrap">
                                    {rec.notes}
                                  </p>

                                  {(rec.actionRequired || rec.recommendedAction) && (
                                    <div className="p-2 rounded bg-blue-50/80 border border-blue-200 text-blue-900 text-[11px] font-medium flex items-center gap-1.5">
                                      <span className="material-symbols-outlined text-sm text-primary">bolt</span>
                                      <span>რეკომენდებული ნაბიჯი: {rec.recommendedAction || 'აუცილებელი რეაგირება'}</span>
                                    </div>
                                  )}

                                  <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-200/60 flex items-center justify-between">
                                    <span>ავტორი: <strong className="text-slate-600">{rec.authorName}</strong></span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                  <div className="p-12 bg-surface-card rounded-xl border border-border-subtle text-center text-text-muted">
                    აირჩიეთ თანამშრომელი დოსიეს სანახავად
                  </div>
                )}
              </div>
            </div>
          </main>
        </div>

        {/* REGISTER EMPLOYEE MODAL (Exact 4-step HR modal architecture) */}
        {isRegisterModalOpen && (
          <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
              onClick={() => setIsRegisterModalOpen(false)}
            />
            <div className="relative bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-border-subtle z-10 space-y-5 animate-in fade-in zoom-in-95 my-8 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-primary-container text-white flex items-center justify-center shadow-sm">
                    <span className="material-symbols-outlined text-2xl">person_add</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-text-primary text-body-lg">
                      ახალი თანამშრომლის რეგისტრაცია
                    </h3>
                    <p className="text-xs text-text-muted">
                      შეიყვანეთ პერსონალური მონაცემები, მისამართები და შეარჩიეთ დეპარტამენტი
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  className="text-text-muted hover:text-text-primary cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xl">close</span>
                </button>
              </div>

              <form onSubmit={handleRegisterEmployee} className="space-y-4">
                {/* Step 1: Personal Data */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 pb-1 border-b border-border-subtle">
                    <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                      1
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-text-muted">იდენტიფიკაცია</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1">
                        სახელი <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={newFirstName}
                        onChange={(e) => setNewFirstName(e.target.value)}
                        placeholder="მაგ: გიორგი"
                        className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1">
                        გვარი <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={newLastName}
                        onChange={(e) => setNewLastName(e.target.value)}
                        placeholder="მაგ: მახარაძე"
                        className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1">
                        პირადი ნომერი (11 ნიშნა) <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={11}
                        value={newPersonalId}
                        onChange={(e) => setNewPersonalId(e.target.value.replace(/\D/g, ''))}
                        placeholder="01019088776"
                        className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm font-mono focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1">
                        სამსახურებრივი ელფოსტა <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="g.makharadze@debitinfo.ge"
                        className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm font-mono focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-text-primary mb-1">
                        საკონტაქტო ტელეფონი
                      </label>
                      <input
                        type="tel"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder="+995 599 12 34 56"
                        className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm font-mono focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>
                </div>

                {/* Step 2: Addresses */}
                <div className="space-y-3 pt-2">
                  <div className="flex items-center gap-2 pb-1 border-b border-border-subtle">
                    <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                      2
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-text-muted">მისამართები</span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1">
                        იურიდიული მისამართი (რეგისტრაციის ადგილი) <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={newLegalAddress}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewLegalAddress(val);
                          if (isSameAddress) {
                            setNewActualAddress(val);
                          }
                        }}
                        placeholder="მაგ: თბილისი, ვაჟა-ფშაველას გამზ. 45, ბინა 12"
                        className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-text-primary">
                          ფაქტობრივი მისამართი (საცხოვრებელი ადგილი) <span className="text-red-500">*</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 text-xs text-text-muted cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isSameAddress}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setIsSameAddress(checked);
                              if (checked) {
                                setNewActualAddress(newLegalAddress);
                              }
                            }}
                            className="rounded border-border-subtle text-primary focus:ring-primary h-3.5 w-3.5 cursor-pointer"
                          />
                          <span>ემთხვევა იურიდიულს</span>
                        </label>
                      </div>
                      <input
                        type="text"
                        required
                        disabled={isSameAddress}
                        value={isSameAddress ? newLegalAddress : newActualAddress}
                        onChange={(e) => setNewActualAddress(e.target.value)}
                        placeholder={isSameAddress ? 'ემთხვევა იურიდიულ მისამართს' : 'მაგ: თბილისი, ჭავჭავაძის გამზ. 18'}
                        className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary disabled:bg-slate-50 disabled:text-text-muted"
                      />
                    </div>
                  </div>
                </div>

                {/* Step 3: Position & Department */}
                <div className="space-y-3 pt-2">
                  <div className="flex items-center gap-2 pb-1 border-b border-border-subtle">
                    <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                      3
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
                      პოზიცია &amp; დეპარტამენტი
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-primary mb-1">
                      საოპერაციო როლი &amp; დეპარტამენტი <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={newRole}
                      onChange={(e) => {
                        const selectedRole = e.target.value as any;
                        setNewRole(selectedRole);
                        const opt = HR_STAFF_ROLE_OPTIONS.find((o) => o.role === selectedRole);
                        if (opt) {
                          setNewDepartment(opt.department);
                        }
                      }}
                      className="w-full px-3 py-2.5 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary cursor-pointer font-medium text-text-primary shadow-2xs"
                    >
                      {HR_STAFF_ROLE_OPTIONS.map((opt) => (
                        <option key={opt.role} value={opt.role}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-text-muted mt-1">
                      განსაზღვრავს თანამშრომლის საოპერაციო დეპარტამენტს, სისტემურ უფლებებსა და სამუშაო პანელს.
                    </p>
                  </div>
                </div>

                {/* Step 4: Contact Person (Collapsible Dropdown Accordion) */}
                <div className="pt-2">
                  <div className="border border-border-subtle rounded-xl overflow-hidden bg-surface-bg/40">
                    <button
                      type="button"
                      onClick={() => setIsContactSectionOpen(!isContactSectionOpen)}
                      className="w-full px-4 py-3 bg-slate-50/80 hover:bg-slate-100 flex items-center justify-between transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-6 h-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                          <span className="material-symbols-outlined text-[16px]">contacts</span>
                        </div>
                        <div className="text-left">
                          <div className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                            <span>საკონტაქტო პირის ინფორმაცია</span>
                            <span className="text-[10px] font-normal text-text-muted bg-white border border-border-subtle px-1.5 py-0.2 rounded">
                              არასავალდებულო • ჩამოსაშლელი
                            </span>
                          </div>
                          <p className="text-[11px] text-text-muted">
                            საგანგებო კონტაქტი, ნათესავი ან ნდობით აღჭურვილი პირი
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-text-muted">
                        <span className="text-xs font-medium">
                          {isContactSectionOpen ? 'აკეცვა' : 'შევსება'}
                        </span>
                        <span
                          className={`material-symbols-outlined text-lg transition-transform duration-200 ${
                            isContactSectionOpen ? 'rotate-180 text-primary' : ''
                          }`}
                        >
                          expand_more
                        </span>
                      </div>
                    </button>

                    {isContactSectionOpen && (
                      <div className="p-4 space-y-3 bg-white border-t border-border-subtle animate-in fade-in slide-in-from-top-2 duration-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-text-primary mb-1">სახელი</label>
                            <input
                              type="text"
                              value={contactFirstName}
                              onChange={(e) => setContactFirstName(e.target.value)}
                              placeholder="მაგ: ანა"
                              className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-text-primary mb-1">გვარი</label>
                            <input
                              type="text"
                              value={contactLastName}
                              onChange={(e) => setContactLastName(e.target.value)}
                              placeholder="მაგ: მახარაძე"
                              className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-text-primary mb-1">
                              ტელეფონის ნომერი
                            </label>
                            <input
                              type="tel"
                              value={contactPhone}
                              onChange={(e) => setContactPhone(e.target.value)}
                              placeholder="+995 599 00 00 00"
                              className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm font-mono focus:outline-none focus:border-primary"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-text-primary mb-1">ელფოსტა</label>
                            <input
                              type="email"
                              value={contactEmail}
                              onChange={(e) => setContactEmail(e.target.value)}
                              placeholder="contact@mail.ge"
                              className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm font-mono focus:outline-none focus:border-primary"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-text-primary mb-1">მისამართი</label>
                            <input
                              type="text"
                              value={contactAddress}
                              onChange={(e) => setContactAddress(e.target.value)}
                              placeholder="მაგ: ქ. თბილისი, პეკინის ქ. 12"
                              className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-text-primary mb-1">
                              კავშირის ტიპი / სტატუსი
                            </label>
                            <select
                              value={contactRelationType}
                              onChange={(e) => setContactRelationType(e.target.value)}
                              className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary cursor-pointer text-text-primary"
                            >
                              <option value="EMERGENCY">საგანგებო კონტაქტი (Emergency Contact)</option>
                              <option value="FAMILY">ოჯახის წევრი / ნათესავი (Family Member)</option>
                              <option value="REPRESENTATIVE">ნდობით აღჭურვილი პირი / წარმომადგენელი (Representative)</option>
                              <option value="GUARANTOR">თავდები / გარანტი (Guarantor)</option>
                              <option value="OTHER">სხვა (Other)</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* HR Approval & Credentials Notice Box */}
                <div className="p-3 bg-slate-50 rounded-lg border border-border-subtle text-xs space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="text-text-muted">ლოგინი &amp; ერთჯერადი პაროლი:</span>
                    <span className="font-semibold text-primary">დასტურდება ადმინის მიერ</span>
                  </div>
                  <div className="text-[11px] text-text-muted">
                    HR რეგისტრაციის შემდეგ ადმინისტრატორი მიანიჭებს თანამშრომელს კონკრეტულ გვერდებზე წვდომას და გაუგზავნის ერთჯერად პაროლს ელფოსტაზე.
                  </div>
                </div>

                {/* Modal Actions */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-border-subtle">
                  <button
                    type="button"
                    onClick={() => setIsRegisterModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-border-subtle text-text-muted hover:bg-slate-100 text-body-sm font-medium cursor-pointer"
                  >
                    გაუქმება
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 rounded-lg bg-primary hover:bg-[#0A37CA] text-white font-semibold text-body-sm shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting && (
                      <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    )}
                    <span>თანამშრომლის რეგისტრაცია</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
