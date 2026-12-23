'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authService, opsBackendService } from '@/services';
import HrSidebar, { HrSidebarViewType } from '@/components/hr/HrSidebar';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';
import MonitoringReadOnlyAlert from '@/components/MonitoringReadOnlyAlert';
import StaffNotificationBell from '@/components/chat/StaffNotificationBell';
import DebitinfoLogo from '@/components/DebitinfoLogo';
import HrEmployeeModal, { HrModalTab } from '@/components/hr/HrEmployeeModal';
import HrDocumentsChecklistUpload from '@/components/hr/HrDocumentsChecklistUpload';
import { HrStaffAvatar, HrPhotoUploadControl } from '@/components/hr/HrStaffAvatar';
import {
  HrEmploymentStatusCode,
  HrGenderCode,
  HrUploadedDocumentItem,
  GENDER_LABELS_KA,
  resolveGenderLabel,
  ROLE_TITLES_KA,
  resolveDepartmentLabel,
  resolveHrStatusMeta,
  getStaffQuotas,
  exportStaffToExcel,
  formatHrDate,
} from '@/components/hr/hrStaffHelpers';

const HR_STAFF_ROLE_OPTIONS = [
  {
    role: 'FIELD_OFFICER' as const,
    department: 'ვიზიტორი',
    label: 'ვიზიტორი',
  },
  {
    role: 'ANALYST' as const,
    department: 'ანალიტიკოსი',
    label: 'ანალიტიკოსი',
  },
  {
    role: 'OPERATOR' as const,
    department: 'კრედიტ მენეჯერი',
    label: 'კრედიტ მენეჯერი',
  },
  {
    role: 'LEGAL' as const,
    department: 'იურისტი',
    label: 'იურისტი',
  },
  {
    role: 'ACCOUNTANT' as const,
    department: 'მთავარი ბუღალტერი',
    label: 'მთავარი ბუღალტერი',
  },
  {
    role: 'CONTENT_MANAGER' as const,
    department: 'კონტენტ მენეჯერი',
    label: 'კონტენტ მენეჯერი',
  },
];

export default function HrPage() {
  const router = useRouter();
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authorized, setAuthorized] = useState(false);

  // Live Staff & Selection / Pagination / Card Modal State (CRM-standardized format)
  const [staffList, setStaffList] = useState<any[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [modalStaff, setModalStaff] = useState<any | null>(null);
  const [modalInitialTab, setModalInitialTab] = useState<HrModalTab>('overview');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isStatusDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        statusDropdownRef.current &&
        !statusDropdownRef.current.contains(e.target as Node)
      ) {
        setIsStatusDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsStatusDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isStatusDropdownOpen]);

  // Detailed Table Filters (matching Analyst registry pattern, scoped to HR table fields)
  const [isHrFilterPanelOpen, setIsHrFilterPanelOpen] = useState(false);
  const [hfFullName, setHfFullName] = useState('');
  const [hfPersonalId, setHfPersonalId] = useState('');
  const [hfEmail, setHfEmail] = useState('');
  const [hfPhone, setHfPhone] = useState('');
  const [hfRole, setHfRole] = useState('ALL');
  const [hfDepartment, setHfDepartment] = useState('ALL');
  const [hfEmploymentStatus, setHfEmploymentStatus] = useState('ALL');
  const [hfQuotaStatus, setHfQuotaStatus] = useState('ALL');
  const [hfGender, setHfGender] = useState('ALL');
  const [hfLegalAddress, setHfLegalAddress] = useState('');
  const [hfActualAddress, setHfActualAddress] = useState('');
  const [hfJoinedFrom, setHfJoinedFrom] = useState('');
  const [hfJoinedTo, setHfJoinedTo] = useState('');

  const resetHrFilters = () => {
    setSearchQuery('');
    setDeptFilter('ALL');
    setHfFullName('');
    setHfPersonalId('');
    setHfEmail('');
    setHfPhone('');
    setHfRole('ALL');
    setHfDepartment('ALL');
    setHfEmploymentStatus('ALL');
    setHfQuotaStatus('ALL');
    setHfGender('ALL');
    setHfLegalAddress('');
    setHfActualAddress('');
    setHfJoinedFrom('');
    setHfJoinedTo('');
  };

  const activeHrFiltersCount = useMemo(() => {
    let count = 0;
    if (hfFullName.trim()) count++;
    if (hfPersonalId.trim()) count++;
    if (hfEmail.trim()) count++;
    if (hfPhone.trim()) count++;
    if (hfRole !== 'ALL') count++;
    if (hfDepartment !== 'ALL') count++;
    if (hfEmploymentStatus !== 'ALL') count++;
    if (hfQuotaStatus !== 'ALL') count++;
    if (hfGender !== 'ALL') count++;
    if (hfLegalAddress.trim()) count++;
    if (hfActualAddress.trim()) count++;
    if (hfJoinedFrom) count++;
    if (hfJoinedTo) count++;
    return count;
  }, [
    hfFullName,
    hfPersonalId,
    hfEmail,
    hfPhone,
    hfRole,
    hfDepartment,
    hfEmploymentStatus,
    hfQuotaStatus,
    hfGender,
    hfLegalAddress,
    hfActualAddress,
    hfJoinedFrom,
    hfJoinedTo,
  ]);

  const availableDepartments = useMemo(() => {
    const set = new Set<string>();
    staffList.forEach((s) => {
      const dept = resolveDepartmentLabel(s.staffProfile?.department || s.department, s.role);
      if (dept) set.add(dept);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ka'));
  }, [staffList]);

  // Modals & Collapsible Sidebar State
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // New staff form state (matches multi-step HR modal design + gender & document uploads)
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newGender, setNewGender] = useState<HrGenderCode>('MALE');
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [newPersonalId, setNewPersonalId] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+995 599 ');
  const [newRole, setNewRole] = useState<'ANALYST' | 'OPERATOR' | 'FIELD_OFFICER' | 'LEGAL' | 'ACCOUNTANT' | 'CONTENT_MANAGER'>('FIELD_OFFICER');
  const [newDepartment, setNewDepartment] = useState('ვიზიტორი');
  const [newLegalAddress, setNewLegalAddress] = useState('');
  const [newActualAddress, setNewActualAddress] = useState('');
  const [isSameAddress, setIsSameAddress] = useState(true);
  const [newDocuments, setNewDocuments] = useState<HrUploadedDocumentItem[]>([]);
  const [isDocumentsSectionOpen, setIsDocumentsSectionOpen] = useState(false);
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
      const list = data || [];
      setStaffList(list);
      const validSet = new Set(list.map((s: any) => s.id));
      setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
      setModalStaff((prev: any) => {
        if (!prev) return null;
        return list.find((s: any) => s.id === prev.id) || null;
      });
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
        gender: newGender,
        photoUrl: newPhotoUrl || undefined,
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
        documents: newDocuments,
      });

      setActionSuccessMessage(
        res?.message ||
          `თანამშრომელი ${newFirstName} ${newLastName} დარეგისტრირდა HR რეესტრში და გადაეცა ადმინისტრატორს გვერდებზე წვდომის დასადასტურებლად.`,
      );
      setIsRegisterModalOpen(false);
      setNewFirstName('');
      setNewLastName('');
      setNewGender('MALE');
      setNewPhotoUrl('');
      setNewPersonalId('');
      setNewEmail('');
      setNewPhone('+995 599 ');
      setNewLegalAddress('');
      setNewActualAddress('');
      setIsSameAddress(true);
      setNewDocuments([]);
      setIsDocumentsSectionOpen(false);
      setNewRole('FIELD_OFFICER');
      setNewDepartment('ვიზიტორი');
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
    nextStatus: HrEmploymentStatusCode,
    reason?: string,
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
        reason: reason?.trim() || undefined,
      });
      setActionSuccessMessage(res?.message || 'თანამშრომლის დასაქმების სტატუსი განახლდა!');
      setTimeout(() => setActionSuccessMessage(null), 6000);
      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'სტატუსის განახლება ვერ მოხერხდა');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Filtered staff list
  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      if (deptFilter === 'PENDING') {
        if (s.status !== 'PENDING_ADMIN_APPROVAL') return false;
      } else if (deptFilter === 'TERMINATED') {
        if (s.employmentStatus !== 'TERMINATED') return false;
      } else if (deptFilter === 'ON_LEAVE' || deptFilter === 'MATERNITY_LEAVE' || deptFilter === 'SICK_LEAVE') {
        if (s.employmentStatus !== deptFilter) return false;
      } else if (deptFilter !== 'ALL' && s.role !== deptFilter) {
        return false;
      }

      if (hfRole !== 'ALL' && s.role !== hfRole) return false;

      const deptVal = resolveDepartmentLabel(s.staffProfile?.department || s.department, s.role);
      if (hfDepartment !== 'ALL' && deptVal !== hfDepartment) return false;

      const genderVal = s.gender || s.staffProfile?.gender || '';
      if (hfGender !== 'ALL' && genderVal !== hfGender) return false;

      if (hfEmploymentStatus !== 'ALL') {
        if (hfEmploymentStatus === 'PENDING_ADMIN_APPROVAL') {
          if (s.status !== 'PENDING_ADMIN_APPROVAL') return false;
        } else if (hfEmploymentStatus === 'ACTIVE') {
          if (
            s.status === 'PENDING_ADMIN_APPROVAL' ||
            (s.employmentStatus && s.employmentStatus !== 'ACTIVE')
          ) {
            return false;
          }
        } else {
          if (s.employmentStatus !== hfEmploymentStatus) return false;
        }
      }

      const fullNameVal = (
        s.staffProfile?.fullName ||
        s.fullName ||
        `${s.firstName || ''} ${s.lastName || ''}`.trim() ||
        ''
      ).toLowerCase();
      if (hfFullName.trim() && !fullNameVal.includes(hfFullName.trim().toLowerCase())) {
        return false;
      }

      const pinVal = (s.personalId || '').toLowerCase();
      if (hfPersonalId.trim() && !pinVal.includes(hfPersonalId.trim().toLowerCase())) {
        return false;
      }

      const emailVal = (s.email || '').toLowerCase();
      if (hfEmail.trim() && !emailVal.includes(hfEmail.trim().toLowerCase())) {
        return false;
      }

      const phoneVal = (s.phone || '').toLowerCase();
      if (hfPhone.trim() && !phoneVal.includes(hfPhone.trim().toLowerCase())) {
        return false;
      }

      const legalAddrVal = (
        s.legalAddress ||
        s.staffProfile?.legalAddress ||
        ''
      ).toLowerCase();
      if (hfLegalAddress.trim() && !legalAddrVal.includes(hfLegalAddress.trim().toLowerCase())) {
        return false;
      }

      const actualAddrVal = (
        s.actualAddress ||
        s.staffProfile?.actualAddress ||
        ''
      ).toLowerCase();
      if (hfActualAddress.trim() && !actualAddrVal.includes(hfActualAddress.trim().toLowerCase())) {
        return false;
      }

      if (hfQuotaStatus !== 'ALL') {
        const quotas = getStaffQuotas(s.recommendations || []);
        if (hfQuotaStatus === 'CRITICAL' && !quotas.criticalTriggered) return false;
        if (hfQuotaStatus === 'WARNING' && !quotas.warningTriggered) return false;
        if (hfQuotaStatus === 'BONUS' && !quotas.positiveTriggered) return false;
        if (hfQuotaStatus === 'NEUTRAL' && !quotas.neutralTriggered) return false;
        if (hfQuotaStatus === 'HAS_ANY' && quotas.total === 0) return false;
      }

      if (hfJoinedFrom || hfJoinedTo) {
        const rawDate = s.joinedDate || s.staffProfile?.joinedDate || s.createdAt;
        if (!rawDate) return false;
        const d = new Date(rawDate);
        if (Number.isNaN(d.getTime())) return false;
        if (hfJoinedFrom) {
          const fromDate = new Date(`${hfJoinedFrom}T00:00:00`);
          if (d < fromDate) return false;
        }
        if (hfJoinedTo) {
          const toDate = new Date(`${hfJoinedTo}T23:59:59`);
          if (d > toDate) return false;
        }
      }

      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        fullNameVal.includes(q) ||
        emailVal.includes(q) ||
        pinVal.includes(q) ||
        phoneVal.includes(q) ||
        deptVal.toLowerCase().includes(q)
      );
    });
  }, [
    staffList,
    deptFilter,
    searchQuery,
    hfFullName,
    hfPersonalId,
    hfEmail,
    hfPhone,
    hfRole,
    hfDepartment,
    hfEmploymentStatus,
    hfQuotaStatus,
    hfGender,
    hfLegalAddress,
    hfActualAddress,
    hfJoinedFrom,
    hfJoinedTo,
  ]);

  // Selection, Pagination & Excel Export (CRM-standardized pattern)
  useEffect(() => {
    setCurrentPage(1);
  }, [
    deptFilter,
    searchQuery,
    hfFullName,
    hfPersonalId,
    hfEmail,
    hfPhone,
    hfRole,
    hfDepartment,
    hfEmploymentStatus,
    hfQuotaStatus,
    hfGender,
    hfLegalAddress,
    hfActualAddress,
    hfJoinedFrom,
    hfJoinedTo,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / pageSize));
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const paginatedStaff = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredStaff.slice(start, start + pageSize);
  }, [filteredStaff, currentPage, pageSize]);

  const selectedList = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const set = new Set(selectedIds);
    return filteredStaff.filter((s) => set.has(s.id));
  }, [filteredStaff, selectedIds]);

  const allFilteredSelected =
    filteredStaff.length > 0 && filteredStaff.every((s) => selectedIds.includes(s.id));

  const toggleSelectAllFiltered = () => {
    const ids = filteredStaff.map((s) => s.id);
    setSelectedIds((prev) => {
      const allIn = ids.length > 0 && ids.every((id) => prev.includes(id));
      if (allIn) {
        const drop = new Set(ids);
        return prev.filter((id) => !drop.has(id));
      }
      return Array.from(new Set([...prev, ...ids]));
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const clearSelection = () => setSelectedIds([]);

  const openModalWithTab = (staff: any, tab: HrModalTab) => {
    setModalInitialTab(tab);
    setModalStaff(staff);
  };

  const exportHrToExcel = (targetList: any[], customName?: string) => {
    exportStaffToExcel(targetList, {
      mode: 'hr',
      customFileName: customName,
    });
  };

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

  if (!authorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-bg" suppressHydrationWarning>
        <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" suppressHydrationWarning />
      </div>
    );
  }

  return (
    <div className="h-full text-text-primary bg-surface-bg flex flex-col font-body-md text-body-md antialiased overflow-hidden">
      <div>
        {/* TOP APP BAR */}
        <header className="docked full-width top-0 sticky z-40 border-b border-border-subtle shadow-sm flex justify-between items-center w-full px-space-lg h-16 bg-surface-container-lowest">
          <div className="flex items-center gap-space-lg">
            <Link href="/" className="flex items-center group cursor-pointer">
              <DebitinfoLogo size="md" />
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-label-sm font-label-sm bg-indigo-50 text-indigo-800 border border-indigo-200 ml-3 font-semibold">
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

            <StaffNotificationBell />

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
            <MonitoringReadOnlyAlert />
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-border-subtle">
              <div>
                <h1 className="text-headline-lg font-headline-lg text-text-primary font-bold">
                  თანამშრომელთა მენეჯმენტი და პერსონალის დოსიე
                </h1>
              </div>
              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setIsHrFilterPanelOpen(!isHrFilterPanelOpen)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer shadow-2xs ${
                    isHrFilterPanelOpen || activeHrFiltersCount > 0
                      ? 'bg-blue-50 border-primary text-primary'
                      : 'bg-surface-card border-border-subtle text-text-primary hover:bg-slate-50'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">tune</span>
                  <span>ფილტრები</span>
                  {activeHrFiltersCount > 0 && (
                    <span className="w-5 h-5 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
                      {activeHrFiltersCount}
                    </span>
                  )}
                </button>

                {activeHrFiltersCount > 0 && (
                  <button
                    type="button"
                    onClick={resetHrFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition cursor-pointer"
                    title="ყველა ფილტრის გასუფთავება"
                  >
                    <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                    <span>გასუფთავება</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={loadStaffData}
                  disabled={loadingStaff}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface-card border border-border-subtle rounded-lg text-xs font-semibold text-text-primary hover:bg-slate-50 cursor-pointer disabled:opacity-50 shadow-2xs"
                >
                  <span className={`material-symbols-outlined text-[16px] ${loadingStaff ? 'animate-spin' : ''}`}>
                    autorenew
                  </span>
                  <span>განახლება</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    exportHrToExcel(selectedList.length > 0 ? selectedList : filteredStaff)
                  }
                  disabled={filteredStaff.length === 0}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50"
                  title={
                    selectedList.length > 0
                      ? `მონიშნული ${selectedList.length} თანამშრომლის ექსპორტი Excel (.xlsx) ფორმატში`
                      : 'გაფილტრული რეესტრის ექსპორტი Excel (.xlsx) ფორმატში'
                  }
                >
                  <span className="material-symbols-outlined text-[16px]">file_download</span>
                  <span>
                    {selectedList.length > 0
                      ? `Excel ექსპორტი (მონიშნული: ${selectedList.length})`
                      : 'Excel ექსპორტი (.xlsx)'}
                  </span>
                </button>
              </div>
            </div>

            {/* EXPANDABLE DETAILED STAFF FILTER PANEL (Matching Analyst Registry Pattern) */}
            {isHrFilterPanelOpen && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4 animate-fadeIn">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-[18px]">filter_list</span>
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      დეტალური ფილტრაცია (თანამშრომელთა ცხრილისა და დოსიეს ველები)
                    </span>
                  </div>
                  {(activeHrFiltersCount > 0 || deptFilter !== 'ALL' || searchQuery.trim()) && (
                    <button
                      type="button"
                      onClick={resetHrFilters}
                      className="text-xs text-rose-600 hover:text-rose-800 font-semibold cursor-pointer flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[14px]">refresh</span>
                      ყველას გასუფთავება
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                  {/* 1. სახელი და გვარი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">თანამშრომლის სახელი / გვარი:</label>
                    <input
                      type="text"
                      value={hfFullName}
                      onChange={(e) => setHfFullName(e.target.value)}
                      placeholder="მაგ: ნინო კალანდაძე"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    />
                  </div>

                  {/* 2. პირადი ნომერი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">პირადი ნომერი (11-ნიშნა):</label>
                    <input
                      type="text"
                      value={hfPersonalId}
                      onChange={(e) => setHfPersonalId(e.target.value)}
                      placeholder="მაგ: 01016055443"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary font-mono"
                    />
                  </div>

                  {/* 3. ტელეფონი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">ტელეფონის ნომერი:</label>
                    <input
                      type="text"
                      value={hfPhone}
                      onChange={(e) => setHfPhone(e.target.value)}
                      placeholder="მაგ: +995 599..."
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary font-mono"
                    />
                  </div>

                  {/* 4. ელ-ფოსტა */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">სამსახურებრივი ელ-ფოსტა:</label>
                    <input
                      type="text"
                      value={hfEmail}
                      onChange={(e) => setHfEmail(e.target.value)}
                      placeholder="მაგ: name@debitinfo.ge"
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    />
                  </div>

                  {/* 5. პოზიცია / როლი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">პოზიცია / სისტემური როლი:</label>
                    <select
                      value={hfRole}
                      onChange={(e) => setHfRole(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    >
                      <option value="ALL">ყველა პოზიცია</option>
                      <option value="ANALYST">ანალიტიკოსი</option>
                      <option value="LEGAL">იურისტი</option>
                      <option value="OPERATOR">კრედიტ მენეჯერი</option>
                      <option value="FIELD_OFFICER">ვიზიტორი</option>
                      <option value="ACCOUNTANT">მთავარი ბუღალტერი</option>
                      <option value="CONTENT_MANAGER">კონტენტ მენეჯერი (CMS)</option>
                    </select>
                  </div>

                  {/* 6. დეპარტამენტი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">დეპარტამენტი:</label>
                    <select
                      value={hfDepartment}
                      onChange={(e) => setHfDepartment(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    >
                      <option value="ALL">ყველა დეპარტამენტი</option>
                      {availableDepartments.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 7. დასაქმების სტატუსი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">დასაქმების სტატუსი:</label>
                    <select
                      value={hfEmploymentStatus}
                      onChange={(e) => setHfEmploymentStatus(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    >
                      <option value="ALL">ყველა სტატუსი</option>
                      <option value="ACTIVE">აქტიური (მომუშავე)</option>
                      <option value="PENDING_ADMIN_APPROVAL">ადმინის დადასტურების მოლოდინში</option>
                      <option value="ON_LEAVE">შვებულებაში</option>
                      <option value="MATERNITY_LEAVE">დეკრეტი (დეკრეტული შვებულება)</option>
                      <option value="SICK_LEAVE">ბიულეტინი (დროებითი შრომისუუნარობა)</option>
                      <option value="TERMINATED">გაშვებული (Terminated)</option>
                    </select>
                  </div>

                  {/* 8. HR შეფასება / კვოტა */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">შეფასება &amp; კვოტის სტატუსი:</label>
                    <select
                      value={hfQuotaStatus}
                      onChange={(e) => setHfQuotaStatus(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    >
                      <option value="ALL">ყველა</option>
                      <option value="CRITICAL">კრიტიკული ზღვარი (≥3)</option>
                      <option value="WARNING">შენიშვნის ზღვარი (≥5)</option>
                      <option value="BONUS">წარდგენილია ბონუსზე (≥10)</option>
                      <option value="NEUTRAL">10 საშუალო შეფასება</option>
                      <option value="HAS_ANY">აქვს ანალიტიკოსის შეფასება</option>
                    </select>
                  </div>

                  {/* 9. იურიდიული მისამართი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">იურიდიული მისამართი:</label>
                    <input
                      type="text"
                      value={hfLegalAddress}
                      onChange={(e) => setHfLegalAddress(e.target.value)}
                      placeholder="მაგ: რუსთაველის გამზ."
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    />
                  </div>

                  {/* 10. ფაქტობრივი მისამართი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">ფაქტობრივი მისამართი:</label>
                    <input
                      type="text"
                      value={hfActualAddress}
                      onChange={(e) => setHfActualAddress(e.target.value)}
                      placeholder="მაგ: ფალიაშვილის ქ."
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    />
                  </div>

                  {/* 11. სქესი */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">სქესი:</label>
                    <select
                      value={hfGender}
                      onChange={(e) => setHfGender(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                    >
                      <option value="ALL">ყველა</option>
                      <option value="MALE">{GENDER_LABELS_KA.MALE}</option>
                      <option value="FEMALE">{GENDER_LABELS_KA.FEMALE}</option>
                    </select>
                  </div>

                  {/* 12. მიღების თარიღი (დან - მდე) */}
                  <div>
                    <label className="block text-slate-600 font-semibold mb-1">სისტემაში დამატების თარიღი (დან - მდე):</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={hfJoinedFrom}
                        onChange={(e) => setHfJoinedFrom(e.target.value)}
                        className="w-1/2 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary font-mono"
                      />
                      <span className="text-slate-400">-</span>
                      <input
                        type="date"
                        value={hfJoinedTo}
                        onChange={(e) => setHfJoinedTo(e.target.value)}
                        className="w-1/2 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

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

            {/* FULL-WIDTH STANDARDIZED EMPLOYEE REGISTRY (CRM Work Queue Format) */}
            <section className="bg-surface-card border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
              {/* Department Tabs + Grouped Statuses Dropdown */}
              {(() => {
                const roleTabs = [
                  { key: 'ALL', label: `ყველა (${staffList.length})` },
                  { key: 'ANALYST', label: `ანალიტიკოსები (${staffList.filter((s) => s.role === 'ANALYST').length})` },
                  { key: 'LEGAL', label: `იურისტები (${staffList.filter((s) => s.role === 'LEGAL').length})` },
                  { key: 'OPERATOR', label: `კრედიტ მენეჯერები (${staffList.filter((s) => s.role === 'OPERATOR').length})` },
                  { key: 'FIELD_OFFICER', label: `ვიზიტორები (${staffList.filter((s) => s.role === 'FIELD_OFFICER').length})` },
                  { key: 'ACCOUNTANT', label: `ბუღალტერი (${staffList.filter((s) => s.role === 'ACCOUNTANT').length})` },
                  { key: 'CONTENT_MANAGER', label: `კონტენტ მენეჯერი (${staffList.filter((s) => s.role === 'CONTENT_MANAGER').length})` },
                ];
                const statusOptions = [
                  { key: 'PENDING', icon: '⏳', title: 'მოლოდინში', count: staffList.filter((s) => s.status === 'PENDING_ADMIN_APPROVAL').length },
                  { key: 'ON_LEAVE', icon: '🏖️', title: 'შვებულება', count: staffList.filter((s) => s.employmentStatus === 'ON_LEAVE').length },
                  { key: 'MATERNITY_LEAVE', icon: '🤱', title: 'დეკრეტი', count: staffList.filter((s) => s.employmentStatus === 'MATERNITY_LEAVE').length },
                  { key: 'SICK_LEAVE', icon: '🩺', title: 'ბიულეტინი', count: staffList.filter((s) => s.employmentStatus === 'SICK_LEAVE').length },
                  { key: 'TERMINATED', icon: '🚫', title: 'გაშვებული', count: staffList.filter((s) => s.employmentStatus === 'TERMINATED').length },
                ];
                const activeStatusOpt = statusOptions.find((o) => o.key === deptFilter);
                const statusTotalCount = statusOptions.reduce((sum, o) => sum + o.count, 0);

                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-subtle">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {roleTabs.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => {
                            setDeptFilter(tab.key);
                            setIsStatusDropdownOpen(false);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                            deptFilter === tab.key
                              ? 'bg-primary text-on-primary shadow-2xs'
                              : 'text-text-muted hover:bg-slate-100 hover:text-text-primary'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}

                      {/* Grouped Employment & Approval Statuses Dropdown */}
                      <div className="relative shrink-0" ref={statusDropdownRef}>
                        <button
                          type="button"
                          onClick={() => setIsStatusDropdownOpen((prev) => !prev)}
                          aria-expanded={isStatusDropdownOpen}
                          aria-haspopup="listbox"
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            activeStatusOpt
                              ? 'bg-primary text-on-primary border-primary shadow-2xs'
                              : 'bg-slate-50/90 text-text-secondary border-slate-200 hover:bg-slate-100 hover:text-text-primary'
                          }`}
                        >
                          <span>
                            {activeStatusOpt
                              ? `${activeStatusOpt.icon} ${activeStatusOpt.title} (${activeStatusOpt.count})`
                              : `სტატუსები (${statusTotalCount})`}
                          </span>
                          <span className="material-symbols-outlined text-[16px]">
                            {isStatusDropdownOpen ? 'expand_less' : 'expand_more'}
                          </span>
                        </button>

                        {isStatusDropdownOpen && (
                          <div
                            role="listbox"
                            className="absolute left-0 sm:right-0 sm:left-auto mt-1.5 w-60 bg-white rounded-xl border border-slate-200 shadow-xl py-1.5 z-40 animate-fadeIn"
                          >
                            {statusOptions.map((opt) => {
                              const isSelected = deptFilter === opt.key;
                              return (
                                <button
                                  key={opt.key}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onClick={() => {
                                    setDeptFilter(isSelected ? 'ALL' : opt.key);
                                    setIsStatusDropdownOpen(false);
                                  }}
                                  className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                                    isSelected
                                      ? 'bg-blue-50 text-primary font-bold'
                                      : 'text-slate-700 hover:bg-slate-50 font-medium'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-2">
                                    <span>{opt.icon}</span>
                                    <span>{opt.title}</span>
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full font-mono text-[11px] ${
                                      isSelected
                                        ? 'bg-primary text-white'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {opt.count}
                                  </span>
                                </button>
                              );
                            })}

                            {activeStatusOpt && (
                              <div className="mt-1 pt-1 border-t border-slate-100 px-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeptFilter('ALL');
                                    setIsStatusDropdownOpen(false);
                                  }}
                                  className="w-full px-2 py-1.5 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-800 text-center transition cursor-pointer"
                                >
                                  ყველა თანამშრომელზე დაბრუნება
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Active Selection Action Banner (Identical to CRM Work Registry) */}
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-blue-50/90 border border-blue-200 text-blue-950 text-xs font-medium animate-fadeIn">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="material-symbols-outlined text-[18px] text-primary">check_circle</span>
                    <span>
                      მონიშნულია <strong className="font-mono">{selectedList.length}</strong> ჩანაწერი — სულ {filteredStaff.length}-დან
                    </span>

                    {selectedIds.length === 1 && selectedList.length === 1 && (() => {
                      const sel = selectedList[0];
                      const selMeta = resolveHrStatusMeta(sel);
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 pl-2.5 border-l border-blue-200/90">
                          <span
                            className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-white border border-blue-200 font-mono font-bold text-primary text-[11px]"
                            title="პირადი ნომერი"
                          >
                            {sel.personalId}
                          </span>

                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${selMeta.badgeClass}`}
                            title="დასაქმების სტატუსი"
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${selMeta.dotClass}`} />
                            {selMeta.shortLabel}
                          </span>

                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-white border-blue-200 text-slate-700 font-mono">
                            • წვდომა: {(sel.allowedPages || []).length} გვერდი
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
                        ყველას მონიშვნა ({filteredStaff.length})
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={clearSelection}
                      className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-600 font-bold text-[11px] transition cursor-pointer"
                    >
                      მონიშვნის მოხსნა
                    </button>

                    {/* Single Action Button opening full Staff Dossier Card Modal */}
                    {selectedIds.length === 1 && selectedList.length === 1 && (
                      <button
                        type="button"
                        onClick={() => openModalWithTab(selectedList[0], 'overview')}
                        className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-[#0A37CA] text-white font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[15px]">badge</span>
                        <span>თანამშრომლის დოსიეს გახსნა</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => exportHrToExcel(selectedList)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">download</span>
                      <span>მონიშნულის ექსპორტი ({selectedList.length})</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Summary Row (Matching CRM Registry) */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-text-muted px-1">
                <div className="flex items-center gap-2">
                  <span>
                    ნაჩვენებია <strong className="text-text-primary">{paginatedStaff.length}</strong> ჩანაწერი {filteredStaff.length}-დან
                  </span>
                  {activeHrFiltersCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-primary text-[11px] font-semibold">
                      ფილტრი აქტიურია ({activeHrFiltersCount})
                    </span>
                  )}
                  <span className="hidden md:inline text-[11px] text-text-muted/80">
                    • ჩანაწერის მონიშვნისას გამოჩნდება მოქმედებები • ორმაგი კლიკით იხსნება დოსიეს ბარათი
                  </span>
                </div>
                <span className="font-mono text-[11px]">
                  სულ შტატი: <strong className="text-text-primary">{staffList.length}</strong>
                </span>
              </div>

              {/* Standardized Table with Left Checkboxes */}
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
                      <th className="py-3 px-4">პირადი ნომერი (პ/ნ)</th>
                      <th className="py-3 px-4">თანამშრომელი</th>
                      <th className="py-3 px-4">პოზიცია &amp; დეპარტამენტი</th>
                      <th className="py-3 px-4">ტელეფონი</th>
                      <th className="py-3 px-4">ელ-ფოსტა</th>
                      <th className="py-3 px-4">დასაქმების სტატუსი</th>
                      <th className="py-3 px-4">დამატების თარიღი</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle bg-white text-text-primary">
                    {loadingStaff && (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-text-muted">
                          <span className="material-symbols-outlined text-2xl animate-spin text-primary block mx-auto mb-2">
                            sync
                          </span>
                          თანამშრომელთა რეესტრი იტვირთება...
                        </td>
                      </tr>
                    )}

                    {!loadingStaff && paginatedStaff.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-text-muted">
                          <span className="material-symbols-outlined text-3xl text-slate-300 block mx-auto mb-2">
                            person_off
                          </span>
                          მითითებული ფილტრებით თანამშრომლები არ მოიძებნა
                        </td>
                      </tr>
                    )}

                    {!loadingStaff &&
                      paginatedStaff.map((staff) => {
                        const isSelected = selectedIds.includes(staff.id);
                        const name = staff.staffProfile?.fullName || staff.fullName || staff.email;
                        const quotas = getStaffQuotas(staff.recommendations || []);
                        const statusMeta = resolveHrStatusMeta(staff);

                        return (
                          <tr
                            key={staff.id}
                            onClick={() => toggleSelect(staff.id)}
                            onDoubleClick={() => openModalWithTab(staff, 'overview')}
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
                                onChange={() => toggleSelect(staff.id)}
                                className="size-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer"
                              />
                            </td>

                            <td className="py-3 px-4 font-mono font-bold text-text-primary text-[13px]">
                              {staff.personalId}
                            </td>

                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <HrStaffAvatar
                                  photoUrl={staff.photoUrl || staff.staffProfile?.photoUrl}
                                  name={name}
                                  size="sm"
                                  rounded="full"
                                />
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-text-primary">{name}</span>
                                    {(staff.gender || staff.staffProfile?.gender) && (
                                      <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                        {resolveGenderLabel(staff.gender || staff.staffProfile?.gender)}
                                      </span>
                                    )}
                                    {Array.isArray(staff.documents) && staff.documents.length > 0 && (
                                      <span className="px-1.5 py-0.2 rounded bg-blue-50 text-primary border border-blue-100 text-[10px] font-semibold font-mono">
                                        📎 {staff.documents.length}
                                      </span>
                                    )}
                                    {quotas.criticalTriggered && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                                        {quotas.critical} კრიტ.
                                      </span>
                                    )}
                                    {quotas.warningTriggered && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                        {quotas.warning} შენ.
                                      </span>
                                    )}
                                    {quotas.positiveTriggered && (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                        ბონუსი ({quotas.positive})
                                      </span>
                                    )}
                                    {quotas.total > 0 && !quotas.criticalTriggered && !quotas.warningTriggered && !quotas.positiveTriggered && (
                                      <span className="text-[10px] text-slate-500 font-medium">
                                        • {quotas.total} შეფასება
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <div className="flex flex-col">
                                <span className="font-semibold text-text-primary">
                                  {ROLE_TITLES_KA[staff.role] || staff.role}
                                </span>
                                <span className="text-text-muted text-[11px]">
                                  {resolveDepartmentLabel(staff.staffProfile?.department || staff.department, staff.role)}
                                </span>
                              </div>
                            </td>

                            <td className="py-3 px-4 font-mono text-slate-700">
                              <span className="inline-flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[14px] text-slate-400">
                                  call
                                </span>
                                {staff.phone || '—'}
                              </span>
                            </td>

                            <td className="py-3 px-4 text-slate-600">
                              <span className="inline-flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[14px] text-slate-400">
                                  mail
                                </span>
                                {staff.email}
                              </span>
                            </td>

                            <td className="py-3 px-4">
                              <div className="flex flex-col gap-1 items-start">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.badgeClass}`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                                  {statusMeta.shortLabel}
                                </span>
                                <span className="text-[10px] text-text-muted">
                                  {staff.status === 'ACTIVE'
                                    ? `წვდომა: ${(staff.allowedPages || []).length} გვერდი`
                                    : staff.status === 'PENDING_ADMIN_APPROVAL'
                                    ? 'ელოდება ადმინს'
                                    : 'წვდომა შეწყვეტილია'}
                                </span>
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 font-mono text-[11px] font-semibold">
                                <span className="material-symbols-outlined text-[13px] text-primary">
                                  calendar_today
                                </span>
                                {formatHrDate(staff.joinedDate || staff.staffProfile?.joinedDate || staff.createdAt)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer (CRM Standardized) */}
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
                    className="px-3 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold text-text-primary cursor-pointer"
                  >
                    წინა
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-border-subtle bg-white hover:bg-slate-50 disabled:opacity-40 font-semibold text-text-primary cursor-pointer"
                  >
                    შემდეგი
                  </button>
                </div>
              </div>
            </section>
          </main>
        </div>

        {/* Employee Dossier & Quota Card Modal (CRM Case Modal Style) */}
        <HrEmployeeModal
          staff={modalStaff}
          initialTab={modalInitialTab}
          isUpdatingStatus={isUpdatingStatus}
          onChangeStatus={handleChangeEmploymentStatus}
          onDossierUpdated={loadStaffData}
          onClose={() => setModalStaff(null)}
          onExportSingle={(item) =>
            exportHrToExcel([item], `debitinfo_hr_${item.personalId || item.id}.xlsx`)
          }
        />

        {/* REGISTER EMPLOYEE MODAL (Multi-step HR modal with Gender & Document Uploads) */}
        {isRegisterModalOpen && (
          <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
            <div
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
              onClick={() => setIsRegisterModalOpen(false)}
            />
            <div className="relative bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-border-subtle z-10 space-y-5 animate-in fade-in zoom-in-95 my-8 max-h-[92vh] overflow-y-auto">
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
                {/* Step 1: Personal Data & Profile Photo */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 pb-1 border-b border-border-subtle">
                    <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center">
                      1
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wider text-text-muted">იდენტიფიკაცია &amp; ფოტო</span>
                  </div>

                  <HrPhotoUploadControl
                    photoUrl={newPhotoUrl}
                    fullName={`${newFirstName} ${newLastName}`.trim()}
                    onChange={(nextUrl) => setNewPhotoUrl(nextUrl || '')}
                    disabled={isSubmitting}
                  />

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

                    <div>
                      <label className="block text-xs font-semibold text-text-primary mb-1">
                        სქესი <span className="text-red-500">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {(['MALE', 'FEMALE'] as HrGenderCode[]).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setNewGender(g)}
                            className={`py-2 px-3 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                              newGender === g
                                ? 'bg-primary text-white border-primary shadow-2xs'
                                : 'bg-white text-text-primary border-border-subtle hover:bg-slate-50'
                            }`}
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              {g === 'MALE' ? 'man' : 'woman'}
                            </span>
                            <span>{GENDER_LABELS_KA[g]}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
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

                {/* Step 4: Employee Required Documentation Upload (Collapsible Accordion, Gender-scoped Checklist + Custom Docs) */}
                <div className="pt-2">
                  <div className="border border-border-subtle rounded-xl overflow-hidden bg-surface-bg/40">
                    <button
                      type="button"
                      onClick={() => setIsDocumentsSectionOpen((prev) => !prev)}
                      className="w-full px-4 py-3 bg-slate-50/80 hover:bg-slate-100 flex items-center justify-between transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-6 h-6 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                          <span className="material-symbols-outlined text-[16px]">folder_open</span>
                        </div>
                        <div className="text-left">
                          <div className="text-xs font-bold text-text-primary flex items-center gap-1.5 flex-wrap">
                            <span>4. დოკუმენტური მასალა</span>
                            <span className="text-[10px] font-normal text-primary bg-blue-50 border border-blue-200 px-1.5 py-0.2 rounded font-mono">
                              ატვირთულია: {newDocuments.length} ფაილი
                            </span>
                            <span className="text-[10px] font-normal text-text-muted bg-white border border-border-subtle px-1.5 py-0.2 rounded">
                              ჩამოსაშლელი
                            </span>
                          </div>
                          <p className="text-[11px] text-text-muted">
                            პირადობა, უწყება, სამხედრო ბილეთი, ცნობები, CV და სხვა ფაილები
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-text-muted shrink-0">
                        <span className="text-xs font-medium">
                          {isDocumentsSectionOpen ? 'აკეცვა' : 'ატვირთვა / გაშლა'}
                        </span>
                        <span
                          className={`material-symbols-outlined text-lg transition-transform duration-200 ${
                            isDocumentsSectionOpen ? 'rotate-180 text-primary' : ''
                          }`}
                        >
                          expand_more
                        </span>
                      </div>
                    </button>

                    {isDocumentsSectionOpen && (
                      <div className="p-4 bg-white border-t border-border-subtle animate-in fade-in slide-in-from-top-2 duration-200">
                        <HrDocumentsChecklistUpload
                          gender={newGender}
                          documents={newDocuments}
                          onChange={setNewDocuments}
                          disabled={isSubmitting}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Step 5: Contact Person (Collapsible Dropdown Accordion) */}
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
                    disabled={isSubmitting || isMonitoringMode}
                    title={disabledTitle}
                    className="px-5 py-2 rounded-lg bg-primary hover:bg-[#0A37CA] text-white font-semibold text-body-sm shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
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
