'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authService, opsBackendService, SystemPageDefItem } from '@/services';
import { HrStaffAvatar } from '@/components/hr/HrStaffAvatar';
import { exportStaffToExcel, formatHrDate } from '@/components/hr/hrStaffHelpers';

const STAFF_ROLE_OPTIONS = [
  {
    role: 'FIELD_OFFICER',
    department: 'საველე მონიტორინგი & ინსპექცია',
    label: '📍 ვიზიტორი — მონიტორინგი & ინსპექცია (Visits & Inspection)',
  },
  {
    role: 'ANALYST',
    department: 'რისკების ანალიტიკა & რეესტრი',
    label: '📊 ანალიტიკოსი — რისკების ანალიტიკა & რეესტრი (Risk Analysis & Registry)',
  },
  {
    role: 'OPERATOR',
    department: 'ქოლ-ცენტრი & მოლაპარაკებები (CRM)',
    label: '🎧 კრედიტ მენეჯერი — მოლაპარაკებები & CRM (Call Center)',
  },
  {
    role: 'LEGAL',
    department: 'იურიდიული დეპარტამენტი & სააღსრულებო',
    label: '⚖️ იურისტი — იურიდიული დეპარტამენტი & სააღსრულებო (Legal & Enforcement)',
  },
  {
    role: 'ACCOUNTANT',
    department: 'ფინანსური აღრიცხვა & ბუღალტერია',
    label: '💼 მთავარი ბუღალტერი — ფინანსური აღრიცხვა & გადახდების დასტური (Finance & Accounting)',
  },
  {
    role: 'HR',
    department: 'ადამიანური რესურსები (HR)',
    label: '👥 HR მენეჯერი — კადრების რეგისტრაცია & სტატუსები (HR Management)',
  },
  {
    role: 'CONTENT_MANAGER',
    department: 'საიტის კონტენტი & მედია მართვა (CMS)',
    label: '📰 კონტენტ მენეჯერი — საიტის სექციები, მედია & სიახლეები (CMS)',
  },
];

const ROLE_DEFAULT_PAGES: Record<string, string[]> = {
  HR: ['/hr'],
  ANALYST: ['/analyst', '/analyst/portfolio', '/analyst/staff', '/analyst/written-off', '/analyst/bonuses'],
  OPERATOR: ['/crm', '/crm/bonuses'],
  FIELD_OFFICER: ['/field-officer', '/field-officer/bonuses'],
  LEGAL: ['/legal', '/legal/bonuses'],
  ACCOUNTANT: ['/accountant', '/accountant/bonuses'],
  CONTENT_MANAGER: ['/content-manager'],
};

const ROLE_LABELS_KA: Record<string, string> = {
  ADMIN: 'სისტემური ადმინისტრატორი',
  HR: 'HR მენეჯერი',
  ANALYST: 'ანალიტიკოსი',
  OPERATOR: 'კრედიტ მენეჯერი',
  FIELD_OFFICER: 'ვიზიტორი',
  LEGAL: 'იურისტი',
  ACCOUNTANT: 'მთავარი ბუღალტერი',
  CONTENT_MANAGER: 'კონტენტ მენეჯერი',
};

const EMPLOYMENT_STATUS_LABELS: Record<string, { label: string; badgeClass: string }> = {
  PENDING_APPROVAL: {
    label: 'დადასტურების მოლოდინში',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  ACTIVE: {
    label: 'მომუშავე (HR: Active)',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  ON_LEAVE: {
    label: 'შვებულებაში',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  MATERNITY_LEAVE: {
    label: 'დეკრეტი',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  SICK_LEAVE: {
    label: 'ბიულეტინი',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  TERMINATED: {
    label: 'გაშვებული (HR: Terminated)',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export default function OpsPage() {
  const router = useRouter();

  // Auth State
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  // Login Form State
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  // Staff Management, System Pages & Email Logs State
  const [staffList, setStaffList] = useState<any[]>([]);
  const [systemPages, setSystemPages] = useState<SystemPageDefItem[]>([]);
  const [emailLogs, setEmailLogs] = useState<any[]>([]);
  const [opsTab, setOpsTab] = useState<'staff' | 'emails'>('staff');
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // Standardized Selection, Pagination & Detailed Admin Filter Panel
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);
  const [afFullName, setAfFullName] = useState('');
  const [afPersonalId, setAfPersonalId] = useState('');
  const [afEmail, setAfEmail] = useState('');
  const [afPhone, setAfPhone] = useState('');
  const [afRole, setAfRole] = useState('ALL');
  const [afDepartment, setAfDepartment] = useState('ALL');
  const [afAccessStatus, setAfAccessStatus] = useState('ALL');
  const [afEmploymentStatus, setAfEmploymentStatus] = useState('ALL');
  const [afPageAccess, setAfPageAccess] = useState('ALL');
  const [afJoinedFrom, setAfJoinedFrom] = useState('');
  const [afJoinedTo, setAfJoinedTo] = useState('');

  const resetOpsFilters = () => {
    setSearchQuery('');
    setRoleFilter('ALL');
    setAfFullName('');
    setAfPersonalId('');
    setAfEmail('');
    setAfPhone('');
    setAfRole('ALL');
    setAfDepartment('ALL');
    setAfAccessStatus('ALL');
    setAfEmploymentStatus('ALL');
    setAfPageAccess('ALL');
    setAfJoinedFrom('');
    setAfJoinedTo('');
  };

  const activeOpsFiltersCount = useMemo(() => {
    let count = 0;
    if (afFullName.trim()) count++;
    if (afPersonalId.trim()) count++;
    if (afEmail.trim()) count++;
    if (afPhone.trim()) count++;
    if (afRole !== 'ALL') count++;
    if (afDepartment !== 'ALL') count++;
    if (afAccessStatus !== 'ALL') count++;
    if (afEmploymentStatus !== 'ALL') count++;
    if (afPageAccess !== 'ALL') count++;
    if (afJoinedFrom) count++;
    if (afJoinedTo) count++;
    return count;
  }, [
    afFullName,
    afPersonalId,
    afEmail,
    afPhone,
    afRole,
    afDepartment,
    afAccessStatus,
    afEmploymentStatus,
    afPageAccess,
    afJoinedFrom,
    afJoinedTo,
  ]);

  const availableDepartments = useMemo(() => {
    const set = new Set<string>();
    staffList.forEach((s) => {
      const dept = (s.staffProfile?.department || s.department || '').trim();
      if (dept) set.add(dept);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ka'));
  }, [staffList]);

  // Add HR Manager Modal State (Admin registers HR -> HR registers Employees)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newPersonalId, setNewPersonalId] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('+995 599 ');
  const [newLegalAddress, setNewLegalAddress] = useState('');
  const [newActualAddress, setNewActualAddress] = useState('');
  const [isSameAddress, setIsSameAddress] = useState(true);
  const [newDepartment, setNewDepartment] = useState('ადამიანური რესურსები (HR)');
  const [newHrAllowedPages, setNewHrAllowedPages] = useState<string[]>(['/hr']);
  const [newHrSendEmail, setNewHrSendEmail] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit Staff Dossier Modal State (non-ADMIN only)
  const [editingStaff, setEditingStaff] = useState<any>(null);
  const [editRole, setEditRole] = useState<string>('');
  const [editDepartment, setEditDepartment] = useState<string>('');
  const [editLegalAddress, setEditLegalAddress] = useState<string>('');
  const [editActualAddress, setEditActualAddress] = useState<string>('');
  const [editStatus, setEditStatus] = useState<string>('');
  const [isUpdating, setIsUpdating] = useState(false);

  // Contact Person for Edit Modal
  const [isEditContactSectionOpen, setIsEditContactSectionOpen] = useState(false);
  const [editContactFirstName, setEditContactFirstName] = useState('');
  const [editContactLastName, setEditContactLastName] = useState('');
  const [editContactPhone, setEditContactPhone] = useState('+995 ');
  const [editContactEmail, setEditContactEmail] = useState('');
  const [editContactAddress, setEditContactAddress] = useState('');
  const [editContactRelationType, setEditContactRelationType] = useState('EMERGENCY');

  // Approve / Page Access Modal State
  const [accessModalStaff, setAccessModalStaff] = useState<any>(null);
  const [accessModalMode, setAccessModalMode] = useState<'approve' | 'edit'>('approve');
  const [accessSelectedPages, setAccessSelectedPages] = useState<string[]>([]);
  const [accessUserStatus, setAccessUserStatus] = useState<'ACTIVE' | 'SUSPENDED'>('ACTIVE');
  const [accessSendEmail, setAccessSendEmail] = useState(true);
  const [accessNote, setAccessNote] = useState('');
  const [isSavingAccess, setIsSavingAccess] = useState(false);

  // One-time Generated Credentials Confirmation Modal
  const [issuedCredentialsResult, setIssuedCredentialsResult] = useState<{
    fullName: string;
    email: string;
    personalId: string;
    role: string;
    tempPassword: string;
    allowedPages: string[];
    emailDelivery?: { deliveryStatus: string; toEmail: string; subject: string; errorMessage?: string | null };
  } | null>(null);

  // Check current session on mount with synchronization & loop prevention
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('expired=true')) {
      setSessionExpiredNotice(true);
    }

    try {
      const token = authService.getToken();
      const user = authService.getCurrentUser();

      if (!token || !user) {
        if (user && !token) {
          authService.clearSession();
        }
        setCurrentUser(null);
        return;
      }

      const staffRoles = ['ADMIN', 'ANALYST', 'OPERATOR', 'FIELD_OFFICER', 'LEGAL', 'ACCOUNTANT', 'HR', 'CONTENT_MANAGER'];
      if (!staffRoles.includes(user.role)) {
        authService.clearSession();
        setCurrentUser(null);
        return;
      }

      if (user.role !== 'ADMIN') {
        if (!Array.isArray(user.allowedPages) || user.allowedPages.length === 0) {
          authService.clearSession();
          setCurrentUser(null);
          setLoginError('თქვენს ანგარიშზე ამჟამად არცერთ გვერდზე წვდომა არ არის მინიჭებული. დაუკავშირდით ადმინისტრატორს.');
          return;
        }
        authService.syncStoredUser(user);
        const searchParams = new URLSearchParams(window.location.search);
        const redirectParam = searchParams.get('redirect');
        const hasValidRedirect =
          redirectParam &&
          redirectParam.startsWith('/') &&
          !redirectParam.startsWith('//') &&
          authService.canAccessPage(user, redirectParam);
        const dest = hasValidRedirect ? redirectParam : authService.getFirstAllowedRoute(user);
        router.replace(dest);
        return;
      }

      authService.syncStoredUser(user);
      setCurrentUser(user);
    } catch (e) {
      console.warn('Session verification error on /ops:', e);
      setCurrentUser(null);
    } finally {
      setAuthChecked(true);
    }
  }, [router]);

  // Load Staff, System Pages, and Email Logs when authenticated as ADMIN
  const loadStaffData = async () => {
    setLoadingStaff(true);
    try {
      const [staffData, pagesData, logsData] = await Promise.all([
        opsBackendService.getStaff(),
        opsBackendService.getSystemPages().catch(() => []),
        opsBackendService.getEmailLogs().catch(() => []),
      ]);
      const list = staffData || [];
      setStaffList(list);
      const validSet = new Set(list.map((s: any) => s.id));
      setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
      setSystemPages(pagesData || []);
      setEmailLogs(logsData || []);
    } catch (err: any) {
      console.warn('Could not load staff data:', err);
    } finally {
      setLoadingStaff(false);
    }
  };

  useEffect(() => {
    if (currentUser && currentUser.role === 'ADMIN') {
      loadStaffData();
    }
  }, [currentUser]);

  // Handle Ops Login
  const handleOpsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginIdentifier.trim() || !loginPassword.trim()) {
      setLoginError('გთხოვთ შეავსოთ ყველა სავალდებულო ველი');
      return;
    }
    setLoginError('');
    setLoginLoading(true);

    try {
      const res = await authService.login(loginIdentifier, loginPassword);
      const user = res.user;

      if (!['ADMIN', 'ANALYST', 'OPERATOR', 'FIELD_OFFICER', 'LEGAL', 'ACCOUNTANT', 'HR', 'CONTENT_MANAGER'].includes(user.role)) {
        authService.logout();
        setLoginError('🚫 წვდომა შეზღუდულია: თქვენი ანგარიში არ წარმოადგენს საოპერაციო პერსონალს. გამოიყენეთ საჯარო შესვლა /login გვერდზე.');
        setLoginLoading(false);
        return;
      }

      const searchParams = new URLSearchParams(window.location.search);
      const redirectParam = searchParams.get('redirect');
      const hasValidRedirect =
        redirectParam &&
        redirectParam.startsWith('/') &&
        !redirectParam.startsWith('//') &&
        authService.canAccessPage(user, redirectParam);

      if (user.role !== 'ADMIN') {
        if (!Array.isArray(user.allowedPages) || user.allowedPages.length === 0) {
          authService.clearSession();
          setLoginError('თქვენს ანგარიშზე ამჟამად არცერთ გვერდზე წვდომა არ არის მინიჭებული.');
          setLoginLoading(false);
          return;
        }
        const dest = hasValidRedirect ? redirectParam : authService.getFirstAllowedRoute(user);
        router.push(dest);
        return;
      }

      if (hasValidRedirect && redirectParam !== '/ops') {
        router.push(redirectParam);
        return;
      }

      setCurrentUser(user);
    } catch (err: any) {
      setLoginError(err?.message || 'ავტორიზაცია ვერ მოხერხდა. გადაამოწმეთ ელფოსტა ან პაროლი');
    } finally {
      setLoginLoading(false);
    }
  };

  // Quick fill helper for dev testing (all staff roles)
  const handleQuickFill = (role: 'admin' | 'hr' | 'accountant' | 'analyst' | 'lawyer' | 'operator' | 'visitor' | 'content') => {
    switch (role) {
      case 'admin':
        setLoginIdentifier('admin@debitinfo.ge');
        setLoginPassword('Debitinfo2024!');
        break;
      case 'hr':
        setLoginIdentifier('hr@debitinfo.ge');
        setLoginPassword('Debitinfo2024!');
        break;
      case 'accountant':
        setLoginIdentifier('accountant@debitinfo.ge');
        setLoginPassword('Debitinfo2024!');
        break;
      case 'analyst':
        setLoginIdentifier('analyst@debitinfo.ge');
        setLoginPassword('Debitinfo2024!');
        break;
      case 'lawyer':
        setLoginIdentifier('lawyer@debitinfo.ge');
        setLoginPassword('Debitinfo2024!');
        break;
      case 'operator':
        setLoginIdentifier('operator@debitinfo.ge');
        setLoginPassword('Debitinfo2024!');
        break;
      case 'visitor':
        setLoginIdentifier('visitor@debitinfo.ge');
        setLoginPassword('Debitinfo2024!');
        break;
      case 'content':
        setLoginIdentifier('content@debitinfo.ge');
        setLoginPassword('Debitinfo2024!');
        break;
    }
    setLoginError('');
  };

  // Handle Logout
  const handleLogout = () => {
    authService.logout();
    setCurrentUser(null);
    setStaffList([]);
    setLoginIdentifier('');
    setLoginPassword('');
  };

  // Handle Register HR Manager (Admin -> HR hierarchy)
  const handleCreateHrManager = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFirstName.trim() || !newLastName.trim() || !newEmail.trim() || !newPersonalId.trim()) {
      alert('გთხოვთ შეავსოთ სახელი, გვარი, ელფოსტა და პირადი ნომერი');
      return;
    }

    if (newPersonalId.trim().length !== 11) {
      alert('პირადი ნომერი უნდა შედგებოდეს 11 ციფრისგან');
      return;
    }

    const effectiveActualAddress = isSameAddress ? newLegalAddress.trim() : newActualAddress.trim();

    setIsSubmitting(true);
    try {
      const res = await opsBackendService.createHrManager({
        firstName: newFirstName.trim(),
        lastName: newLastName.trim(),
        personalId: newPersonalId.trim(),
        email: newEmail.toLowerCase().trim(),
        phone: newPhone.trim() || undefined,
        legalAddress: newLegalAddress.trim() || undefined,
        actualAddress: effectiveActualAddress || undefined,
        department: newDepartment.trim() || 'ადამიანური რესურსები (HR)',
        allowedPages: newHrAllowedPages.length > 0 ? newHrAllowedPages : ['/hr'],
        sendEmail: newHrSendEmail,
      });

      setActionSuccessMessage(res?.message || `HR მენეჯერი ${newFirstName} ${newLastName} წარმატებით დაემატა!`);
      setTimeout(() => setActionSuccessMessage(null), 5000);

      setIssuedCredentialsResult({
        fullName: res.user?.fullName || `${newFirstName.trim()} ${newLastName.trim()}`,
        email: res.user?.email || newEmail.toLowerCase().trim(),
        personalId: res.user?.personalId || newPersonalId.trim(),
        role: 'HR',
        tempPassword: res.tempPassword,
        allowedPages: res.user?.allowedPages || newHrAllowedPages,
        emailDelivery: res.emailDelivery,
      });

      setNewFirstName('');
      setNewLastName('');
      setNewPersonalId('');
      setNewEmail('');
      setNewPhone('+995 599 ');
      setNewLegalAddress('');
      setNewActualAddress('');
      setIsSameAddress(true);
      setNewDepartment('ადამიანური რესურსები (HR)');
      setNewHrAllowedPages(['/hr']);
      setNewHrSendEmail(true);
      setIsAddModalOpen(false);

      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'HR მენეჯერის დამატება ვერ მოხერხდა');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Approval / Per-Page Access Modal
  const handleOpenAccessModal = (staff: any, mode: 'approve' | 'edit') => {
    setAccessModalStaff(staff);
    setAccessModalMode(mode);
    const defaultPages = ROLE_DEFAULT_PAGES[staff.role] || [];
    const currentPages = Array.isArray(staff.allowedPages) && staff.allowedPages.length > 0 ? staff.allowedPages : defaultPages;
    setAccessSelectedPages(mode === 'approve' ? (staff.allowedPages?.length ? staff.allowedPages : defaultPages) : (staff.allowedPages || []));
    setAccessUserStatus(staff.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE');
    setAccessSendEmail(true);
    setAccessNote('');
  };

  const toggleAccessPage = (path: string, current: string[], setter: (next: string[]) => void) => {
    if (current.includes(path)) {
      setter(current.filter((p) => p !== path));
    } else {
      setter([...current, path]);
    }
  };

  // Submit Approval (one-time password + email) OR Page Access Update
  const handleSaveAccessModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessModalStaff) return;

    if (accessModalMode === 'approve' && accessSelectedPages.length === 0) {
      alert('დასადასტურებლად მონიშნეთ მინიმუმ ერთი გვერდი, რომელზეც თანამშრომელს წვდომა ექნება.');
      return;
    }

    setIsSavingAccess(true);
    try {
      if (accessModalMode === 'approve') {
        const res = await opsBackendService.approveAndIssueCredentials(accessModalStaff.id, {
          allowedPages: accessSelectedPages,
          sendEmail: accessSendEmail,
        });
        const target = accessModalStaff;
        setAccessModalStaff(null);
        setActionSuccessMessage(res?.message || 'თანამშრომელი დადასტურდა და ერთჯერადი პაროლი გაიგზავნა!');
        setTimeout(() => setActionSuccessMessage(null), 5000);
        setIssuedCredentialsResult({
          fullName: res.user?.fullName || target.fullName,
          email: res.user?.email || target.email,
          personalId: res.user?.personalId || target.personalId,
          role: res.user?.role || target.role,
          tempPassword: res.tempPassword,
          allowedPages: res.user?.allowedPages || accessSelectedPages,
          emailDelivery: res.emailDelivery,
        });
      } else {
        const res = await opsBackendService.updatePageAccess(accessModalStaff.id, {
          allowedPages: accessSelectedPages,
          userStatus: accessUserStatus,
          note: accessNote.trim() || undefined,
        });
        setAccessModalStaff(null);
        setActionSuccessMessage(res?.message || 'გვერდებზე წვდომა წარმატებით განახლდა!');
        setTimeout(() => setActionSuccessMessage(null), 4000);
      }
      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'წვდომების შენახვა ვერ მოხერხდა');
    } finally {
      setIsSavingAccess(false);
    }
  };

  // One-click full access revocation for HR-terminated employee
  const handleQuickRevokeTerminated = async (staff: any) => {
    if (!confirm(`შევუწყვიტოთ სისტემური წვდომა ყველა გვერდზე თანამშრომელს: ${staff.fullName} (${staff.email})?`)) {
      return;
    }
    try {
      const res = await opsBackendService.updatePageAccess(staff.id, {
        allowedPages: [],
        userStatus: 'SUSPENDED',
        note: 'წვდომის სრული შეწყვეტა HR გათავისუფლების შემდეგ',
      });
      setActionSuccessMessage(res?.message || `თანამშრომელს (${staff.fullName}) ყველა გვერდზე წვდომა შეუწყდა.`);
      setTimeout(() => setActionSuccessMessage(null), 4000);
      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'წვდომის შეწყვეტა ვერ მოხერხდა');
    }
  };

  // Handle Update Staff Member (non-ADMIN dossier metadata)
  const handleUpdateStaff = async () => {
    if (!editingStaff) return;
    setIsUpdating(true);
    try {
      const editContactPayload =
        editContactFirstName.trim() && editContactLastName.trim() && editContactPhone.trim()
          ? {
              firstName: editContactFirstName.trim(),
              lastName: editContactLastName.trim(),
              phone: editContactPhone.trim(),
              email: editContactEmail.trim() || undefined,
              address: editContactAddress.trim() || undefined,
              relationType: editContactRelationType || 'EMERGENCY',
            }
          : undefined;

      await opsBackendService.updateStaff(editingStaff.id, {
        role: editRole,
        department: editDepartment,
        legalAddress: editLegalAddress,
        actualAddress: editActualAddress,
        status: editStatus,
        contactPerson: editContactPayload,
      });
      setActionSuccessMessage(`თანამშრომლის (${editingStaff.fullName}) მონაცემები წარმატებით განახლდა!`);
      setTimeout(() => setActionSuccessMessage(null), 4000);
      setEditingStaff(null);
      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'განახლება ვერ მოხერხდა');
    } finally {
      setIsUpdating(false);
    }
  };

  // Handle Toggle Status (Active / Suspended) for non-ADMIN staff
  const handleToggleStatus = async (staff: any) => {
    const nextStatus = staff.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await opsBackendService.updatePageAccess(staff.id, {
        allowedPages: Array.isArray(staff.allowedPages) ? staff.allowedPages : [],
        userStatus: nextStatus,
      });
      setActionSuccessMessage(`სტატუსი შეიცვალა: ${nextStatus === 'ACTIVE' ? 'აქტიური' : 'შეჩერებული'}`);
      setTimeout(() => setActionSuccessMessage(null), 3000);
      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'სტატუსის შეცვლა ვერ მოხერხდა');
    }
  };

  // Handle Delete Staff (non-ADMIN only)
  const handleDeleteStaff = async (staff: any) => {
    if (staff.role === 'ADMIN') {
      alert('ადმინისტრატორები იმართება მხოლოდ სუპერადმინის მიერ კოდის/CLI დონეზე.');
      return;
    }

    if (!confirm(`ნამდვილად გსურთ თანამშრომლის წაშლა: ${staff.fullName} (${staff.email})?`)) {
      return;
    }

    try {
      await opsBackendService.deleteStaff(staff.id);
      setActionSuccessMessage(`თანამშრომელი ${staff.fullName} წაიშალა ბაზიდან`);
      setTimeout(() => setActionSuccessMessage(null), 4000);
      await loadStaffData();
    } catch (err: any) {
      alert(err?.message || 'წაშლა ვერ მოხერხდა');
    }
  };

  const openEditStaffModal = (staff: any) => {
    setEditingStaff(staff);
    setEditRole(staff.role);
    setEditDepartment(staff.department);
    setEditLegalAddress(staff.legalAddress || '');
    setEditActualAddress(staff.actualAddress || '');
    setEditStatus(staff.status);
    if (staff.contactPerson) {
      setEditContactFirstName(staff.contactPerson.firstName || '');
      setEditContactLastName(staff.contactPerson.lastName || '');
      setEditContactPhone(staff.contactPerson.phone || '+995 ');
      setEditContactEmail(staff.contactPerson.email || '');
      setEditContactAddress(staff.contactPerson.address || '');
      setEditContactRelationType(staff.contactPerson.relationType || 'EMERGENCY');
      setIsEditContactSectionOpen(true);
    } else {
      setEditContactFirstName('');
      setEditContactLastName('');
      setEditContactPhone('+995 ');
      setEditContactEmail('');
      setEditContactAddress('');
      setEditContactRelationType('EMERGENCY');
      setIsEditContactSectionOpen(false);
    }
  };

  // Filtered staff list (tabs + Admin detail filter panel + quick search)
  const filteredStaff = useMemo(() => {
    return staffList.filter((s) => {
      if (roleFilter === 'PENDING') {
        if (s.status !== 'PENDING_ADMIN_APPROVAL') return false;
      } else if (roleFilter === 'TERMINATED_ALERT') {
        if (!s.needsAccessRevocation) return false;
      } else if (roleFilter !== 'ALL' && s.role !== roleFilter) {
        return false;
      }

      if (afRole !== 'ALL' && s.role !== afRole) return false;

      const deptVal = (s.staffProfile?.department || s.department || '').trim();
      if (afDepartment !== 'ALL' && deptVal !== afDepartment) return false;

      if (afAccessStatus !== 'ALL' && s.status !== afAccessStatus) return false;

      if (afEmploymentStatus !== 'ALL') {
        const emp = s.employmentStatus || 'ACTIVE';
        if (afEmploymentStatus === 'PENDING_APPROVAL') {
          if (s.status !== 'PENDING_ADMIN_APPROVAL' && emp !== 'PENDING_APPROVAL') return false;
        } else if (emp !== afEmploymentStatus) {
          return false;
        }
      }

      const pages: string[] = Array.isArray(s.allowedPages) ? s.allowedPages : [];
      if (afPageAccess !== 'ALL') {
        if (afPageAccess === 'HAS_ANY' && pages.length === 0) return false;
        if (afPageAccess === 'NONE' && pages.length > 0) return false;
        if (afPageAccess === 'NEEDS_REVOCATION' && !s.needsAccessRevocation) return false;
        if (afPageAccess === 'TEMP_PASSWORD' && !s.mustChangePassword) return false;
        if (afPageAccess.startsWith('PAGE:')) {
          const targetPath = afPageAccess.slice(5);
          if (!pages.includes(targetPath)) return false;
        }
      }

      const fullNameVal = (s.fullName || s.staffProfile?.fullName || '').toLowerCase();
      if (afFullName.trim() && !fullNameVal.includes(afFullName.trim().toLowerCase())) {
        return false;
      }

      const pinVal = (s.personalId || '').toLowerCase();
      if (afPersonalId.trim() && !pinVal.includes(afPersonalId.trim().toLowerCase())) {
        return false;
      }

      const emailVal = (s.email || '').toLowerCase();
      if (afEmail.trim() && !emailVal.includes(afEmail.trim().toLowerCase())) {
        return false;
      }

      const phoneVal = (s.phone || '').toLowerCase();
      if (afPhone.trim() && !phoneVal.includes(afPhone.trim().toLowerCase())) {
        return false;
      }

      if (afJoinedFrom || afJoinedTo) {
        const rawDate = s.joinedDate || s.staffProfile?.joinedDate || s.createdAt;
        if (!rawDate) return false;
        const d = new Date(rawDate);
        if (Number.isNaN(d.getTime())) return false;
        if (afJoinedFrom && d < new Date(`${afJoinedFrom}T00:00:00`)) return false;
        if (afJoinedTo && d > new Date(`${afJoinedTo}T23:59:59`)) return false;
      }

      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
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
    roleFilter,
    searchQuery,
    afFullName,
    afPersonalId,
    afEmail,
    afPhone,
    afRole,
    afDepartment,
    afAccessStatus,
    afEmploymentStatus,
    afPageAccess,
    afJoinedFrom,
    afJoinedTo,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    roleFilter,
    searchQuery,
    afFullName,
    afPersonalId,
    afEmail,
    afPhone,
    afRole,
    afDepartment,
    afAccessStatus,
    afEmploymentStatus,
    afPageAccess,
    afJoinedFrom,
    afJoinedTo,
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

  const exportAdminToExcel = (targetList: any[], customFileName?: string) => {
    exportStaffToExcel(targetList, {
      mode: 'admin',
      customFileName,
    });
  };

  const staffCounts = {
    total: staffList.length,
    pending: staffList.filter((s) => s.status === 'PENDING_ADMIN_APPROVAL').length,
    terminatedAlert: staffList.filter((s) => Boolean(s.needsAccessRevocation)).length,
    hr: staffList.filter((s) => s.role === 'HR').length,
    analysts: staffList.filter((s) => s.role === 'ANALYST').length,
    operators: staffList.filter((s) => s.role === 'OPERATOR').length,
    fieldOfficers: staffList.filter((s) => s.role === 'FIELD_OFFICER').length,
    legals: staffList.filter((s) => s.role === 'LEGAL').length,
    accountants: staffList.filter((s) => s.role === 'ACCOUNTANT').length,
    contentManagers: staffList.filter((s) => s.role === 'CONTENT_MANAGER').length,
    admins: staffList.filter((s) => s.role === 'ADMIN').length,
  };

  // Group system pages by section for Permission Modal
  const groupedSystemPages = systemPages.reduce<Record<string, SystemPageDefItem[]>>((acc, p) => {
    const key = p.group || 'სხვა';
    if (!acc[key]) acc[key] = [];
    acc[key].push(p);
    return acc;
  }, {});

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-bg" suppressHydrationWarning>
        <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" suppressHydrationWarning />
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: OPS LOGIN SCREEN (When not authenticated as staff)
  // =========================================================================
  if (!currentUser) {
    return (
      <div className="min-h-screen flex flex-col font-body-md text-text-primary bg-surface-bg antialiased selection:bg-primary selection:text-white" suppressHydrationWarning>
        {/* Top Header */}
        <header className="bg-surface-card sticky top-0 z-40 border-b border-border-subtle shadow-sm">
          <div className="w-full px-4 lg:px-8 max-w-7xl mx-auto flex items-center justify-between h-16">
            <Link className="flex items-center gap-2 group" href="/">
              <div className="w-9 h-9 rounded-lg bg-primary-container flex items-center justify-center text-white shadow-sm ring-2 ring-primary/20">
                <span className="material-symbols-outlined text-accent-mint text-[20px]">account_balance</span>
              </div>
              <div className="flex flex-col">
                <div className="flex items-baseline">
                  <span className="text-headline-sm font-headline-sm font-bold text-primary tracking-tight">Debitinfo</span>
                  <span className="text-headline-sm font-headline-sm font-bold text-secondary-container">.GE</span>
                </div>
              </div>
            </Link>

            <div className="flex items-center gap-3">
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-primary border border-blue-200 text-xs font-semibold uppercase tracking-wider hidden sm:inline">
                საოპერაციო ცენტრი • Ops Portal v2.4 Live
              </span>
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-medium text-text-muted hover:text-text-primary hover:bg-slate-100 transition"
                title="გადასვლა საჯარო კაბინეტში"
              >
                <span className="material-symbols-outlined text-base">arrow_back</span>
                <span>საჯარო პორტალი</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Center Login Card Canvas */}
        <main className="flex-1 py-12 px-4 sm:px-6 lg:px-8 flex items-center justify-center">
          <div className="w-full max-w-md bg-surface-card rounded-2xl shadow-xl border border-border-subtle p-6 sm:p-8">
            {/* Card Header */}
            <div className="flex flex-col items-center text-center pb-6 border-b border-border-subtle">
              <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 mb-4 shadow-sm relative text-primary">
                <span className="material-symbols-outlined text-3xl">shield_person</span>
                <div className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-white" />
              </div>
              <h1 className="font-headline-lg text-headline-lg font-bold text-text-primary tracking-tight">
                საოპერაციო პორტალი (Ops)
              </h1>
              <p className="font-body-md text-body-sm text-text-muted mt-1.5">
                ავტორიზაცია კომპანიის უფლებამოსილი თანამშრომლებისა და ადმინისტრაციისთვის
              </p>
            </div>

            {/* Closed Registration Banner */}
            <div className="mt-4 p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 text-amber-900 text-xs flex items-start gap-2.5">
              <span className="material-symbols-outlined text-amber-600 text-lg shrink-0 mt-0.5">lock</span>
              <div className="leading-relaxed">
                <strong>საჯარო რეგისტრაცია დახურულია.</strong> თანამშრომელთა ანგარიშების რეგისტრაციასა და წვდომების გაცემას ახორციელებს მხოლოდ სისტემის მფლობელი / ადმინისტრატორი.
              </div>
            </div>

            {/* Quick Presets for Staff */}
            <div className="mt-4 p-3 rounded-xl bg-slate-50 border border-border-subtle text-xs">
              <span className="text-[11px] font-semibold text-text-muted block mb-2 uppercase tracking-wider">
                სწრაფი ტესტირება (Dev Staff Presets):
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleQuickFill('admin')}
                  className="px-2 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 transition shadow-2xs text-[11px] text-center"
                  title="სისტემური ადმინისტრატორი (წვდომები & HR მართვა)"
                >
                  🛡️ ადმინი
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('hr')}
                  className="px-2 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold hover:bg-indigo-100 transition shadow-2xs text-[11px] text-center"
                  title="HR მენეჯერი (თანამშრომლების რეგისტრაცია & სტატუსები)"
                >
                  👥 HR მენეჯერი
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('accountant')}
                  className="px-2 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 transition shadow-2xs text-[11px] text-center ring-1 ring-amber-400/40"
                  title="მთავარი ბუღალტერი — საგადახდო დავალებები & გადახდების დასტური"
                >
                  💼 ბუღალტერი
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('analyst')}
                  className="px-2 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-primary font-semibold hover:bg-blue-100 transition shadow-2xs text-[11px] text-center"
                  title="ანალიტიკოსი (Excel & რეესტრები)"
                >
                  📊 ანალიტიკოსი
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('lawyer')}
                  className="px-2 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold hover:bg-indigo-100 transition shadow-2xs text-[11px] text-center"
                  title="იურისტი — სააღსრულებო და სასამართლო საქმეები"
                >
                  ⚖️ იურისტი
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('operator')}
                  className="px-2 py-1.5 rounded-lg bg-purple-50 border border-purple-200 text-purple-800 font-semibold hover:bg-purple-100 transition shadow-2xs text-[11px] text-center"
                  title="კრედიტ მენეჯერი"
                >
                  📞 კრედიტ მენეჯერი
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('visitor')}
                  className="px-2 py-1.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 font-semibold hover:bg-teal-100 transition shadow-2xs text-[11px] text-center"
                  title="ვიზიტორი — ვიზიტები & ინსპექცია"
                >
                  📍 ვიზიტორი
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFill('content')}
                  className="px-2 py-1.5 rounded-lg bg-violet-50 border border-violet-200 text-violet-800 font-semibold hover:bg-violet-100 transition shadow-2xs text-[11px] text-center"
                  title="კონტენტ მენეჯერი — საიტის კონტენტი & სიახლეები (CMS)"
                >
                  📰 კონტენტ მენეჯერი
                </button>
              </div>
            </div>

            {/* Login Form */}
            <form className="mt-5 space-y-4" onSubmit={handleOpsLogin}>
              {sessionExpiredNotice && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-body-sm flex items-start gap-2 animate-in fade-in">
                  <span className="material-symbols-outlined text-base mt-0.5 text-amber-600">history_toggle_off</span>
                  <span>თქვენი სამუშაო სესია ამოიწურა. გთხოვთ გაიაროთ ხელახალი ავტორიზაცია საოპერაციო სისტემაში.</span>
                </div>
              )}

              {loginError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-body-sm flex items-start gap-2 animate-in fade-in">
                  <span className="material-symbols-outlined text-base mt-0.5">error</span>
                  <span>{loginError}</span>
                </div>
              )}

              <div>
                <label className="block text-body-sm font-body-sm font-medium text-text-primary mb-1">
                  სამსახურებრივი ელფოსტა / პირადი ნომერი
                </label>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-text-muted text-[18px]">badge</span>
                  <input
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={(e) => setLoginIdentifier(e.target.value)}
                    placeholder="admin@debitinfo.ge"
                    className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-body-md font-mono text-text-primary placeholder:text-text-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-body-sm font-body-sm font-medium text-text-primary">
                    უსაფრთხო პაროლი
                  </label>
                  <span className="text-[11px] text-text-muted">256-Bit SSL დაცვა</span>
                </div>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-text-muted text-[18px]">lock</span>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-body-md text-text-primary placeholder:text-text-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-2.5 px-4 rounded-lg bg-primary hover:bg-[#0A37CA] text-white font-semibold text-body-md shadow-md shadow-primary/20 transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
              >
                {loginLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>ავტორიზაცია...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[18px]">key</span>
                    <span>საოპერაციო ცენტრში შესვლა</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 pt-4 border-t border-border-subtle text-center text-[11px] text-text-muted">
              ყველა ოპერაცია და შესვლა ფიქსირდება აუდიტის ჟურნალში (Audit Log).
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Security Guard: Non-admin staff members must never see the admin control console
  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-bg p-4" suppressHydrationWarning>
        <div className="bg-white p-6 rounded-2xl border border-border-subtle shadow-lg max-w-md text-center space-y-3" suppressHydrationWarning>
          <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-2xl animate-spin">sync</span>
          </div>
          <h2 className="font-bold text-lg text-text-primary">გადამისამართება სამუშაო სივრცეში...</h2>
          <p className="text-xs text-text-muted">მიმდინარეობს თქვენი როლისთვის განკუთვნილ პანელზე გადასვლა.</p>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: AUTHENTICATED OPS WORKSPACE (Staff & Employee Control Console)
  // =========================================================================
  return (
    <div className="min-h-screen flex flex-col font-body-md text-text-primary bg-surface-bg antialiased selection:bg-primary selection:text-white" suppressHydrationWarning>
      {/* Top Header */}
      <header className="bg-surface-card sticky top-0 z-40 border-b border-border-subtle shadow-sm">
        <div className="w-full px-4 lg:px-8 max-w-[1720px] mx-auto flex items-center justify-between h-16">
          <div className="flex items-center gap-4">
            <Link className="flex items-center gap-2 group" href="/ops">
              <div className="w-9 h-9 rounded-lg bg-primary-container flex items-center justify-center text-white shadow-sm ring-2 ring-primary/20">
                <span className="material-symbols-outlined text-accent-mint text-[20px]">account_balance</span>
              </div>
              <div className="flex flex-col">
                <div className="flex items-baseline">
                  <span className="text-headline-sm font-headline-sm font-bold text-primary tracking-tight">Debitinfo</span>
                  <span className="text-headline-sm font-headline-sm font-bold text-secondary-container">.GE</span>
                </div>
              </div>
            </Link>
            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-border-subtle">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-label-sm text-label-sm uppercase tracking-wider font-semibold">
                საოპერაციო ცენტრი • Admin Control Console
              </span>
              <span className="text-text-muted text-body-sm hidden md:inline">Superadmin -&gt; Admin -&gt; HR</span>
            </div>
          </div>

          {/* Quick Search */}
          <div className="flex-1 max-w-md mx-6 hidden md:block">
            <div className="relative flex items-center">
              <span className="material-symbols-outlined absolute left-3.5 text-text-muted text-[18px]">search</span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="თანამშრომლის ძიება სახელით, პ/ნ, ელფოსტით..."
                className="w-full pl-10 pr-4 py-1.5 bg-surface-bg border border-border-subtle rounded-lg text-body-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-primary transition"
              />
            </div>
          </div>

          {/* User Profile Pill & Logout */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3 pl-3 border-l border-border-subtle">
              <div className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold text-body-sm border border-emerald-200">
                {currentUser?.email ? currentUser.email.substring(0, 2).toUpperCase() : 'AD'}
              </div>
              <div className="hidden sm:flex flex-col text-left">
                <span className="text-body-sm font-semibold text-text-primary leading-tight">
                  {currentUser?.name || currentUser?.email}
                </span>
                <span className="text-label-sm text-emerald-700 font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {ROLE_LABELS_KA[currentUser?.role] || currentUser?.role}
                </span>
              </div>
            </div>

            <button
              onClick={handleLogout}
              className="p-2 rounded-lg text-text-muted hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
              title="სისტემიდან გამოსვლა"
            >
              <span className="material-symbols-outlined text-[20px]">logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Canvas */}
      <div className="flex-1 flex w-full max-w-[1720px] mx-auto overflow-hidden">
        {/* Left Navigation Sidebar (Collapsible like AnalystSidebar / HrSidebar) */}
        <aside
          className={`bg-surface-card border-r border-border-subtle flex-shrink-0 flex flex-col justify-between transition-all duration-200 select-none z-30 ${
            isSidebarOpen ? 'w-[260px] py-5 px-3' : 'w-[64px] items-center py-4 px-2'
          }`}
        >
          {!isSidebarOpen ? (
            <div className="flex flex-col items-center gap-2 w-full">
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                className="w-10 h-10 rounded-xl bg-primary/10 hover:bg-primary hover:text-white text-primary flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                title="მენიუს გაშლა"
              >
                <span className="material-symbols-outlined text-[22px]">menu</span>
              </button>
              <div className="w-8 h-px bg-border-subtle my-1" />
              <button
                type="button"
                onClick={() => setOpsTab('staff')}
                title="წვდომები & HR მართვა"
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                  opsTab === 'staff'
                    ? 'bg-primary-container text-white shadow-sm'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">admin_panel_settings</span>
              </button>
              <button
                type="button"
                onClick={() => setOpsTab('emails')}
                title="ელფოსტის ჟურნალი"
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                  opsTab === 'emails'
                    ? 'bg-primary-container text-white shadow-sm'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">mail</span>
              </button>

              <div className="w-8 h-px bg-border-subtle my-1" />

              {/* + HR Manager Registration CTA */}
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                title="+ HR მენეჯერის რეგისტრაცია"
                className="w-10 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-sm transition-all cursor-pointer hover:scale-105 active:scale-95"
              >
                <span className="material-symbols-outlined text-[20px]">person_add</span>
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-6">
                <div>
                  <div className="px-2 pb-2 flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-text-muted uppercase tracking-wider">
                      საოპერაციო მოდულები
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsSidebarOpen(false)}
                      className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
                      title="მენიუს ჩაკეცვა"
                    >
                      <span className="material-symbols-outlined text-[18px]">menu_open</span>
                    </button>
                  </div>
                  <nav className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setOpsTab('staff')}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-body-md font-semibold text-left transition cursor-pointer ${
                        opsTab === 'staff'
                          ? 'bg-primary-container text-white shadow-sm'
                          : 'text-slate-700 hover:text-primary hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[20px]">admin_panel_settings</span>
                        <span>წვდომები &amp; HR მართვა</span>
                      </div>
                      <span className="px-1.5 py-0.2 rounded bg-white/20 text-[11px] font-mono">
                        {staffList.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOpsTab('emails')}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-body-md font-medium text-left transition cursor-pointer ${
                        opsTab === 'emails'
                          ? 'bg-primary-container text-white shadow-sm font-semibold'
                          : 'text-slate-700 hover:text-primary hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[20px]">mail</span>
                        <span>ელფოსტის ჟურნალი</span>
                      </div>
                      <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 text-[11px] font-mono">
                        {emailLogs.length}
                      </span>
                    </button>

                    {/* Primary CTA moved from top-right header into left Operational Modules list */}
                    <div className="pt-2.5 pb-1">
                      <button
                        type="button"
                        onClick={() => setIsAddModalOpen(true)}
                        className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm shadow-emerald-600/20 transition-all cursor-pointer active:scale-95"
                      >
                        <span className="material-symbols-outlined text-[18px]">person_add</span>
                        <span>+ HR მენეჯერის რეგისტრაცია</span>
                      </button>
                    </div>
                  </nav>
                </div>
              </div>

              {/* Bottom Security & Superadmin Architecture Note */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-border-subtle space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-text-primary flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-emerald-600 text-base">verified_user</span>
                    იერარქია
                  </span>
                  <span className="font-mono text-emerald-700 font-bold">ADMIN</span>
                </div>
                <div className="text-text-muted leading-relaxed text-[11px]">
                  <strong>სუპერადმინები</strong> ქმნიან/ანახლებენ ადმინებს კოდის/CLI დონეზე (<code className="font-mono">manage-admins</code>). <strong>ადმინი</strong> არეგისტრირებს HR-ს, აძლევს თანამშრომლებს გვერდებზე წვდომას &amp; ერთჯერად პაროლს, და წყვეტს წვდომებს.
                </div>
              </div>
            </>
          )}
        </aside>

        {/* Main Work Area */}
        <main className="flex-1 overflow-y-auto px-4 lg:px-8 py-6 space-y-6 bg-surface-bg">
          {/* Header Row */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-border-subtle">
            <div>
              <div className="flex items-center gap-2 text-label-sm font-label-sm text-text-muted mb-1">
                <span>Admin Console</span>
                <span>/</span>
                <span className="text-primary font-medium">HR მართვა, წვდომების დადასტურება &amp; გვერდების კონტროლი</span>
              </div>
              <h1 className="text-headline-lg font-headline-lg text-text-primary tracking-tight font-bold">
                ადმინისტრატორის კონსოლი — HR &amp; გვერდებზე წვდომა
              </h1>
              <p className="text-body-md text-text-muted mt-0.5">
                ადმინი არეგისტრირებს HR მენეჯერს, უდასტურებს HR-ის მიერ შეყვანილ კადრებს კონკრეტულ გვერდებს, უგზავნის ერთჯერად პაროლს და წყვეტს წვდომას გაშვებისას.
              </p>
            </div>

            <div className="flex items-center flex-wrap gap-2">
              {opsTab === 'staff' && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsFilterPanelOpen(!isFilterPanelOpen)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer shadow-2xs ${
                      isFilterPanelOpen || activeOpsFiltersCount > 0
                        ? 'bg-blue-50 border-primary text-primary'
                        : 'bg-surface-card border-border-subtle text-text-primary hover:bg-slate-50'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">tune</span>
                    <span>ფილტრები</span>
                    {activeOpsFiltersCount > 0 && (
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
                        {activeOpsFiltersCount}
                      </span>
                    )}
                  </button>

                  {activeOpsFiltersCount > 0 && (
                    <button
                      type="button"
                      onClick={resetOpsFilters}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition cursor-pointer"
                      title="ყველა ფილტრის გასუფთავება"
                    >
                      <span className="material-symbols-outlined text-[16px]">filter_alt_off</span>
                      <span>გასუფთავება</span>
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={loadStaffData}
                disabled={loadingStaff}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-card border border-border-subtle text-text-primary hover:bg-slate-50 transition text-xs font-semibold shadow-2xs cursor-pointer disabled:opacity-50"
              >
                <span className={`material-symbols-outlined text-[16px] ${loadingStaff ? 'animate-spin' : ''}`}>
                  autorenew
                </span>
                <span>განახლება</span>
              </button>

              {opsTab === 'staff' && (
                <button
                  type="button"
                  onClick={() =>
                    exportAdminToExcel(selectedList.length > 0 ? selectedList : filteredStaff)
                  }
                  disabled={filteredStaff.length === 0}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50"
                  title={
                    selectedList.length > 0
                      ? `მონიშნული ${selectedList.length} ანგარიშის ექსპორტი Excel (.xlsx) ფორმატში`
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
              )}
            </div>
          </div>

          {/* EXPANDABLE DETAILED ADMIN FILTER PANEL */}
          {opsTab === 'staff' && isFilterPanelOpen && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-[18px]">filter_list</span>
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    დეტალური ფილტრაცია (ადმინისტრატორის კონსოლის ველები)
                  </span>
                </div>
                {(activeOpsFiltersCount > 0 || roleFilter !== 'ALL' || searchQuery.trim()) && (
                  <button
                    type="button"
                    onClick={resetOpsFilters}
                    className="text-xs text-rose-600 hover:text-rose-800 font-semibold cursor-pointer flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[14px]">refresh</span>
                    ყველას გასუფთავება
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">თანამშრომლის სახელი / გვარი:</label>
                  <input
                    type="text"
                    value={afFullName}
                    onChange={(e) => setAfFullName(e.target.value)}
                    placeholder="მაგ: ნინო კალანდაძე"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">პირადი ნომერი (11-ნიშნა):</label>
                  <input
                    type="text"
                    value={afPersonalId}
                    onChange={(e) => setAfPersonalId(e.target.value)}
                    placeholder="მაგ: 01016055443"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">ტელეფონის ნომერი:</label>
                  <input
                    type="text"
                    value={afPhone}
                    onChange={(e) => setAfPhone(e.target.value)}
                    placeholder="მაგ: +995 599..."
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">სამსახურებრივი ელ-ფოსტა:</label>
                  <input
                    type="text"
                    value={afEmail}
                    onChange={(e) => setAfEmail(e.target.value)}
                    placeholder="მაგ: name@debitinfo.ge"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">როლი / პოზიცია:</label>
                  <select
                    value={afRole}
                    onChange={(e) => setAfRole(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                  >
                    <option value="ALL">ყველა როლი</option>
                    <option value="ADMIN">სისტემური ადმინისტრატორი</option>
                    <option value="HR">HR მენეჯერი</option>
                    <option value="ANALYST">ანალიტიკოსი</option>
                    <option value="LEGAL">იურისტი</option>
                    <option value="OPERATOR">კრედიტ მენეჯერი</option>
                    <option value="FIELD_OFFICER">ვიზიტორი</option>
                    <option value="ACCOUNTANT">მთავარი ბუღალტერი</option>
                    <option value="CONTENT_MANAGER">კონტენტ მენეჯერი</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">დეპარტამენტი:</label>
                  <select
                    value={afDepartment}
                    onChange={(e) => setAfDepartment(e.target.value)}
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

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">სისტემური წვდომის სტატუსი:</label>
                  <select
                    value={afAccessStatus}
                    onChange={(e) => setAfAccessStatus(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                  >
                    <option value="ALL">ყველა სტატუსი</option>
                    <option value="ACTIVE">წვდომა აქტიურია (ACTIVE)</option>
                    <option value="PENDING_ADMIN_APPROVAL">წვდომის მოლოდინში</option>
                    <option value="SUSPENDED">წვდომა შეჩერებულია (SUSPENDED)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">HR დასაქმების სტატუსი:</label>
                  <select
                    value={afEmploymentStatus}
                    onChange={(e) => setAfEmploymentStatus(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                  >
                    <option value="ALL">ყველა სტატუსი</option>
                    <option value="ACTIVE">მომუშავე (ACTIVE)</option>
                    <option value="PENDING_APPROVAL">დადასტურების მოლოდინში</option>
                    <option value="ON_LEAVE">შვებულებაში</option>
                    <option value="MATERNITY_LEAVE">დეკრეტი</option>
                    <option value="SICK_LEAVE">ბიულეტინი</option>
                    <option value="TERMINATED">გაშვებული (TERMINATED)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">მინიჭებული გვერდები &amp; პაროლი:</label>
                  <select
                    value={afPageAccess}
                    onChange={(e) => setAfPageAccess(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary"
                  >
                    <option value="ALL">ყველა</option>
                    <option value="HAS_ANY">აქვს მინიჭებული გვერდები</option>
                    <option value="NONE">გვერდები მინიჭებული არაა</option>
                    <option value="NEEDS_REVOCATION">გაშვებულია — გასაუქმებელი წვდომა</option>
                    <option value="TEMP_PASSWORD">აქტიური 1-ჯერადი პაროლი</option>
                    {systemPages.map((pg) => (
                      <option key={pg.path} value={`PAGE:${pg.path}`}>
                        გვერდი: {pg.path} ({pg.label})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 font-semibold mb-1">დამატების თარიღი (დან - მდე):</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={afJoinedFrom}
                      onChange={(e) => setAfJoinedFrom(e.target.value)}
                      className="w-1/2 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary font-mono"
                    />
                    <span className="text-slate-400">-</span>
                    <input
                      type="date"
                      value={afJoinedTo}
                      onChange={(e) => setAfJoinedTo(e.target.value)}
                      className="w-1/2 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-primary font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Success Notification Alert */}
          {actionSuccessMessage && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-body-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-emerald-600 text-[20px]">check_circle</span>
                <span className="font-medium">{actionSuccessMessage}</span>
              </div>
              <button onClick={() => setActionSuccessMessage(null)} className="text-emerald-700 hover:text-emerald-900 cursor-pointer">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          )}

          {/* Urgent Action Banners: Pending Approvals & Terminated Access Alerts */}
          {staffCounts.pending > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-start sm:items-center gap-3">
                <span className="material-symbols-outlined text-amber-600 text-2xl shrink-0">pending_actions</span>
                <div>
                  <div className="font-bold text-sm">
                    HR-ის მიერ დარეგისტრირებული {staffCounts.pending} თანამშრომელი ელოდება დადასტურებას
                  </div>
                  <div className="text-xs text-amber-800">
                    მიანიჭეთ კონკრეტული გვერდებზე წვდომა — ერთჯერადი პაროლი და ლოგინი ავტომატურად გაიგზავნება მათ ელფოსტაზე.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpsTab('staff');
                  setRoleFilter('PENDING');
                }}
                className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer transition"
              >
                დადასტურების რიგის ჩვენება ({staffCounts.pending})
              </button>
            </div>
          )}

          {staffCounts.terminatedAlert > 0 && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-start sm:items-center gap-3">
                <span className="material-symbols-outlined text-rose-600 text-2xl shrink-0">gpp_maybe</span>
                <div>
                  <div className="font-bold text-sm">
                    {staffCounts.terminatedAlert} გაშვებული თანამშრომელი კვლავ ფლობს გვერდებზე წვდომას!
                  </div>
                  <div className="text-xs text-rose-800">
                    HR-მა შეცვალა დასაქმების სტატუსი „გაშვებულზე“ — უსაფრთხოებისთვის შეწყვიტეთ მათი წვდომა კონკრეტულ გვერდებზე.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpsTab('staff');
                  setRoleFilter('TERMINATED_ALERT');
                }}
                className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 cursor-pointer transition"
              >
                წვდომის შეწყვეტის სია ({staffCounts.terminatedAlert})
              </button>
            </div>
          )}

          {/* KPI Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-surface-card rounded-xl border border-border-subtle shadow-sm flex items-center justify-between">
              <div>
                <span className="text-body-sm text-text-muted">სულ ანგარიში</span>
                <div className="text-headline-md font-bold text-text-primary mt-1 font-mono">
                  {staffCounts.total}
                </div>
                <span className="text-xs text-slate-600 font-medium">
                  {staffCounts.admins} ადმინი (CLI) • {staffCounts.hr} HR მენეჯერი
                </span>
              </div>
              <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-2xl">groups</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setOpsTab('staff');
                setRoleFilter('PENDING');
              }}
              className="p-4 bg-surface-card rounded-xl border border-border-subtle shadow-sm flex items-center justify-between text-left hover:border-amber-300 transition cursor-pointer"
            >
              <div>
                <span className="text-body-sm text-text-muted">დადასტურების მოლოდინში</span>
                <div className="text-headline-md font-bold text-amber-700 mt-1 font-mono">
                  {staffCounts.pending}
                </div>
                <span className="text-xs text-text-muted">HR-ის შეყვანილი კადრები</span>
              </div>
              <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                <span className="material-symbols-outlined text-2xl">hourglass_top</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpsTab('staff');
                setRoleFilter('TERMINATED_ALERT');
              }}
              className="p-4 bg-surface-card rounded-xl border border-border-subtle shadow-sm flex items-center justify-between text-left hover:border-rose-300 transition cursor-pointer"
            >
              <div>
                <span className="text-body-sm text-text-muted">გასაუქმებელი წვდომები</span>
                <div className="text-headline-md font-bold text-rose-700 mt-1 font-mono">
                  {staffCounts.terminatedAlert}
                </div>
                <span className="text-xs text-text-muted">HR-ის გაშვებული შტატი</span>
              </div>
              <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700">
                <span className="material-symbols-outlined text-2xl">block</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setOpsTab('emails')}
              className="p-4 bg-surface-card rounded-xl border border-border-subtle shadow-sm flex items-center justify-between text-left hover:border-emerald-300 transition cursor-pointer"
            >
              <div>
                <span className="text-body-sm text-text-muted">გაგზავნილი წერილები</span>
                <div className="text-headline-md font-bold text-emerald-700 mt-1 font-mono">
                  {emailLogs.length}
                </div>
                <span className="text-xs text-text-muted">ერთჯერადი პაროლები &amp; Outbox</span>
              </div>
              <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <span className="material-symbols-outlined text-2xl">mark_email_read</span>
              </div>
            </button>
          </div>

          {opsTab === 'staff' ? (
            <section className="bg-surface-card rounded-2xl border border-border-subtle p-4 sm:p-5 shadow-sm space-y-4">
              {/* Role & Status Tabs */}
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-border-subtle">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { key: 'ALL', label: `ყველა (${staffCounts.total})` },
                    { key: 'HR', label: `HR მენეჯერები (${staffCounts.hr})` },
                    { key: 'ANALYST', label: `ანალიტიკოსები (${staffCounts.analysts})` },
                    { key: 'LEGAL', label: `იურისტები (${staffCounts.legals})` },
                    { key: 'OPERATOR', label: `ქოლ-ცენტრი (${staffCounts.operators})` },
                    { key: 'FIELD_OFFICER', label: `ვიზიტორები (${staffCounts.fieldOfficers})` },
                    { key: 'ACCOUNTANT', label: `ბუღალტერი (${staffCounts.accountants})` },
                    { key: 'CONTENT_MANAGER', label: `კონტენტ მენეჯერი (${staffCounts.contentManagers})` },
                    { key: 'ADMIN', label: `ადმინები (${staffCounts.admins})` },
                    { key: 'PENDING', label: `⏳ მოლოდინში (${staffCounts.pending})` },
                    { key: 'TERMINATED_ALERT', label: `🚫 გასაუქმებელი (${staffCounts.terminatedAlert})` },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setRoleFilter(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        roleFilter === tab.key
                          ? 'bg-primary text-on-primary shadow-2xs'
                          : 'text-text-muted hover:bg-slate-100 hover:text-text-primary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Active Selection Action Banner (HR/CRM Standardized Format) */}
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-blue-50/90 border border-blue-200 text-blue-950 text-xs font-medium animate-fadeIn">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="material-symbols-outlined text-[18px] text-primary">check_circle</span>
                    <span>
                      მონიშნულია <strong className="font-mono">{selectedList.length}</strong> ჩანაწერი — სულ {filteredStaff.length}-დან
                    </span>

                    {selectedIds.length === 1 && selectedList.length === 1 && (() => {
                      const sel = selectedList[0];
                      const selEmpMeta = EMPLOYMENT_STATUS_LABELS[sel.employmentStatus] || {
                        label: sel.employmentStatus || 'ACTIVE',
                        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                      };
                      const selAccessClass =
                        sel.status === 'PENDING_ADMIN_APPROVAL'
                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                          : sel.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-red-50 text-red-800 border-red-200';
                      const selAccessLabel =
                        sel.status === 'PENDING_ADMIN_APPROVAL'
                          ? 'წვდომის მოლოდინში'
                          : sel.status === 'ACTIVE'
                          ? 'წვდომა აქტიურია'
                          : 'წვდომა შეჩერებულია';

                      return (
                        <div className="flex flex-wrap items-center gap-1.5 pl-2.5 border-l border-blue-200/90">
                          <span
                            className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-white border border-blue-200 font-mono font-bold text-primary text-[11px]"
                            title="პირადი ნომერი"
                          >
                            {sel.personalId}
                          </span>
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${selAccessClass}`}>
                            {selAccessLabel}
                          </span>
                          {sel.role !== 'ADMIN' && (
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${selEmpMeta.badgeClass}`}>
                              {selEmpMeta.label}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {selectedIds.length === 1 && selectedList.length === 1 && (() => {
                      const sel = selectedList[0];
                      const isSuperadminAdmin = sel.role === 'ADMIN';
                      const selPages: string[] = Array.isArray(sel.allowedPages) ? sel.allowedPages : [];
                      if (isSuperadminAdmin) {
                        return (
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold"
                            title="ადმინების შექმნა, განახლება და წაშლა ხდება მხოლოდ სუპერადმინის მიერ კოდის/CLI დონეზე"
                          >
                            <span className="material-symbols-outlined text-[14px]">lock</span>
                            <span>სუპერადმინის კოდის დონე</span>
                          </span>
                        );
                      }

                      return (
                        <>
                          {sel.status === 'PENDING_ADMIN_APPROVAL' ? (
                            <button
                              type="button"
                              onClick={() => handleOpenAccessModal(sel, 'approve')}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]">key</span>
                              <span>დადასტურება &amp; პაროლი</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenAccessModal(sel, 'edit')}
                              className="px-3 py-1.5 rounded-lg bg-primary hover:bg-[#0A37CA] text-white font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]">tune</span>
                              <span>გვერდებზე წვდომა ({selPages.length})</span>
                            </button>
                          )}

                          {sel.needsAccessRevocation && (
                            <button
                              type="button"
                              onClick={() => handleQuickRevokeTerminated(sel)}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-[15px]">gpp_bad</span>
                              <span>წვდომის შეწყვეტა</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditStaffModal(sel)}
                            className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-blue-200 text-primary font-bold text-[11px] flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">edit</span>
                            <span>რედაქტირება</span>
                          </button>

                          {sel.status !== 'PENDING_ADMIN_APPROVAL' && (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(sel)}
                              className={`px-3 py-1.5 rounded-lg border font-bold text-[11px] flex items-center gap-1.5 shadow-2xs transition cursor-pointer ${
                                sel.status === 'ACTIVE'
                                  ? 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                                  : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[15px]">
                                {sel.status === 'ACTIVE' ? 'block' : 'check_circle'}
                              </span>
                              <span>{sel.status === 'ACTIVE' ? 'შეჩერება' : 'გააქტიურება'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteStaff(sel)}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-[11px] flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">delete</span>
                            <span>წაშლა</span>
                          </button>
                        </>
                      );
                    })()}

                    <button
                      type="button"
                      onClick={() => exportAdminToExcel(selectedList)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">download</span>
                      <span>მონიშნულის ექსპორტი ({selectedList.length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={clearSelection}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 font-semibold text-[11px] flex items-center gap-1 transition cursor-pointer"
                      title="მონიშვნის გაუქმება"
                    >
                      <span className="material-symbols-outlined text-[14px]">close</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Summary Row (Matching HR & CRM Registry) */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-text-muted px-1">
                <div className="flex items-center gap-2">
                  <span>
                    ნაჩვენებია <strong className="text-text-primary">{paginatedStaff.length}</strong> ჩანაწერი {filteredStaff.length}-დან
                  </span>
                  {activeOpsFiltersCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-primary text-[11px] font-semibold">
                      ფილტრი აქტიურია ({activeOpsFiltersCount})
                    </span>
                  )}
                  <span className="hidden md:inline text-[11px] text-text-muted/80">
                    • ჩანაწერის მონიშვნისას გამოჩნდება ადმინის მოქმედებები • ორმაგი კლიკით იხსნება წვდომების კონტროლი
                  </span>
                </div>
                <span className="font-mono text-[11px]">
                  სულ ანგარიში: <strong className="text-text-primary">{staffList.length}</strong>
                </span>
              </div>

              {/* Standardized Staff Data Table with Left Checkboxes */}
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
                      <th className="py-3 px-4">სისტემური წვდომა &amp; HR სტატუსი</th>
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
                          ანგარიშების რეესტრი იტვირთება...
                        </td>
                      </tr>
                    )}

                    {!loadingStaff && paginatedStaff.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-text-muted">
                          <span className="material-symbols-outlined text-3xl text-slate-300 block mx-auto mb-2">
                            person_off
                          </span>
                          თანამშრომელი ვერ მოიძებნა მითითებული ფილტრით
                        </td>
                      </tr>
                    )}

                    {!loadingStaff &&
                      paginatedStaff.map((staff) => {
                        const isSelected = selectedIds.includes(staff.id);
                        const isSuperadminManagedAdmin = staff.role === 'ADMIN';
                        const empStatusMeta = EMPLOYMENT_STATUS_LABELS[staff.employmentStatus] || {
                          label: staff.employmentStatus || 'ACTIVE',
                          badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                        };
                        const allowedPagesList: string[] = Array.isArray(staff.allowedPages) ? staff.allowedPages : [];
                        const roleBadgeStyle: Record<string, { cls: string; icon: string }> = {
                          ADMIN: { cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', icon: 'admin_panel_settings' },
                          HR: { cls: 'bg-indigo-50 text-indigo-800 border-indigo-200', icon: 'diversity_3' },
                          ANALYST: { cls: 'bg-blue-50 text-primary border-blue-200', icon: 'query_stats' },
                          OPERATOR: { cls: 'bg-purple-50 text-purple-800 border-purple-200', icon: 'headset_mic' },
                          FIELD_OFFICER: { cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: 'pin_drop' },
                          LEGAL: { cls: 'bg-rose-50 text-rose-800 border-rose-200', icon: 'gavel' },
                          ACCOUNTANT: { cls: 'bg-teal-50 text-teal-800 border-teal-200', icon: 'account_balance_wallet' },
                          CONTENT_MANAGER: { cls: 'bg-violet-50 text-violet-800 border-violet-200', icon: 'edit_document' },
                        };
                        const rb = roleBadgeStyle[staff.role];

                        return (
                          <tr
                            key={staff.id}
                            onClick={() => toggleSelect(staff.id)}
                            onDoubleClick={() => {
                              if (!isSuperadminManagedAdmin) {
                                handleOpenAccessModal(
                                  staff,
                                  staff.status === 'PENDING_ADMIN_APPROVAL' ? 'approve' : 'edit',
                                );
                              }
                            }}
                            className={`cursor-pointer transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-blue-50/80 hover:bg-blue-100/70 font-medium'
                                : staff.needsAccessRevocation
                                ? 'bg-rose-50/40 hover:bg-rose-50/70'
                                : staff.status === 'PENDING_ADMIN_APPROVAL'
                                ? 'bg-amber-50/35 hover:bg-amber-50/70'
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
                                  name={staff.fullName || staff.email}
                                  size="sm"
                                  rounded="full"
                                />
                                <div className="flex flex-col">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-text-primary">{staff.fullName}</span>
                                    {staff.mustChangePassword && (
                                      <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                                        1-ჯერადი პაროლი
                                      </span>
                                    )}
                                  </div>
                                  {staff.registeredByHrName && (
                                    <span className="text-[10px] text-indigo-700">
                                      HR: {staff.registeredByHrName}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-4">
                              <div className="flex flex-col gap-0.5 items-start">
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold inline-flex items-center gap-1 ${
                                    rb?.cls || 'bg-slate-100 text-slate-800 border-slate-200'
                                  }`}
                                >
                                  {rb && (
                                    <span className="material-symbols-outlined text-[13px]">{rb.icon}</span>
                                  )}
                                  {ROLE_LABELS_KA[staff.role] || staff.role}
                                </span>
                                <span className="text-text-muted text-[11px]">
                                  {staff.department} • Ext: #{staff.internalExt}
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

                            <td className="py-3 px-4 text-slate-600 font-mono">
                              <span className="inline-flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[14px] text-slate-400">
                                  mail
                                </span>
                                {staff.email}
                              </span>
                            </td>

                            <td className="py-3 px-4">
                              <div className="flex flex-col gap-1 items-start">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {staff.status === 'PENDING_ADMIN_APPROVAL' ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                      წვდომის მოლოდინში
                                    </span>
                                  ) : staff.status === 'ACTIVE' ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                      წვდომა აქტიურია
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-800 border border-red-200 text-[11px] font-semibold">
                                      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                      წვდომა შეჩერებულია
                                    </span>
                                  )}

                                  {!isSuperadminManagedAdmin && (
                                    <span
                                      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold ${empStatusMeta.badgeClass}`}
                                      title={staff.terminationReason || undefined}
                                    >
                                      {empStatusMeta.label}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1 flex-wrap">
                                  {allowedPagesList.length === 0 ? (
                                    <span className="text-[10px] text-text-muted italic">გვერდები მინიჭებული არაა</span>
                                  ) : (
                                    <>
                                      {allowedPagesList.slice(0, 3).map((pg) => (
                                        <span
                                          key={pg}
                                          className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-mono"
                                        >
                                          {pg}
                                        </span>
                                      ))}
                                      {allowedPagesList.length > 3 && (
                                        <span className="text-[10px] text-primary font-semibold">
                                          +{allowedPagesList.length - 3}
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>

                                {staff.needsAccessRevocation && (
                                  <div className="text-[10px] font-bold text-rose-700 flex items-center gap-1">
                                    <span className="material-symbols-outlined text-[13px]">warning</span>
                                    გაშვებულია HR-ის მიერ — შეწყვიტეთ წვდომა
                                  </div>
                                )}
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

              {/* Pagination Footer (HR & CRM Standardized) */}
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
          ) : (
            /* EMAIL OUTBOX AUDIT TABLE */
            <div className="bg-surface-card rounded-xl border border-border-subtle p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border-subtle pb-3">
                <div>
                  <h2 className="font-bold text-text-primary text-base">
                    გაგზავნილი ერთჯერადი პაროლებისა და შეტყობინებების ჟურნალი (Email Outbox)
                  </h2>
                  <p className="text-xs text-text-muted">
                    უსაფრთხოების მიზნით პაროლები ჟურნალში დაფარულია — გარე SMTP პარამეტრების გარეშე იწერება SANDBOX_LOGGED სტატუსით.
                  </p>
                </div>
                <span className="text-xs font-mono text-text-muted">{emailLogs.length} ჩანაწერი</span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-border-subtle">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-border-subtle text-label-md font-label-md text-text-muted uppercase tracking-wider">
                      <th className="py-3 px-4">თარიღი</th>
                      <th className="py-3 px-4">მიმღები (ელფოსტა)</th>
                      <th className="py-3 px-4">თემა &amp; ტექსტი</th>
                      <th className="py-3 px-4">მიწოდება</th>
                      <th className="py-3 px-4">გამგზავნი</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-sm bg-white">
                    {emailLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-text-muted">
                          ელფოსტის გაგზავნის ჩანაწერები ჯერ არ არის
                        </td>
                      </tr>
                    ) : (
                      emailLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono text-xs text-text-muted whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString('ka-GE')}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-text-primary">{log.recipientName}</div>
                            <div className="font-mono text-xs text-text-muted">{log.toEmail}</div>
                          </td>
                          <td className="py-3 px-4 max-w-md">
                            <div className="font-semibold text-xs text-text-primary">{log.subject}</div>
                            <div className="text-xs text-text-muted whitespace-pre-line line-clamp-3 mt-0.5">
                              {log.bodyText}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                log.deliveryStatus === 'SENT_SMTP'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : log.deliveryStatus === 'SANDBOX_LOGGED'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-rose-50 text-rose-800 border-rose-200'
                              }`}
                            >
                              {log.deliveryStatus}
                            </span>
                            {log.errorMessage && (
                              <div className="text-[11px] text-rose-600 mt-1">{log.errorMessage}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-text-primary">
                            {log.sentByName || 'System Admin'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: REGISTER NEW HR MANAGER (Admin -> HR hierarchy) */}
      {/* ========================================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity" onClick={() => setIsAddModalOpen(false)} />
          <div className="relative bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-border-subtle z-10 space-y-5 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                  <span className="material-symbols-outlined text-2xl">diversity_3</span>
                </div>
                <div>
                  <h3 className="font-bold text-text-primary text-body-lg">
                    ახალი HR მენეჯერის რეგისტრაცია
                  </h3>
                  <p className="text-xs text-text-muted">
                    ადმინი არეგისტრირებს HR მენეჯერს; HR მენეჯერი კი — კომპანიის თანამშრომლებს.
                  </p>
                </div>
              </div>
              <button onClick={() => setIsAddModalOpen(false)} className="text-text-muted hover:text-text-primary cursor-pointer">
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <form onSubmit={handleCreateHrManager} className="space-y-4">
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
                    placeholder="მაგ: ნინო"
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
                    placeholder="მაგ: კალანდაძე"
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
                    placeholder="01016055443"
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
                    placeholder="hr.new@debitinfo.ge"
                    className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm font-mono focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-primary mb-1">ტელეფონი</label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm font-mono focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-primary mb-1">დეპარტამენტი</label>
                  <input
                    type="text"
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-text-primary mb-1">იურიდიული მისამართი</label>
                  <input
                    type="text"
                    value={newLegalAddress}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewLegalAddress(val);
                      if (isSameAddress) setNewActualAddress(val);
                    }}
                    placeholder="მაგ: თბილისი, ჭავჭავაძის გამზ. 14"
                    className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-text-primary">ფაქტობრივი მისამართი</label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-text-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isSameAddress}
                        onChange={(e) => {
                          setIsSameAddress(e.target.checked);
                          if (e.target.checked) setNewActualAddress(newLegalAddress);
                        }}
                      />
                      <span>ემთხვევა იურიდიულს</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    disabled={isSameAddress}
                    value={isSameAddress ? newLegalAddress : newActualAddress}
                    onChange={(e) => setNewActualAddress(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm disabled:bg-slate-50"
                  />
                </div>
              </div>

              <div className="p-3 bg-indigo-50/60 border border-indigo-200 rounded-xl space-y-2">
                <div className="text-xs font-bold text-indigo-900">HR-ის საწყისი გვერდებზე წვდომა:</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {(systemPages.length > 0
                    ? systemPages.filter((p) => p.roleGroup === 'HR')
                    : [{ path: '/hr', label: 'კადრების დოსიე & HR', group: 'HR', roleGroup: 'HR', description: 'თანამშრომელთა რეგისტრაცია და სტატუსები' }]
                  ).map((pg) => (
                    <label
                      key={pg.path}
                      className="flex items-start gap-2 p-2 rounded-lg bg-white border border-indigo-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={newHrAllowedPages.includes(pg.path)}
                        onChange={() => toggleAccessPage(pg.path, newHrAllowedPages, setNewHrAllowedPages)}
                        className="mt-0.5"
                      />
                      <div className="text-xs">
                        <div className="font-semibold text-text-primary">{pg.label}</div>
                        <div className="font-mono text-[11px] text-text-muted">{pg.path}</div>
                      </div>
                    </label>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-indigo-900 font-medium pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newHrSendEmail}
                    onChange={(e) => setNewHrSendEmail(e.target.checked)}
                  />
                  <span>ავტომატურად დაგენერირდეს ერთჯერადი პაროლი და გაიგზავნოს ელფოსტაზე</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-border-subtle text-text-muted hover:bg-slate-100 text-body-sm font-medium cursor-pointer"
                >
                  გაუქმება
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-body-sm shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting && <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                  <span>HR მენეჯერის შექმნა &amp; პაროლის გაგზავნა</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: EDIT NON-ADMIN EMPLOYEE METADATA */}
      {/* ========================================================================= */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity" onClick={() => setEditingStaff(null)} />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-border-subtle z-10 space-y-5 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div>
                <h3 className="font-bold text-text-primary text-body-lg">
                  თანამშრომლის რედაქტირება
                </h3>
                <p className="text-xs text-text-muted">{editingStaff.fullName} ({editingStaff.email})</p>
              </div>
              <button onClick={() => setEditingStaff(null)} className="text-text-muted hover:text-text-primary cursor-pointer">
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-text-primary mb-1">
                  საოპერაციო როლი &amp; დეპარტამენტი <span className="text-red-500">*</span>
                </label>
                <select
                  value={editRole}
                  onChange={(e) => {
                    const selectedRole = e.target.value;
                    setEditRole(selectedRole);
                    const opt = STAFF_ROLE_OPTIONS.find((o) => o.role === selectedRole);
                    if (opt) {
                      setEditDepartment(opt.department);
                    }
                  }}
                  className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary cursor-pointer font-medium text-text-primary"
                >
                  {STAFF_ROLE_OPTIONS.map((opt) => (
                    <option key={opt.role} value={opt.role}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-primary mb-1">იურიდიული მისამართი</label>
                <input
                  type="text"
                  value={editLegalAddress}
                  onChange={(e) => setEditLegalAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-primary mb-1">ფაქტობრივი მისამართი</label>
                <input
                  type="text"
                  value={editActualAddress}
                  onChange={(e) => setEditActualAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-primary mb-1">ანგარიშის სტატუსი</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-body-sm focus:outline-none focus:border-primary"
                >
                  <option value="ACTIVE">აქტიური (ACTIVE)</option>
                  <option value="SUSPENDED">შეჩერებული (SUSPENDED)</option>
                  <option value="PENDING_ADMIN_APPROVAL">მოლოდინში (PENDING_ADMIN_APPROVAL)</option>
                </select>
              </div>

              {/* Contact Person Accordion */}
              <div className="border border-border-subtle rounded-xl overflow-hidden bg-surface-bg/40">
                <button
                  type="button"
                  onClick={() => setIsEditContactSectionOpen(!isEditContactSectionOpen)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between transition cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-[16px] text-primary">contacts</span>
                    <span className="text-xs font-bold text-text-primary">საკონტაქტო პირი</span>
                  </div>
                  <span className={`material-symbols-outlined text-base ${isEditContactSectionOpen ? 'rotate-180 text-primary' : ''}`}>
                    expand_more
                  </span>
                </button>

                {isEditContactSectionOpen && (
                  <div className="p-3.5 space-y-2.5 bg-white border-t border-border-subtle">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editContactFirstName}
                        onChange={(e) => setEditContactFirstName(e.target.value)}
                        placeholder="სახელი"
                        className="w-full px-2.5 py-1.5 bg-white border border-border-subtle rounded-lg text-xs"
                      />
                      <input
                        type="text"
                        value={editContactLastName}
                        onChange={(e) => setEditContactLastName(e.target.value)}
                        placeholder="გვარი"
                        className="w-full px-2.5 py-1.5 bg-white border border-border-subtle rounded-lg text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="tel"
                        value={editContactPhone}
                        onChange={(e) => setEditContactPhone(e.target.value)}
                        placeholder="ტელეფონი"
                        className="w-full px-2.5 py-1.5 bg-white border border-border-subtle rounded-lg text-xs font-mono"
                      />
                      <input
                        type="email"
                        value={editContactEmail}
                        onChange={(e) => setEditContactEmail(e.target.value)}
                        placeholder="ელფოსტა"
                        className="w-full px-2.5 py-1.5 bg-white border border-border-subtle rounded-lg text-xs font-mono"
                      />
                    </div>
                    <input
                      type="text"
                      value={editContactAddress}
                      onChange={(e) => setEditContactAddress(e.target.value)}
                      placeholder="მისამართი"
                      className="w-full px-2.5 py-1.5 bg-white border border-border-subtle rounded-lg text-xs"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border-subtle">
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="px-4 py-2 rounded-lg border border-border-subtle text-text-muted hover:bg-slate-100 text-body-sm font-medium cursor-pointer"
              >
                გაუქმება
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={handleUpdateStaff}
                className="px-5 py-2 rounded-lg bg-primary hover:bg-[#0A37CA] text-white font-semibold text-body-sm shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isUpdating && <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                <span>შენახვა</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: APPROVE HR EMPLOYEE OR EDIT PER-PAGE ACCESSES */}
      {/* ========================================================================= */}
      {accessModalStaff && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setAccessModalStaff(null)} />
          <div className="relative bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-border-subtle z-10 space-y-5 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle">
              <div>
                <h3 className="font-bold text-text-primary text-lg">
                  {accessModalMode === 'approve'
                    ? 'თანამშრომლის დადასტურება, გვერდების მინიჭება & ერთჯერადი პაროლი'
                    : 'კონკრეტულ გვერდებზე წვდომის მართვა'}
                </h3>
                <p className="text-xs text-text-muted mt-0.5">
                  {accessModalStaff.fullName} ({accessModalStaff.email}) • {ROLE_LABELS_KA[accessModalStaff.role] || accessModalStaff.role}
                </p>
              </div>
              <button onClick={() => setAccessModalStaff(null)} className="text-text-muted hover:text-text-primary cursor-pointer">
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            {accessModalStaff.employmentStatus === 'TERMINATED' && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <strong>HR სტატუსი: გაშვებული (TERMINATED)</strong>
                  {accessModalStaff.terminationReason && ` — ${accessModalStaff.terminationReason}`}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAccessSelectedPages([]);
                    setAccessUserStatus('SUSPENDED');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold shrink-0 cursor-pointer"
                >
                  ყველა გვერდის გაუქმება + შეჩერება
                </button>
              </div>
            )}

            <form onSubmit={handleSaveAccessModal} className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-bold text-text-primary">
                  აირჩიეთ კონკრეტული გვერდები ({accessSelectedPages.length} მონიშნული):
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAccessSelectedPages(ROLE_DEFAULT_PAGES[accessModalStaff.role] || [])}
                    className="px-2.5 py-1 rounded-md bg-blue-50 text-primary border border-blue-200 text-[11px] font-semibold cursor-pointer hover:bg-blue-100"
                  >
                    როლის სტანდარტული გვერდები
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccessSelectedPages([])}
                    className="px-2.5 py-1 rounded-md bg-slate-100 text-text-muted text-[11px] font-semibold cursor-pointer hover:bg-slate-200"
                  >
                    ყველას მოხსნა
                  </button>
                </div>
              </div>

              <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                {Object.entries(groupedSystemPages).map(([groupName, pages]) => (
                  <div key={groupName} className="p-3 rounded-xl bg-slate-50/70 border border-border-subtle space-y-2">
                    <div className="text-xs font-bold text-slate-700 uppercase tracking-wider">{groupName}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {pages.map((pg) => {
                        const checked = accessSelectedPages.includes(pg.path);
                        return (
                          <label
                            key={pg.path}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                              checked
                                ? 'bg-blue-50/70 border-primary/40 shadow-2xs'
                                : 'bg-white border-border-subtle hover:bg-slate-50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAccessPage(pg.path, accessSelectedPages, setAccessSelectedPages)}
                              className="mt-0.5 rounded text-primary"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-text-primary">{pg.label}</div>
                              <div className="text-[11px] font-mono text-primary truncate">{pg.path}</div>
                              <div className="text-[11px] text-text-muted leading-tight mt-0.5">{pg.description}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {accessModalMode === 'approve' ? (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs text-emerald-900">
                  <div className="font-bold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-emerald-700">mail_lock</span>
                    დადასტურებისას ავტომატურად შეიქმნება ერთჯერადი შემთხვევითი პაროლი
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={accessSendEmail}
                      onChange={(e) => setAccessSendEmail(e.target.checked)}
                    />
                    <span>ლოგინისა და ერთჯერადი პაროლის გაგზავნა ელფოსტაზე ({accessModalStaff.email})</span>
                  </label>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-text-primary mb-1">
                      სისტემური წვდომის სტატუსი
                    </label>
                    <select
                      value={accessUserStatus}
                      onChange={(e) => setAccessUserStatus(e.target.value as 'ACTIVE' | 'SUSPENDED')}
                      className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-sm"
                    >
                      <option value="ACTIVE">აქტიური (ACTIVE)</option>
                      <option value="SUSPENDED">წვდომა შეჩერებულია (SUSPENDED)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-text-primary mb-1">
                      შენიშვნა (არასავალდებულო)
                    </label>
                    <input
                      type="text"
                      value={accessNote}
                      onChange={(e) => setAccessNote(e.target.value)}
                      placeholder="მაგ: გათავისუფლების გამო წვდომა შეწყდა"
                      className="w-full px-3 py-2 bg-white border border-border-subtle rounded-lg text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={() => setAccessModalStaff(null)}
                  className="px-4 py-2 rounded-lg border border-border-subtle text-text-muted hover:bg-slate-100 text-body-sm font-medium cursor-pointer"
                >
                  გაუქმება
                </button>
                <button
                  type="submit"
                  disabled={isSavingAccess}
                  className="px-5 py-2 rounded-lg bg-primary hover:bg-[#0A37CA] text-white font-semibold text-body-sm shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSavingAccess && <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                  <span>
                    {accessModalMode === 'approve'
                      ? 'დადასტურება & პაროლის გაგზავნა'
                      : 'წვდომების შენახვა'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: ONE-TIME GENERATED CREDENTIALS CONFIRMATION */}
      {/* ========================================================================= */}
      {issuedCredentialsResult && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" onClick={() => setIssuedCredentialsResult(null)} />
          <div className="relative bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-emerald-200 z-10 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-emerald-600 text-3xl">mark_email_read</span>
                <div>
                  <h3 className="font-bold text-text-primary text-base">
                    ერთჯერადი პაროლი &amp; ლოგინი გენერირებულია
                  </h3>
                  <p className="text-xs text-text-muted">{issuedCredentialsResult.fullName}</p>
                </div>
              </div>
              <button
                onClick={() => setIssuedCredentialsResult(null)}
                className="text-text-muted hover:text-text-primary cursor-pointer"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-border-subtle space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted text-xs">ელფოსტა (Login):</span>
                <span className="font-mono font-bold text-text-primary">{issuedCredentialsResult.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-muted text-xs">პირადი ნომერი (PIN):</span>
                <span className="font-mono font-bold text-text-primary">{issuedCredentialsResult.personalId}</span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle">
                <span className="text-text-muted text-xs">ერთჯერადი პაროლი:</span>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-mono font-bold">
                    {issuedCredentialsResult.tempPassword}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(issuedCredentialsResult.tempPassword);
                    }}
                    className="px-2 py-1 rounded bg-white border border-border-subtle text-xs hover:bg-slate-100 cursor-pointer"
                  >
                    კოპირება
                  </button>
                </div>
              </div>
            </div>

            {issuedCredentialsResult.emailDelivery && (
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between gap-2">
                <span>ელფოსტის სტატუსი ({issuedCredentialsResult.emailDelivery.toEmail}):</span>
                <span className="font-mono font-bold">{issuedCredentialsResult.emailDelivery.deliveryStatus}</span>
              </div>
            )}

            <div className="space-y-1">
              <div className="text-xs font-semibold text-text-muted">მინიჭებული გვერდები:</div>
              <div className="flex flex-wrap gap-1">
                {issuedCredentialsResult.allowedPages.map((pg) => (
                  <span key={pg} className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-xs font-mono">
                    {pg}
                  </span>
                ))}
              </div>
            </div>

            <div className="text-[11px] text-text-muted">
              პირველი შესვლისას სისტემა მოსთხოვს თანამშრომელს ამ ერთჯერადი პაროლის შეცვლას.
            </div>

            <div className="flex justify-end pt-2 border-t border-border-subtle">
              <button
                type="button"
                onClick={() => setIssuedCredentialsResult(null)}
                className="px-5 py-2 rounded-lg bg-primary text-white text-sm font-semibold cursor-pointer hover:bg-[#0A37CA]"
              >
                დახურვა
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
