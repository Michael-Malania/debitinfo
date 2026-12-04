'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authService, opsBackendService, SystemPageDefItem } from '@/services';
import { HrStaffAvatar } from '@/components/hr/HrStaffAvatar';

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
      setStaffList(staffData || []);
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

  // Filtered staff list
  const filteredStaff = staffList.filter((s) => {
    let matchesRole = true;
    if (roleFilter === 'PENDING') {
      matchesRole = s.status === 'PENDING_ADMIN_APPROVAL';
    } else if (roleFilter === 'TERMINATED_ALERT') {
      matchesRole = Boolean(s.needsAccessRevocation);
    } else if (roleFilter !== 'ALL') {
      matchesRole = s.role === roleFilter;
    }
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      s.fullName?.toLowerCase().includes(q) ||
      s.email?.toLowerCase().includes(q) ||
      s.personalId?.includes(q) ||
      s.department?.toLowerCase().includes(q);
    return matchesRole && matchesSearch;
  });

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
              <Link href="/hr" title="კადრების დოსიე (HR)" className="w-10 h-10 rounded-xl flex items-center justify-center text-indigo-600 hover:bg-slate-100">
                <span className="material-symbols-outlined text-[20px]">folder_shared</span>
              </Link>
              <Link href="/accountant" title="ბუღალტერია" className="w-10 h-10 rounded-xl flex items-center justify-center text-emerald-700 hover:bg-slate-100">
                <span className="material-symbols-outlined text-[20px]">account_balance_wallet</span>
              </Link>
              <Link href="/analyst" title="ანალიტიკა & Excel" className="w-10 h-10 rounded-xl flex items-center justify-center text-sky-600 hover:bg-slate-100">
                <span className="material-symbols-outlined text-[20px]">query_stats</span>
              </Link>
              <Link href="/crm" title="ქოლ-ცენტრი & CRM" className="w-10 h-10 rounded-xl flex items-center justify-center text-purple-600 hover:bg-slate-100">
                <span className="material-symbols-outlined text-[20px]">headset_mic</span>
              </Link>
              <Link href="/field-officer" title="საველე ვიზიტები" className="w-10 h-10 rounded-xl flex items-center justify-center text-amber-600 hover:bg-slate-100">
                <span className="material-symbols-outlined text-[20px]">pin_drop</span>
              </Link>
              <Link href="/legal" title="იურიდიული საქმეები" className="w-10 h-10 rounded-xl flex items-center justify-center text-rose-600 hover:bg-slate-100">
                <span className="material-symbols-outlined text-[20px]">gavel</span>
              </Link>
              <Link href="/content-manager" title="კონტენტ მენეჯერი (CMS)" className="w-10 h-10 rounded-xl flex items-center justify-center text-violet-600 hover:bg-slate-100">
                <span className="material-symbols-outlined text-[20px]">edit_document</span>
              </Link>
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

                    <div className="pt-3 pb-1 px-3 text-[10px] font-semibold text-text-muted uppercase tracking-wider">
                      პორტალები
                    </div>

                    <Link
                      href="/hr"
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-slate-700 hover:text-primary hover:bg-slate-50 transition text-sm font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[19px] text-indigo-600">folder_shared</span>
                        <span>კადრების დოსიე (HR)</span>
                      </div>
                      <span className="material-symbols-outlined text-text-muted text-[16px]">open_in_new</span>
                    </Link>

                    <Link
                      href="/accountant"
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-slate-700 hover:text-primary hover:bg-slate-50 transition text-sm font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[19px] text-emerald-700">account_balance_wallet</span>
                        <span>ბუღალტერია</span>
                      </div>
                      <span className="material-symbols-outlined text-text-muted text-[16px]">open_in_new</span>
                    </Link>

                    <Link
                      href="/analyst"
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-slate-700 hover:text-primary hover:bg-slate-50 transition text-sm font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[19px] text-sky-600">query_stats</span>
                        <span>ანალიტიკა &amp; Excel</span>
                      </div>
                      <span className="material-symbols-outlined text-text-muted text-[16px]">open_in_new</span>
                    </Link>

                    <Link
                      href="/crm"
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-slate-700 hover:text-primary hover:bg-slate-50 transition text-sm font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[19px] text-purple-600">headset_mic</span>
                        <span>ქოლ-ცენტრი &amp; CRM</span>
                      </div>
                      <span className="material-symbols-outlined text-text-muted text-[16px]">open_in_new</span>
                    </Link>

                    <Link
                      href="/field-officer"
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-slate-700 hover:text-primary hover:bg-slate-50 transition text-sm font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[19px] text-amber-600">pin_drop</span>
                        <span>საველე ვიზიტები</span>
                      </div>
                      <span className="material-symbols-outlined text-text-muted text-[16px]">open_in_new</span>
                    </Link>

                    <Link
                      href="/legal"
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-slate-700 hover:text-primary hover:bg-slate-50 transition text-sm font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[19px] text-rose-600">gavel</span>
                        <span>იურიდიული საქმეები</span>
                      </div>
                      <span className="material-symbols-outlined text-text-muted text-[16px]">open_in_new</span>
                    </Link>

                    <Link
                      href="/content-manager"
                      className="flex items-center justify-between px-3 py-2 rounded-lg text-slate-700 hover:text-primary hover:bg-slate-50 transition text-sm font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <span className="material-symbols-outlined text-[19px] text-violet-600">edit_document</span>
                        <span>კონტენტ მენეჯერი (CMS)</span>
                      </div>
                      <span className="material-symbols-outlined text-text-muted text-[16px]">open_in_new</span>
                    </Link>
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

            <div className="flex items-center gap-3 flex-wrap">
              <button
                onClick={loadStaffData}
                disabled={loadingStaff}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-surface-card border border-border-subtle text-text-primary hover:bg-slate-50 transition text-body-sm font-medium shadow-sm cursor-pointer disabled:opacity-50"
              >
                <span className={`material-symbols-outlined text-[18px] ${loadingStaff ? 'animate-spin' : ''}`}>
                  autorenew
                </span>
                <span>განახლება</span>
              </button>

              <button
                onClick={() => setIsAddModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-all shadow-md shadow-indigo-500/20 active:scale-95 text-body-sm font-semibold cursor-pointer"
              >
                <span className="material-symbols-outlined text-[19px]">person_add</span>
                <span>+ HR მენეჯერის რეგისტრაცია</span>
              </button>
            </div>
          </div>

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
            <div className="bg-surface-card rounded-xl border border-border-subtle p-5 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[
                    { key: 'ALL', label: `ყველა (${staffCounts.total})` },
                    { key: 'PENDING', label: `⏳ მოლოდინში (${staffCounts.pending})` },
                    { key: 'TERMINATED_ALERT', label: `🚫 გასაუქმებელი (${staffCounts.terminatedAlert})` },
                    { key: 'HR', label: `HR მენეჯერები (${staffCounts.hr})` },
                    { key: 'ANALYST', label: `ანალიტიკოსები (${staffCounts.analysts})` },
                    { key: 'OPERATOR', label: `ქოლ-ცენტრი (${staffCounts.operators})` },
                    { key: 'FIELD_OFFICER', label: `ვიზიტორები (${staffCounts.fieldOfficers})` },
                    { key: 'LEGAL', label: `იურისტები (${staffCounts.legals})` },
                    { key: 'ACCOUNTANT', label: `ბუღალტერი (${staffCounts.accountants})` },
                    { key: 'CONTENT_MANAGER', label: `CMS (${staffCounts.contentManagers})` },
                    { key: 'ADMIN', label: `ადმინები (${staffCounts.admins})` },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => setRoleFilter(tab.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        roleFilter === tab.key
                          ? 'bg-primary text-white shadow-xs'
                          : 'bg-slate-100 text-text-muted hover:text-text-primary'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <span className="text-xs text-text-muted font-mono shrink-0">
                  ნაჩვენებია: {filteredStaff.length} ანგარიში
                </span>
              </div>

              {/* Staff Data Table */}
              <div className="overflow-x-auto rounded-lg border border-border-subtle shadow-2xs">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-border-subtle text-label-md font-label-md text-text-muted uppercase tracking-wider">
                      <th className="py-3 px-4">თანამშრომელი &amp; ელფოსტა</th>
                      <th className="py-3 px-4">პირადი №</th>
                      <th className="py-3 px-4">როლი &amp; დეპარტამენტი</th>
                      <th className="py-3 px-4">დასაქმება (HR) &amp; გვერდები</th>
                      <th className="py-3 px-4 text-right">ადმინისტრატორის მოქმედება</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-body-md font-body-md bg-white">
                    {filteredStaff.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-text-muted text-body-sm">
                          თანამშრომელი ვერ მოიძებნა მითითებული ფილტრით
                        </td>
                      </tr>
                    ) : (
                      filteredStaff.map((staff) => {
                        const isSuperadminManagedAdmin = staff.role === 'ADMIN';
                        const empStatusMeta = EMPLOYMENT_STATUS_LABELS[staff.employmentStatus] || {
                          label: staff.employmentStatus || 'ACTIVE',
                          badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                        };
                        const allowedPagesList: string[] = Array.isArray(staff.allowedPages) ? staff.allowedPages : [];

                        let roleBadge = (
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200 text-xs font-semibold">
                            {ROLE_LABELS_KA[staff.role] || staff.role}
                          </span>
                        );

                        if (staff.role === 'ADMIN') {
                          roleBadge = (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">admin_panel_settings</span>
                              ადმინისტრატორი
                            </span>
                          );
                        } else if (staff.role === 'HR') {
                          roleBadge = (
                            <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-semibold inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">diversity_3</span>
                              HR მენეჯერი
                            </span>
                          );
                        } else if (staff.role === 'ANALYST') {
                          roleBadge = (
                            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-primary border border-blue-200 text-xs font-semibold inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">query_stats</span>
                              ანალიტიკოსი
                            </span>
                          );
                        } else if (staff.role === 'OPERATOR') {
                          roleBadge = (
                            <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-800 border border-purple-200 text-xs font-semibold inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">headset_mic</span>
                              კრედიტ მენეჯერი
                            </span>
                          );
                        } else if (staff.role === 'FIELD_OFFICER') {
                          roleBadge = (
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">pin_drop</span>
                              ვიზიტორი
                            </span>
                          );
                        } else if (staff.role === 'LEGAL') {
                          roleBadge = (
                            <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-xs font-semibold inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">gavel</span>
                              იურისტი
                            </span>
                          );
                        } else if (staff.role === 'ACCOUNTANT') {
                          roleBadge = (
                            <span className="px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-xs font-semibold inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">account_balance_wallet</span>
                              ბუღალტერი
                            </span>
                          );
                        } else if (staff.role === 'CONTENT_MANAGER') {
                          roleBadge = (
                            <span className="px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200 text-xs font-semibold inline-flex items-center gap-1">
                              <span className="material-symbols-outlined text-[13px]">edit_document</span>
                              კონტენტ მენეჯერი
                            </span>
                          );
                        }

                        return (
                          <tr
                            key={staff.id}
                            className={`transition-colors ${
                              staff.needsAccessRevocation
                                ? 'bg-rose-50/40 hover:bg-rose-50/70'
                                : staff.status === 'PENDING_ADMIN_APPROVAL'
                                ? 'bg-amber-50/35 hover:bg-amber-50/70'
                                : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                <HrStaffAvatar
                                  photoUrl={staff.photoUrl || staff.staffProfile?.photoUrl}
                                  name={staff.fullName || staff.email}
                                  size="sm"
                                  rounded="full"
                                />
                                <div>
                                  <div className="font-semibold text-text-primary text-body-sm flex items-center gap-1.5 flex-wrap">
                                    <span>{staff.fullName}</span>
                                    {staff.mustChangePassword && (
                                      <span className="px-1.5 py-0.2 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                                        1-ჯერადი პაროლი
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[12px] text-text-muted font-mono">{staff.email}</div>
                                  {staff.registeredByHrName && (
                                    <div className="text-[11px] text-indigo-700 mt-0.5">
                                      დაარეგისტრირა HR-მა: {staff.registeredByHrName}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-[13px] font-bold text-text-primary">
                              {staff.personalId}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="space-y-1">
                                {roleBadge}
                                <div className="text-xs text-text-primary font-medium">{staff.department}</div>
                                <div className="text-[11px] text-text-muted font-mono">Ext: #{staff.internalExt}</div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 space-y-1.5">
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

                              {/* Allowed pages chips */}
                              <div className="flex items-center gap-1 flex-wrap">
                                {allowedPagesList.length === 0 ? (
                                  <span className="text-[11px] text-text-muted italic">გვერდები მინიჭებული არაა</span>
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
                                <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
                                  <span className="material-symbols-outlined text-[13px]">warning</span>
                                  გაშვებულია HR-ის მიერ — შეწყვიტეთ გვერდებზე წვდომა
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              {isSuperadminManagedAdmin ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 text-xs font-semibold"
                                  title="ადმინების შექმნა, განახლება და წაშლა ხდება მხოლოდ სუპერადმინის მიერ კოდის/CLI დონეზე (npm run admin:*)"
                                >
                                  <span className="material-symbols-outlined text-[15px]">lock</span>
                                  <span>სუპერადმინის კოდის დონე</span>
                                </span>
                              ) : (
                                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                  {staff.status === 'PENDING_ADMIN_APPROVAL' ? (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAccessModal(staff, 'approve')}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">key</span>
                                      <span>დადასტურება &amp; პაროლი</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenAccessModal(staff, 'edit')}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                                        staff.needsAccessRevocation
                                          ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700'
                                          : 'bg-white hover:bg-slate-50 text-primary border-blue-200'
                                      }`}
                                      title="გვერდებზე წვდომის მინიჭება / გაუქმება"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">tune</span>
                                      <span>გვერდები ({allowedPagesList.length})</span>
                                    </button>
                                  )}

                                  {staff.needsAccessRevocation && (
                                    <button
                                      type="button"
                                      onClick={() => handleQuickRevokeTerminated(staff)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-300 text-xs font-bold transition cursor-pointer"
                                      title="ყველა გვერდზე წვდომის მყისიერი შეწყვეტა"
                                    >
                                      <span className="material-symbols-outlined text-[15px]">gpp_bad</span>
                                      <span>წვდომის შეწყვეტა</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => {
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
                                    }}
                                    className="p-1.5 rounded-lg border border-border-subtle hover:bg-slate-100 text-text-muted hover:text-primary transition cursor-pointer"
                                    title="როლისა და დოსიეს რედაქტირება"
                                  >
                                    <span className="material-symbols-outlined text-[17px]">edit</span>
                                  </button>

                                  {staff.status !== 'PENDING_ADMIN_APPROVAL' && (
                                    <button
                                      type="button"
                                      onClick={() => handleToggleStatus(staff)}
                                      className={`p-1.5 rounded-lg border border-border-subtle transition cursor-pointer ${
                                        staff.status === 'ACTIVE'
                                          ? 'text-amber-700 hover:bg-amber-50'
                                          : 'text-emerald-700 hover:bg-emerald-50'
                                      }`}
                                      title={staff.status === 'ACTIVE' ? 'ანგარიშის შეჩერება' : 'ანგარიშის გააქტიურება'}
                                    >
                                      <span className="material-symbols-outlined text-[17px]">
                                        {staff.status === 'ACTIVE' ? 'block' : 'check_circle'}
                                      </span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => handleDeleteStaff(staff)}
                                    className="p-1.5 rounded-lg border border-border-subtle hover:bg-red-50 text-text-muted hover:text-red-600 transition cursor-pointer"
                                    title="ანგარიშის წაშლა"
                                  >
                                    <span className="material-symbols-outlined text-[17px]">delete</span>
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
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
