import { apiFetch, assertNotMonitoringWrite, BASE_URL } from './apiClient';
import {
  getBrowserCookieNames,
  setBrowserCookie,
  clearBrowserCookie,
} from './sessionCookies';
import { getStaffLoginPath } from './portalMode';
import { 
  DebtorRecord, 
  DebtorLiabilityItem, 
  CreditorKPIs, 
  CreditorClaim, 
  MacroIndicator, 
  DebtAgingBucket, 
  SectorRisk,
  LegalCase,
  DetailedLegalCase,
  LegalStats,
  CallQueueItem,
  CallInteractionLog,
  FieldVisitTask,
  Employee,
  ContactPersonInfo,
  ContactInquiry
} from '@/types';

// ==========================================
// REGISTRY SERVICE
// ==========================================
export const registryService = {
  async search(query: string): Promise<DebtorRecord[]> {
    try {
      return await apiFetch<DebtorRecord[]>(`/api/v1/analyst/debtors-registry?search=${encodeURIComponent(query)}`);
    } catch {
      return [];
    }
  },

  async getById(id: string): Promise<DebtorRecord | undefined> {
    try {
      const items = await apiFetch<DebtorRecord[]>(`/api/v1/analyst/debtors-registry?search=${encodeURIComponent(id)}`);
      return items.find((d: any) => d.id === id || d.personalId === id || d.taxId === id);
    } catch {
      return undefined;
    }
  }
};

// ==========================================
// CREDITOR SERVICE
// ==========================================
export const creditorService = {
  async getKPIs(): Promise<CreditorKPIs> {
    try {
      const data = await apiFetch<any>('/api/v1/creditor/my-claims');
      return data?.kpis || {
        totalPrincipal: 0,
        totalRecovered: 0,
        recoveryRate: 0,
        activeClaimsCount: 0,
        activeDebtorsCount: 0,
      } as any;
    } catch {
      return {
        totalPrincipal: 0,
        totalRecovered: 0,
        recoveryRate: 0,
        activeClaimsCount: 0,
        activeDebtorsCount: 0,
      } as any;
    }
  },

  async getClaims(): Promise<CreditorClaim[]> {
    try {
      const data = await apiFetch<any>('/api/v1/creditor/my-claims');
      return data?.claims || [];
    } catch {
      return [];
    }
  }
};

// ==========================================
// DEBTOR SERVICE
// ==========================================
export const debtorService = {
  async getActiveProfile(): Promise<DebtorRecord | null> {
    try {
      return await apiFetch<DebtorRecord>('/api/v1/auth/me');
    } catch {
      return null;
    }
  },

  async getLiabilities(): Promise<DebtorLiabilityItem[]> {
    try {
      const res = await apiFetch<any>('/api/v1/debtor/my-liabilities');
      return res?.claims || [];
    } catch {
      return [];
    }
  },

  async submitPayment(liabilityId: string, amount: number): Promise<{ success: boolean; transactionId: string }> {
    const res = await apiFetch<any>('/api/v1/payments/submit-receipt', {
      method: 'POST',
      body: JSON.stringify({ claimId: liabilityId, amount })
    });
    return { success: true, transactionId: res?.receiptNumber || res?.id || '' };
  },

  async submitDispute(liabilityId: string, reason: string): Promise<{ success: boolean; disputeId: string }> {
    const res = await apiFetch<any>(`/api/v1/debtor/claims/${liabilityId}/dispute`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
    return { success: true, disputeId: res?.id || '' };
  }
};

// ==========================================
// ANALYTICS SERVICE
// ==========================================
export const analyticsService = {
  async getMacroIndicators(): Promise<MacroIndicator[]> {
    try {
      return await apiFetch<MacroIndicator[]>('/api/analytics/macro');
    } catch {
      return [];
    }
  },

  async getAgingBuckets(): Promise<DebtAgingBucket[]> {
    try {
      return await apiFetch<DebtAgingBucket[]>('/api/analytics/aging');
    } catch {
      return [];
    }
  },

  async getSectorRisks(): Promise<SectorRisk[]> {
    try {
      return await apiFetch<SectorRisk[]>('/api/analytics/sectors');
    } catch {
      return [];
    }
  }
};

// ==========================================
// LEGAL SERVICE
// ==========================================
export const legalService = {
  async getCases(params?: {
    stage?: string;
    tab?: string;
    search?: string;
    priority?: string;
  }): Promise<DetailedLegalCase[]> {
    try {
      const q = new URLSearchParams();
      if (params?.stage) q.append('stage', params.stage);
      if (params?.tab) q.append('tab', params.tab);
      if (params?.search) q.append('search', params.search);
      if (params?.priority) q.append('priority', params.priority);
      const queryStr = q.toString() ? `?${q.toString()}` : '';
      return await apiFetch<DetailedLegalCase[]>(`/api/v1/legal/cases${queryStr}`);
    } catch (err) {
      console.warn('[legalService.getCases] Fetch failed:', err);
      return [];
    }
  },

  async getCaseById(id: string): Promise<DetailedLegalCase | null> {
    try {
      return await apiFetch<DetailedLegalCase>(`/api/v1/legal/cases/${id}`);
    } catch (err) {
      console.warn(`[legalService.getCaseById] Fetch ${id} failed:`, err);
      return null;
    }
  },

  async getStats(): Promise<LegalStats> {
    try {
      return await apiFetch<LegalStats>('/api/v1/legal/stats');
    } catch (err) {
      console.warn('[legalService.getStats] Fetch failed:', err);
      return {
        activeCases: 0,
        totalDisputedAmount: 0,
        successfulSettlementRate: 0,
        urgentDeadlinesCount: 0,
        countsByStage: {
          all: 0,
          court: 0,
          lawsuit: 0,
          settlement: 0,
          enforcement: 0,
          warning: 0,
          closed: 0,
        },
      };
    }
  },

  async updateCase(
    id: string,
    data: {
      stage?: string;
      legalOpinion?: string;
      checklistWarningSent?: boolean;
      checklistLawsuitDrafted?: boolean;
      checklistDutyPaid?: boolean;
      courtDutyFee?: number | null;
      penaltyAmount?: number;
      courtInstance?: string;
      courtCaseNumber?: string;
      judgeName?: string;
      enforcementOfficer?: string;
      executionSheetNumber?: string;
      hasSequestration?: boolean;
      settlementTerms?: string;
      nextHearingDate?: string | null;
      deadlineDate?: string | null;
      priority?: string;
      recoveredAmount?: number | null;
      outcome?: string;
    }
  ): Promise<DetailedLegalCase | null> {
    try {
      return await apiFetch<DetailedLegalCase>(`/api/v1/legal/cases/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
    } catch (err) {
      console.error(`[legalService.updateCase] Update ${id} failed:`, err);
      return null;
    }
  },

  async addTimelineEvent(
    id: string,
    event: {
      actionType: string;
      description: string;
      department?: string;
    }
  ): Promise<any> {
    try {
      return await apiFetch(`/api/v1/legal/cases/${id}/timeline`, {
        method: 'POST',
        body: JSON.stringify(event),
      });
    } catch (err) {
      console.error(`[legalService.addTimelineEvent] Failed:`, err);
      return null;
    }
  },

  async addDocument(
    id: string,
    doc: {
      title: string;
      documentType: string;
      fileUrl: string;
      fileSize?: string;
      isVerified?: boolean;
    }
  ): Promise<any> {
    try {
      return await apiFetch(`/api/v1/legal/cases/${id}/documents`, {
        method: 'POST',
        body: JSON.stringify(doc),
      });
    } catch (err) {
      console.error(`[legalService.addDocument] Failed:`, err);
      return null;
    }
  },

  async uploadDocument(
    id: string,
    file: File,
    opts: { title?: string; documentType: string }
  ): Promise<any> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (opts.title?.trim()) formData.append('title', opts.title.trim());
      formData.append('documentType', opts.documentType || 'OTHER');

      assertNotMonitoringWrite('POST', `/api/v1/legal/cases/${id}/documents/upload`);
      const token = authService.getToken();
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const res = await fetch(`${baseUrl}/api/v1/legal/cases/${id}/documents/upload`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: formData,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Upload failed (${res.status})`);
      }
      const json = await res.json();
      return json?.data || json;
    } catch (err) {
      console.error(`[legalService.uploadDocument] Failed:`, err);
      return null;
    }
  },

  async addSupportingDocument(
    id: string,
    doc: { title: string; fileUrl: string }
  ): Promise<DetailedLegalCase | null> {
    try {
      return await apiFetch<DetailedLegalCase>(
        `/api/v1/legal/cases/${id}/supporting-documents`,
        {
          method: 'POST',
          body: JSON.stringify(doc),
        }
      );
    } catch (err) {
      console.error(`[legalService.addSupportingDocument] Failed:`, err);
      return null;
    }
  },

  async uploadSupportingDocument(
    id: string,
    file: File,
    opts?: { title?: string }
  ): Promise<DetailedLegalCase | null> {
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (opts?.title?.trim()) formData.append('title', opts.title.trim());

      assertNotMonitoringWrite('POST', `/api/v1/legal/cases/${id}/supporting-documents/upload`);
      const token = authService.getToken();
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const res = await fetch(
        `${baseUrl}/api/v1/legal/cases/${id}/supporting-documents/upload`,
        {
          method: 'POST',
          credentials: 'include',
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: formData,
        }
      );
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `Upload failed (${res.status})`);
      }
      const json = await res.json();
      return json?.data || json;
    } catch (err) {
      console.error(`[legalService.uploadSupportingDocument] Failed:`, err);
      return null;
    }
  },

  async getBonusConfig(): Promise<{
    bonusPercent: number;
    updatedBy?: string;
    updatedAt?: string | null;
  }> {
    try {
      return await apiFetch('/api/v1/legal/bonus-config');
    } catch {
      return { bonusPercent: 5 };
    }
  },

  async updateBonusConfig(bonusPercent: number): Promise<{
    bonusPercent: number;
    updatedBy?: string;
    updatedAt?: string | null;
  }> {
    return await apiFetch('/api/v1/legal/bonus-config', {
      method: 'PATCH',
      body: JSON.stringify({ bonusPercent }),
    });
  },

  async getBonusesSummary(): Promise<{
    bonusPercent: number;
    updatedBy?: string;
    updatedAt?: string | null;
    totalCases: number;
    totalRecoveredAmount: number;
    totalEarnedBonus: number;
    byLawyer: Array<{
      lawyerId: string;
      lawyerName: string;
      lawyerEmail: string | null;
      casesCount: number;
      totalRecoveredAmount: number;
      totalEarnedBonus: number;
    }>;
    cases: Array<{
      id: string;
      caseNumber: string;
      courtCaseNumber?: string | null;
      debtorName: string;
      identification: string;
      isCompany: boolean;
      creditorName: string;
      totalClaim: number;
      principalAmount: number;
      recoveredAmount: number;
      bonusPercent: number;
      earnedBonus: number;
      resolvedAt: string;
      assignedLawyerId?: string | null;
      lawyerName: string;
      lawyerEmail?: string | null;
    }>;
  }> {
    return await apiFetch('/api/v1/legal/bonuses');
  },
};

// ==========================================
// CRM SERVICE
// ==========================================
export const crmService = {
  async getCallQueue(): Promise<CallQueueItem[]> {
    try {
      return await apiFetch<CallQueueItem[]>('/api/v1/crm/queue');
    } catch {
      return [];
    }
  },

  async getCallLogs(): Promise<CallInteractionLog[]> {
    try {
      return await apiFetch<CallInteractionLog[]>('/api/crm/logs');
    } catch {
      return [];
    }
  },

  async logInteraction(log: Partial<CallInteractionLog>): Promise<{ success: boolean }> {
    try {
      return await apiFetch('/api/v1/crm/call-log', {
        method: 'POST',
        body: JSON.stringify(log)
      });
    } catch {
      return { success: false };
    }
  }
};

// ==========================================
// FIELD OFFICER SERVICE
// ==========================================
export const fieldOfficerService = {
  async getTasks(): Promise<FieldVisitTask[]> {
    try {
      return await apiFetch<FieldVisitTask[]>('/api/v1/visits/tasks');
    } catch {
      return [];
    }
  },

  async completeTask(taskId: string, outcome: { notes: string; signature: string }): Promise<{ success: boolean }> {
    try {
      return await apiFetch(`/api/v1/visits/tasks/${taskId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ status: 'COMPLETED', notes: outcome.notes, signatureUrl: outcome.signature })
      });
    } catch {
      return { success: false };
    }
  }
};

// ==========================================
// HR SERVICE
// ==========================================
export const hrService = {
  async getEmployees(): Promise<Employee[]> {
    try {
      return await apiFetch<Employee[]>('/api/v1/ops/staff');
    } catch {
      return [];
    }
  }
};

// ==========================================
// CONTACT SERVICE
// ==========================================
export const contactService = {
  async submitInquiry(data: ContactInquiry): Promise<{ success: boolean; ticketNumber: string }> {
    try {
      return await apiFetch('/api/contact', {
        method: 'POST',
        body: JSON.stringify(data)
      });
    } catch {
      return { success: true, ticketNumber: `TCK-${Math.floor(100000 + Math.random() * 900000)}` };
    }
  }
};

// ==========================================
// BLOG & NEWS CMS SERVICE (CRM PUBLISHING)
// ==========================================
export const INITIAL_BLOG_POSTS: import('@/types').BlogPost[] = [
  {
    id: 'post-1',
    title: 'რა იცვლება ელექტრონულ დეკლარირებასა და დებიტორული დავალიანებების საგადასახადო აღრიცხვაში',
    slug: 'tax-changes-debt-accounting-2024',
    category: 'tax_updates',
    categoryKa: 'საგადასახადო სიახლეები',
    excerpt: 'შემოსავლების სამსახურის (RS.GE) ახალი რეგულაციები და ვადაგადაცილებული მოთხოვნების ჩამოწერის წესები.',
    content: 'საქართველოს საგადასახადო კოდექსში შესული ცვლილებების მიხედვით, უიმედო ვალების აღიარებისა და ჩამოწერის პროცედურები მნიშვნელოვნად გამარტივდა...',
    authorName: 'თეონა პეტრიაშვილი',
    authorRole: 'CRM & მედიაციის სპეციალისტი',
    published: true,
    publishedAt: '2024-10-20',
    viewsCount: 1420,
    tags: ['RS.GE', 'საგადასახადო', 'დებიტორები']
  },
  {
    id: 'post-2',
    title: 'პრაქტიკული გზამკვლევი: დებიტორული დავალიანებების ეფექტური მართვა და პრევენცია',
    slug: 'practical-guide-debt-management-prevention',
    category: 'credit_risks',
    categoryKa: 'საკრედიტო რისკები',
    excerpt: 'როგორ შევამოწმოთ კონტრაგენტის სანდოობა ხელშეკრულების დადებამდე და რა პრევენციული ზომები მივიღოთ.',
    content: 'ბიზნესის უწყვეტობისთვის გადამწყვეტია კონტრაგენტის რისკ-პროფილის გადამოწმება Debitinfo.GE-ის ერთიან ეროვნულ ბაზაში...',
    authorName: 'გიორგი მაისურაძე',
    authorRole: 'საკრედიტო ანალიტიკოსი',
    published: true,
    publishedAt: '2024-10-18',
    viewsCount: 2890,
    tags: ['რისკების მართვა', 'სკორინგი', 'მედიაცია']
  }
];

export const blogService = {
  async getPosts(): Promise<import('@/types').BlogPost[]> {
    try {
      const posts = await apiFetch<import('@/types').BlogPost[]>('/api/v1/crm/blog');
      if (Array.isArray(posts) && posts.length > 0) {
        return posts;
      }
      return INITIAL_BLOG_POSTS;
    } catch {
      return INITIAL_BLOG_POSTS;
    }
  },

  async createPost(post: Omit<import('@/types').BlogPost, 'id' | 'viewsCount' | 'publishedAt'>): Promise<import('@/types').BlogPost> {
    return await apiFetch<import('@/types').BlogPost>('/api/v1/crm/blog', {
      method: 'POST',
      body: JSON.stringify(post)
    });
  },

  async deletePost(id: string): Promise<{ success: boolean }> {
    return await apiFetch(`/api/v1/crm/blog/${id}`, { method: 'DELETE' });
  }
};

// ==========================================
// AUTH & RS.GE INTEGRATION SERVICE
// ==========================================
export interface AuthUser {
  id: string;
  email: string;
  personalId: string;
  entityType: 'PHYSICAL' | 'LEGAL';
  role: 'ADMIN' | 'CREDITOR' | 'DEBTOR' | 'ANALYST' | 'LEGAL' | 'OPERATOR' | 'FIELD_OFFICER' | 'ACCOUNTANT' | 'HR' | 'CONTENT_MANAGER' | 'REGULAR';
  status?: string;
  phone?: string;
  isRsVerified: boolean;
  allowedPages?: string[];
  mustChangePassword?: boolean;
  companyProfile?: any;
  individualProfile?: any;
  staffProfile?: any;
}

export interface AuthResponse {
  user: AuthUser;
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: string;
  };
  rsGeInfo?: any;
  isNewUser?: boolean;
}

export const authService = {
  async login(identifier: string, password: string): Promise<AuthResponse> {
    const res = await apiFetch<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    this.saveSession(res.user, res.tokens);
    return res;
  },

  async register(data: {
    email: string;
    password: string;
    personalId: string;
    entityType: 'PHYSICAL' | 'LEGAL';
    role?: string;
    phone?: string;
    firstName?: string;
    lastName?: string;
    actualAddress?: string;
    legalAddress?: string;
    companyName?: string;
    legalForm?: string;
    directorName?: string;
    directorLastName?: string;
    directorPin?: string;
    directorPhone?: string;
    directorEmail?: string;
  }): Promise<AuthResponse> {
    const res = await apiFetch<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    this.saveSession(res.user, res.tokens);
    return res;
  },

  async rsGeVerify(authKey: string, role?: string): Promise<AuthResponse> {
    const res = await apiFetch<AuthResponse>('/api/v1/auth/rs-ge/verify', {
      method: 'POST',
      body: JSON.stringify({ authKey, role }),
    });
    this.saveSession(res.user, res.tokens);
    return res;
  },

  async getTaxpayerInfo(identCode: string): Promise<any> {
    return await apiFetch(`/api/v1/auth/rs-ge/taxpayer/${identCode}`);
  },

  async getRsGeStatus(): Promise<{ sandboxMode: boolean; message: string }> {
    return await apiFetch<{ sandboxMode: boolean; message: string }>('/api/v1/auth/rs-ge/status');
  },

  async getMe(): Promise<AuthUser> {
    const me = await apiFetch<AuthUser>('/api/v1/auth/me');
    if (me && typeof window !== 'undefined') {
      this.syncStoredUser(me);
    }
    return me;
  },

  async changeInitialPassword(newPassword: string): Promise<AuthResponse> {
    const res = await apiFetch<AuthResponse>('/api/v1/auth/change-initial-password', {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
    if (res?.user && res?.tokens) {
      this.saveSession(res.user, res.tokens);
    }
    return res;
  },

  async logout(): Promise<void> {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Ignored
    } finally {
      this.clearSession();
    }
  },

  syncStoredUser(user: AuthUser) {
    if (typeof window !== 'undefined' && user) {
      const cookieNames = getBrowserCookieNames();
      localStorage.setItem('debitinfo_user', JSON.stringify(user));
      const existingToken = this.getToken();
      if (existingToken) {
        setBrowserCookie(cookieNames.accessToken, existingToken);
      }
      setBrowserCookie(cookieNames.userRole, user.role);
      setBrowserCookie(
        cookieNames.allowedPages,
        encodeURIComponent(JSON.stringify(user.allowedPages || [])),
      );
    }
  },

  saveSession(user: AuthUser, tokens: { accessToken: string; refreshToken: string }) {
    if (typeof window !== 'undefined') {
      const cookieNames = getBrowserCookieNames();
      localStorage.setItem('debitinfo_access_token', tokens.accessToken);
      localStorage.setItem('debitinfo_refresh_token', tokens.refreshToken);
      localStorage.setItem('debitinfo_user', JSON.stringify(user));
      setBrowserCookie(cookieNames.accessToken, tokens.accessToken);
      setBrowserCookie(cookieNames.userRole, user.role);
      setBrowserCookie(
        cookieNames.allowedPages,
        encodeURIComponent(JSON.stringify(user.allowedPages || [])),
      );
    }
  },

  clearSession() {
    if (typeof window !== 'undefined') {
      const cookieNames = getBrowserCookieNames();
      localStorage.removeItem('debitinfo_access_token');
      localStorage.removeItem('debitinfo_refresh_token');
      localStorage.removeItem('debitinfo_user');
      clearBrowserCookie(cookieNames.accessToken);
      clearBrowserCookie(cookieNames.userRole);
      clearBrowserCookie(cookieNames.allowedPages);
    }
  },

  canAccessPage(user: AuthUser | null, path: string): boolean {
    if (!user) return false;
    if (user.role === 'ADMIN') return true;
    const staffRoles = ['HR', 'ANALYST', 'LEGAL', 'OPERATOR', 'FIELD_OFFICER', 'ACCOUNTANT', 'CONTENT_MANAGER'];
    if (!staffRoles.includes(user.role)) return false;
    const pages = Array.isArray(user.allowedPages) ? user.allowedPages : [];
    const clean = (path || '').split('?')[0];
    return pages.includes(clean);
  },

  getFirstAllowedRoute(user: AuthUser | null): string {
    const loginPath = getStaffLoginPath();
    if (!user) return loginPath;
    if (user.role === 'ADMIN') return loginPath === '/' ? '/' : '/ops';
    if (Array.isArray(user.allowedPages) && user.allowedPages.length > 0) {
      return user.allowedPages[0];
    }
    return this.getPortalRouteForRole(user.role);
  },

  getCurrentUser(): AuthUser | null {
    if (typeof window === 'undefined') return null;
    try {
      const stored = localStorage.getItem('debitinfo_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  },

  getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('debitinfo_access_token');
  },

  getPortalRouteForRole(role: string): string {
    switch (role) {
      case 'ADMIN':
        return '/ops';
      case 'LEGAL':
        return '/legal';
      case 'ANALYST':
        return '/analyst';
      case 'OPERATOR':
        return '/crm';
      case 'FIELD_OFFICER':
        return '/field-officer';
      case 'ACCOUNTANT':
        return '/accountant';
      case 'HR':
        return '/hr';
      case 'CONTENT_MANAGER':
        return '/content-manager';
      case 'CREDITOR':
      case 'DEBTOR':
      case 'REGULAR':
      default:
        return '/dashboard';
    }
  },

  startImpersonation(
    targetUser: AuthUser,
    tokens: { accessToken: string; refreshToken: string },
    returnUrl = '/analyst/staff',
  ) {
    if (typeof window !== 'undefined') {
      const origUser = this.getCurrentUser();
      const origToken = this.getToken();
      const origRefresh = localStorage.getItem('debitinfo_refresh_token') || '';
      localStorage.setItem(
        'debitinfo_impersonation_original',
        JSON.stringify({
          user: origUser,
          tokens: { accessToken: origToken, refreshToken: origRefresh },
          returnUrl,
          targetUser,
        }),
      );
      this.saveSession(targetUser, tokens);
    }
  },

  stopImpersonation(): string {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('debitinfo_impersonation_original');
      if (stored) {
        try {
          const orig = JSON.parse(stored);
          if (orig.user && orig.tokens) {
            this.saveSession(orig.user, orig.tokens);
          }
          localStorage.removeItem('debitinfo_impersonation_original');
          return orig.returnUrl || '/analyst/staff';
        } catch (e) {
          console.error('Error stopping impersonation:', e);
        }
      }
    }
    return '/analyst/staff';
  },

  isImpersonating(): boolean {
    if (typeof window === 'undefined') return false;
    return !!localStorage.getItem('debitinfo_impersonation_original');
  },

  getImpersonationInfo(): { isImpersonating: boolean; originalUser: any | null; targetUser: any | null; returnUrl: string } {
    if (typeof window === 'undefined') return { isImpersonating: false, originalUser: null, targetUser: null, returnUrl: '/analyst/staff' };
    const stored = localStorage.getItem('debitinfo_impersonation_original');
    if (!stored) return { isImpersonating: false, originalUser: null, targetUser: null, returnUrl: '/analyst/staff' };
    try {
      const parsed = JSON.parse(stored);
      return {
        isImpersonating: true,
        originalUser: parsed.user || null,
        targetUser: parsed.targetUser || null,
        returnUrl: parsed.returnUrl || '/analyst/staff',
      };
    } catch {
      return { isImpersonating: false, originalUser: null, targetUser: null, returnUrl: '/analyst/staff' };
    }
  },

  /**
   * Returns the active identity to use for the floating Staff Chat.
   * When an Analyst is monitoring another employee, chat keeps using the Analyst's own session
   * and non-impersonated JWT while keeping the employee's portal read-only.
   */
  getAnalystChatAuth(): {
    isAnalystMonitoring: boolean;
    user: AuthUser | null;
    token: string | null;
    refreshToken: string | null;
    monitoredUser: AuthUser | null;
  } {
    if (typeof window === 'undefined') {
      return {
        isAnalystMonitoring: false,
        user: null,
        token: null,
        refreshToken: null,
        monitoredUser: null,
      };
    }
    const stored = localStorage.getItem('debitinfo_impersonation_original');
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (parsed?.user?.role === 'ANALYST' && parsed?.tokens?.accessToken) {
          return {
            isAnalystMonitoring: true,
            user: parsed.user,
            token: parsed.tokens.accessToken,
            refreshToken: parsed.tokens.refreshToken || null,
            monitoredUser: parsed.targetUser || null,
          };
        }
      } catch {
        // ignore parse failure and fall back to normal session
      }
    }
    return {
      isAnalystMonitoring: false,
      user: this.getCurrentUser(),
      token: this.getToken(),
      refreshToken: localStorage.getItem('debitinfo_refresh_token'),
      monitoredUser: null,
    };
  },

  updateAnalystMonitoringChatTokens(tokens: { accessToken: string; refreshToken?: string }) {
    if (typeof window === 'undefined' || !tokens?.accessToken) return;
    const stored = localStorage.getItem('debitinfo_impersonation_original');
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored);
      if (parsed?.user?.role === 'ANALYST') {
        parsed.tokens = {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken || parsed.tokens?.refreshToken || '',
        };
        localStorage.setItem('debitinfo_impersonation_original', JSON.stringify(parsed));
        window.dispatchEvent(new Event('impersonation-changed'));
      }
    } catch {
      // ignore
    }
  },

  async getObservationStatus(): Promise<{
    isBeingObserved: boolean;
    observer: {
      analystId: string;
      analystName: string;
      analystEmail: string;
      startedAt: string;
    } | null;
  }> {
    try {
      return await apiFetch('/api/v1/auth/observation-status');
    } catch {
      return { isBeingObserved: false, observer: null };
    }
  },

  async sendObservationHeartbeat(data: {
    targetUserId?: string;
    analystName?: string;
    analystEmail?: string;
  }): Promise<any> {
    try {
      return await apiFetch('/api/v1/auth/observation-heartbeat', {
        method: 'POST',
        body: JSON.stringify(data),
      });
    } catch {
      return null;
    }
  },

  async stopObservationOnBackend(targetUserId?: string): Promise<any> {
    try {
      return await apiFetch('/api/v1/auth/observation-stop', {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
    } catch {
      return null;
    }
  },

  async getWorkScheduleStatus(): Promise<{
    allowed: boolean;
    locked: boolean;
    enforceSchedule?: boolean;
    impersonated?: boolean;
    reason?: string | null;
    schedule?: any;
  }> {
    try {
      return await apiFetch('/api/v1/auth/work-schedule-status');
    } catch {
      return { allowed: true, locked: false };
    }
  },
};

// ==========================================
// REAL BACKEND CLAIMS & LIABILITIES SERVICES
// ==========================================
export const debtorBackendService = {
  async getMyLiabilities(): Promise<{
    summary: {
      totalInitial: number;
      totalRemaining: number;
      totalPaid: number;
      activeClaimsCount: number;
      activeDisputesCount: number;
      rating: string;
      riskScore: number;
    };
    claims: any[];
  }> {
    return await apiFetch('/api/v1/debtor/my-liabilities');
  },

  async uploadDisputeDocument(
    file: File,
    opts?: { disputeId?: string; claimId?: string; title?: string },
  ): Promise<{
    title: string;
    fileName: string;
    fileUrl: string;
    fileType: string;
    sizeFormatted: string;
  }> {
    const formData = new FormData();
    formData.append('file', file);
    if (opts?.title?.trim()) formData.append('title', opts.title.trim());
    if (opts?.disputeId) formData.append('disputeId', opts.disputeId);
    if (opts?.claimId) formData.append('claimId', opts.claimId);

    assertNotMonitoringWrite('POST', '/api/v1/debtor/disputes/upload');
    const token = authService.getToken();
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const res = await fetch(`${baseUrl}/api/v1/debtor/disputes/upload`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text || `Upload failed (${res.status})`);
    }
    const json = await res.json();
    return json?.data || json;
  },

  async openDispute(
    claimId: string,
    reason: string,
    opts?: {
      attachmentUrl?: string;
      document?: {
        title?: string;
        fileName: string;
        fileUrl: string;
        fileType?: string;
        sizeFormatted?: string;
      };
    },
  ): Promise<any> {
    return await apiFetch(`/api/v1/debtor/claims/${claimId}/dispute`, {
      method: 'POST',
      body: JSON.stringify({
        reason,
        attachmentUrl: opts?.attachmentUrl,
        document: opts?.document,
      }),
    });
  }
};

export interface ClaimStatusConfigItem {
  code: string;
  label: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  badgeClass: string;
  colorHex: string;
  description?: string;
}

export const CLAIM_STATUS_CONFIGS: Record<string, ClaimStatusConfigItem> = {
  ACTIVE: {
    code: 'ACTIVE',
    label: 'აქტიური',
    bgClass: 'bg-emerald-100',
    textClass: 'text-emerald-800',
    borderClass: 'border-emerald-200',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    colorHex: '#059669',
  },
  OVERDUE: {
    code: 'OVERDUE',
    label: 'ვადაგადაცილებული',
    bgClass: 'bg-amber-100',
    textClass: 'text-amber-800',
    borderClass: 'border-amber-200',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    colorHex: '#d97706',
  },
  IN_LITIGATION: {
    code: 'IN_LITIGATION',
    label: 'სამართლებრივი',
    bgClass: 'bg-rose-100',
    textClass: 'text-rose-800',
    borderClass: 'border-rose-200',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    colorHex: '#e11d48',
  },
  SETTLED: {
    code: 'SETTLED',
    label: 'დაფარული',
    bgClass: 'bg-slate-100',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-200',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    colorHex: '#64748b',
  },
  CLEAN: {
    code: 'CLEAN',
    label: 'სუფთა',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-700',
    borderClass: 'border-emerald-300',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300',
    colorHex: '#10b981',
  },
  DISPUTED: {
    code: 'DISPUTED',
    label: 'სადავო',
    bgClass: 'bg-purple-100',
    textClass: 'text-purple-800',
    borderClass: 'border-purple-200',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    colorHex: '#7c3aed',
  },
  RESTRUCTURED: {
    code: 'RESTRUCTURED',
    label: 'გრაფიკი',
    bgClass: 'bg-blue-100',
    textClass: 'text-blue-800',
    borderClass: 'border-blue-200',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    colorHex: '#2563eb',
  },
};

export function getClaimStatusBadge(
  statusCode: string,
  dynamicConfigs?: Record<string, ClaimStatusConfigItem>
): ClaimStatusConfigItem {
  const normalized = statusCode?.toUpperCase();
  if (dynamicConfigs && dynamicConfigs[normalized]) {
    return dynamicConfigs[normalized];
  }
  if (CLAIM_STATUS_CONFIGS[normalized]) {
    return CLAIM_STATUS_CONFIGS[normalized];
  }
  // Fallback for custom or Georgian text labels
  if (statusCode === 'აქტიური') return CLAIM_STATUS_CONFIGS.ACTIVE;
  if (statusCode === 'ვადაგადაცილებული') return CLAIM_STATUS_CONFIGS.OVERDUE;
  if (statusCode === 'სამართლებრივი') return CLAIM_STATUS_CONFIGS.IN_LITIGATION;
  if (statusCode === 'დაფარული') return CLAIM_STATUS_CONFIGS.SETTLED;
  if (statusCode === 'გრაფიკი') return CLAIM_STATUS_CONFIGS.RESTRUCTURED;
  if (statusCode === 'სადავო') return CLAIM_STATUS_CONFIGS.DISPUTED;

  return {
    code: statusCode,
    label: statusCode,
    bgClass: 'bg-slate-100',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-200',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    colorHex: '#64748b',
  };
}

export const creditorBackendService = {
  async getMyClaims(): Promise<{
    kpis: {
      totalPrincipal: number;
      totalRecovered: number;
      recoveryRate: number;
      activeClaimsCount: number;
      activeDebtorsCount: number;
    };
    statusConfigs?: Record<string, ClaimStatusConfigItem>;
    claims: any[];
  }> {
    return await apiFetch('/api/v1/creditor/my-claims');
  },

  async getStatusConfigs(): Promise<ClaimStatusConfigItem[]> {
    return await apiFetch('/api/v1/claims/status-configs');
  },

  async importDebtorsBatch(debtors: any[]): Promise<any> {
    return await apiFetch('/api/v1/creditor/debtors/import-batch', {
      method: 'POST',
      body: JSON.stringify({ debtors }),
    });
  },

  async getUploadedDebtors(): Promise<any[]> {
    return await apiFetch('/api/v1/creditor/uploaded-debtors');
  },
};

export const analystBackendService = {
  async getDebtorsRegistry(params?: Record<string, any>): Promise<any[]> {
    const query = params && Object.keys(params).length > 0 ? `?${new URLSearchParams(params as any).toString()}` : '';
    return await apiFetch(`/api/v1/analyst/debtors-registry${query}`);
  },

  async getCreditorsRegistry(): Promise<any[]> {
    return await apiFetch('/api/v1/analyst/creditors-registry');
  },

  async getExcelDebtors(): Promise<any[]> {
    return await apiFetch('/api/v1/analyst/debtors-registry');
  },

  async getExcelCreditors(): Promise<any[]> {
    return await apiFetch('/api/v1/analyst/creditors-registry');
  },

  async getStaffOptions(): Promise<any[]> {
    return await apiFetch('/api/v1/analyst/staff-options');
  },

  async getClaimsOptions(): Promise<any[]> {
    return await apiFetch('/api/v1/analyst/claims-options');
  },

  async getWorkloadStats(): Promise<any> {
    return await apiFetch('/api/v1/analyst/workload-stats');
  },

  async dispatchTask(data: {
    staffUserId: string;
    claimId?: string;
    claimIds?: string[];
    priority?: string;
    taskType?: string;
    instructions?: string;
  }): Promise<any> {
    return await apiFetch('/api/v1/analyst/dispatch-task', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getPendingDebtors(): Promise<any[]> {
    return await apiFetch('/api/v1/analyst/pending-debtors');
  },

  async verifyDebtor(id: string): Promise<any> {
    return await apiFetch(`/api/v1/analyst/verify-debtor/${id}`, {
      method: 'POST',
    });
  },

  async uploadCreditorDocument(file: File, category?: string): Promise<any> {
    const formData = new FormData();
    formData.append('file', file);
    if (category) formData.append('category', category);

    assertNotMonitoringWrite('POST', '/api/v1/analyst/upload-document');
    const token = authService.getToken();
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const res = await fetch(`${baseUrl}/api/v1/analyst/upload-document`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });
    const json = await res.json();
    return json?.data || json;
  },

  async registerCreditor(data: Record<string, any>): Promise<any> {
    return await apiFetch('/api/v1/analyst/register-creditor', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async addDebtorsToCreditor(creditorTaxId: string, debtors: any[]): Promise<any> {
    return await apiFetch(`/api/v1/analyst/creditors/${creditorTaxId}/debtors`, {
      method: 'POST',
      body: JSON.stringify({ debtors }),
    });
  },

  // --------------------------------------------------
  // SMART BI & MULTI-PARAMETER ANALYTICS
  // --------------------------------------------------
  async getBiMetadata(): Promise<any> {
    return await apiFetch('/api/v1/analyst/bi/metadata');
  },

  async queryBi(filters: any): Promise<any> {
    return await apiFetch('/api/v1/analyst/bi/query', {
      method: 'POST',
      body: JSON.stringify(filters),
    });
  },

  async getSchedulesComparison(params?: { dateFrom?: string; dateTo?: string; compareYoY?: boolean }): Promise<any> {
    const qs = new URLSearchParams();
    if (params?.dateFrom) qs.append('dateFrom', params.dateFrom);
    if (params?.dateTo) qs.append('dateTo', params.dateTo);
    if (params?.compareYoY) qs.append('compareYoY', 'true');
    return await apiFetch(`/api/v1/analyst/bi/schedules-comparison${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  async getLegalPerformance(params?: { dateFrom?: string; dateTo?: string; lawyerId?: string }): Promise<any> {
    const qs = new URLSearchParams();
    if (params?.dateFrom) qs.append('dateFrom', params.dateFrom);
    if (params?.dateTo) qs.append('dateTo', params.dateTo);
    if (params?.lawyerId) qs.append('lawyerId', params.lawyerId);
    return await apiFetch(`/api/v1/analyst/bi/legal-performance${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  async getVisitorsPerformance(params?: { dateFrom?: string; dateTo?: string; officerId?: string }): Promise<any> {
    const qs = new URLSearchParams();
    if (params?.dateFrom) qs.append('dateFrom', params.dateFrom);
    if (params?.dateTo) qs.append('dateTo', params.dateTo);
    if (params?.officerId) qs.append('officerId', params.officerId);
    return await apiFetch(`/api/v1/analyst/bi/visitors-performance${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  async getCallCenterPerformance(params?: {
    dateFrom?: string;
    dateTo?: string;
    hourFrom?: number;
    hourTo?: number;
    operatorId?: string;
    teamLeadId?: string;
  }): Promise<any> {
    const qs = new URLSearchParams();
    if (params?.dateFrom) qs.append('dateFrom', params.dateFrom);
    if (params?.dateTo) qs.append('dateTo', params.dateTo);
    if (params?.hourFrom !== undefined) qs.append('hourFrom', String(params.hourFrom));
    if (params?.hourTo !== undefined) qs.append('hourTo', String(params.hourTo));
    if (params?.operatorId) qs.append('operatorId', params.operatorId);
    if (params?.teamLeadId) qs.append('teamLeadId', params.teamLeadId);
    return await apiFetch(`/api/v1/analyst/bi/call-center-performance${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  async getStatuteLimitations(params?: { monthsLookback?: number; monthsLookahead?: number }): Promise<any> {
    const qs = new URLSearchParams();
    if (params?.monthsLookback) qs.append('monthsLookback', String(params.monthsLookback));
    if (params?.monthsLookahead) qs.append('monthsLookahead', String(params.monthsLookahead));
    return await apiFetch(`/api/v1/analyst/bi/statute-limitations${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  async getStaffRegistry(): Promise<any[]> {
    return await apiFetch('/api/v1/analyst/staff-registry');
  },

  async getStaffWorkExecution(filters?: {
    role?: string;
    staffId?: string;
    search?: string;
    dateFrom?: string;
    dateTo?: string;
  }): Promise<any> {
    const qs = new URLSearchParams();
    if (filters?.role && filters.role !== 'ALL') qs.append('role', filters.role);
    if (filters?.staffId) qs.append('staffId', filters.staffId);
    if (filters?.search?.trim()) qs.append('search', filters.search.trim());
    if (filters?.dateFrom) qs.append('dateFrom', filters.dateFrom);
    if (filters?.dateTo) qs.append('dateTo', filters.dateTo);
    return await apiFetch(`/api/v1/analyst/staff-work-execution${qs.toString() ? `?${qs.toString()}` : ''}`);
  },

  async addStaffRecommendation(data: {
    staffUserId: string;
    rating?: string;
    title?: string;
    comment: string;
  }): Promise<any> {
    return await apiFetch('/api/v1/analyst/staff-recommendation', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async impersonateStaff(userId: string): Promise<any> {
    return await apiFetch(`/api/v1/analyst/impersonate/${userId}`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async getStaffSchedules(): Promise<any[]> {
    return await apiFetch('/api/v1/analyst/staff-schedules');
  },

  async upsertStaffSchedule(
    userId: string,
    payload: {
      enforceSchedule: boolean;
      scheduleMode: 'AUTO' | 'MANUAL';
      defaultStartTime: string;
      defaultEndTime: string;
      allowedDays: Array<{ date: string; startTime: string; endTime: string }>;
      isAccessLocked?: boolean;
    },
  ): Promise<any> {
    return await apiFetch(`/api/v1/analyst/staff-schedules/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async toggleStaffScheduleLock(
    userId: string,
    locked: boolean,
    reason?: string,
  ): Promise<any> {
    return await apiFetch(`/api/v1/analyst/staff-schedules/${userId}/toggle-lock`, {
      method: 'POST',
      body: JSON.stringify({ locked, reason }),
    });
  },

  // --------------------------------------------------
  // WRITTEN-OFF DEBTS REGISTRY (ჩამოწერილი ვალების რეესტრი)
  // --------------------------------------------------
  async searchDebtorsForWriteOff(q?: string): Promise<any[]> {
    const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    return await apiFetch<any[]>(`/api/v1/analyst/written-off-debts/search-debtors${qs}`);
  },

  async getWrittenOffDebts(filters?: {
    search?: string;
    category?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  }): Promise<{ items: any[]; stats: any }> {
    const params = new URLSearchParams();
    if (filters?.search) params.append('search', filters.search);
    if (filters?.category) params.append('category', filters.category);
    if (filters?.status) params.append('status', filters.status);
    if (filters?.dateFrom) params.append('dateFrom', filters.dateFrom);
    if (filters?.dateTo) params.append('dateTo', filters.dateTo);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return await apiFetch<{ items: any[]; stats: any }>(`/api/v1/analyst/written-off-debts${qs}`);
  },

  async createWrittenOffDebt(data: {
    caseNumber?: string;
    debtorName: string;
    personalId: string;
    entityType?: string;
    creditorName: string;
    creditorTaxId?: string;
    claimId?: string;
    debtorUserId?: string;
    stagedItemId?: string;
    originalAmount: number;
    writtenOffAmount: number;
    currency?: string;
    reasonCategory: string;
    reasonDescription: string;
    actNumber?: string;
    proofDocumentName?: string;
    proofDocumentUrl?: string;
    proofDocumentType?: string;
    writtenOffByName?: string;
    writtenOffDate?: string;
  }): Promise<any> {
    return await apiFetch('/api/v1/analyst/written-off-debts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async annulWrittenOffDebt(id: string, reason: string): Promise<any> {
    return await apiFetch(`/api/v1/analyst/written-off-debts/${id}/annul`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
};

export const visitsBackendService = {
  async getTasks(status?: string, district?: string): Promise<any[]> {
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.append('status', status);
    if (district && district !== 'ALL') params.append('district', district);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return await apiFetch(`/api/v1/visits/tasks${qs}`);
  },

  async getMetrics(): Promise<any> {
    return await apiFetch('/api/v1/visits/metrics');
  },

  async getTaskById(id: string): Promise<any> {
    return await apiFetch(`/api/v1/visits/tasks/${id}`);
  },

  async completeTask(
    id: string,
    data: {
      status: string;
      notes?: string;
      signatureUrl?: string;
      photos?: string[];
      collectedAmount?: number;
    }
  ): Promise<any> {
    return await apiFetch(`/api/v1/visits/tasks/${id}/complete`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async createTask(data: any): Promise<any> {
    return await apiFetch('/api/v1/visits/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};

export const crmBackendService = {
  async getQueue(search?: string, priority?: string): Promise<any[]> {
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (priority && priority !== 'ALL') params.append('priority', priority);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return await apiFetch(`/api/v1/crm/queue${qs}`);
  },

  async getClaimForCall(id: string): Promise<any> {
    return await apiFetch(`/api/v1/crm/claims/${id}`);
  },

  async logCall(data: {
    claimId: string;
    disposition: string;
    promisedDate?: string;
    promisedAmount?: number;
    notes: string;
    disputeReason?: string;
  }): Promise<any> {
    return await apiFetch('/api/v1/crm/call-log', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getStats(): Promise<any> {
    return await apiFetch('/api/v1/crm/stats');
  },

  async getDisputes(): Promise<any[]> {
    return await apiFetch('/api/v1/crm/disputes');
  },

  async updateDisputeStatus(
    disputeId: string,
    data: {
      status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED_ACCEPTED' | 'RESOLVED_REJECTED';
      resolutionNotes?: string;
    },
  ): Promise<any> {
    return await apiFetch(`/api/v1/crm/disputes/${disputeId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async saveClaimSchedule(claimId: string, data: {
    type: 'STANDARD' | 'NON_STANDARD';
    totalMonths: number;
    paymentDay: number;
    installments?: Array<{ installmentNo: number; dueDate?: string; amount: number }>;
    notes?: string;
  }): Promise<any> {
    return await apiFetch(`/api/v1/crm/claims/${claimId}/schedule`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async respondToSchedule(scheduleId: string, data: {
    decision: 'APPROVED' | 'REJECTED';
    comment?: string;
  }): Promise<any> {
    return await apiFetch(`/api/v1/crm/schedules/${scheduleId}/respond`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async addDebtorContact(claimId: string, data: {
    firstName: string;
    lastName?: string;
    phone: string;
    relationType?: string;
    email?: string;
    notes?: string;
  }): Promise<any> {
    return await apiFetch(`/api/v1/crm/claims/${claimId}/contacts`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async deleteDebtorContact(claimId: string, contactId: string): Promise<any> {
    return await apiFetch(`/api/v1/crm/claims/${claimId}/contacts/${contactId}`, {
      method: 'DELETE',
    });
  },
};

export const debtorScheduleService = {
  async respondToSchedule(scheduleId: string, data: {
    decision: 'APPROVED' | 'REJECTED';
    comment?: string;
  }): Promise<any> {
    return await apiFetch(`/api/v1/debtor/schedules/${scheduleId}/respond`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};

export interface SystemPageDefItem {
  path: string;
  label: string;
  group: string;
  roleGroup: string;
  description: string;
}

export const opsBackendService = {
  async getSystemPages(): Promise<SystemPageDefItem[]> {
    return await apiFetch('/api/v1/ops/system-pages');
  },

  async getStaff(): Promise<any[]> {
    return await apiFetch('/api/v1/ops/staff');
  },

  async createHrManager(data: {
    email: string;
    personalId: string;
    firstName: string;
    lastName: string;
    phone?: string;
    legalAddress?: string;
    actualAddress?: string;
    department?: string;
    allowedPages?: string[];
    sendEmail?: boolean;
  }): Promise<any> {
    return await apiFetch('/api/v1/ops/hr-managers', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async approveAndIssueCredentials(
    id: string,
    data: { allowedPages: string[]; role?: string; sendEmail?: boolean },
  ): Promise<any> {
    return await apiFetch(`/api/v1/ops/staff/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updatePageAccess(
    id: string,
    data: { allowedPages: string[]; userStatus?: 'ACTIVE' | 'SUSPENDED'; note?: string },
  ): Promise<any> {
    return await apiFetch(`/api/v1/ops/staff/${id}/access`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async getEmailLogs(): Promise<any[]> {
    return await apiFetch('/api/v1/ops/email-logs');
  },

  async updateStaff(
    id: string,
    data: {
      role?: string;
      department?: string;
      legalAddress?: string;
      actualAddress?: string;
      status?: string;
      phone?: string;
      contactPerson?: ContactPersonInfo;
    }
  ): Promise<any> {
    return await apiFetch(`/api/v1/ops/staff/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async deleteStaff(id: string): Promise<any> {
    return await apiFetch(`/api/v1/ops/staff/${id}`, {
      method: 'DELETE',
    });
  },

  async getStats(): Promise<any> {
    return await apiFetch('/api/v1/ops/stats');
  },

  // HR-Specific Endpoints
  async getHrEmployees(): Promise<any[]> {
    return await apiFetch('/api/v1/ops/hr/employees');
  },

  async createHrEmployee(data: {
    email: string;
    fullName?: string;
    firstName?: string;
    lastName?: string;
    gender?: 'MALE' | 'FEMALE';
    photoUrl?: string;
    personalId: string;
    legalAddress?: string;
    actualAddress?: string;
    role: 'ANALYST' | 'OPERATOR' | 'FIELD_OFFICER' | 'LEGAL' | 'ACCOUNTANT' | 'CONTENT_MANAGER';
    department?: string;
    phone?: string;
    contactPerson?: ContactPersonInfo;
    documents?: Array<{
      id: string;
      docType: string;
      docLabel: string;
      fileName: string;
      fileUrl: string;
      mimeType?: string;
      fileSize?: string;
      uploadedAt?: string;
    }>;
  }): Promise<any> {
    return await apiFetch('/api/v1/ops/hr/employees', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async uploadHrFile(
    endpoint: '/api/v1/ops/hr/documents/upload' | '/api/v1/ops/hr/photo/upload',
    file: File,
    fallbackError: string,
  ): Promise<{
    fileUrl: string;
    fileName: string;
    mimeType: string;
    fileSize: string;
  }> {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('debitinfo_access_token') : null;
    assertNotMonitoringWrite('POST', endpoint);
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${BASE_URL}${endpoint}`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.message || fallbackError);
    }
    return json?.data ?? json;
  },

  async uploadHrDocument(file: File) {
    return await this.uploadHrFile(
      '/api/v1/ops/hr/documents/upload',
      file,
      'დოკუმენტის ფაილის ატვირთვა ვერ მოხერხდა',
    );
  },

  async uploadHrPhoto(file: File) {
    return await this.uploadHrFile(
      '/api/v1/ops/hr/photo/upload',
      file,
      'პროფილის ფოტოს ატვირთვა ვერ მოხერხდა',
    );
  },

  async updateHrEmployeeDossier(id: string, data: any): Promise<any> {
    return await apiFetch(`/api/v1/ops/hr/employees/${id}/dossier`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async updateHrEmploymentStatus(
    id: string,
    data: { status: 'ACTIVE' | 'ON_LEAVE' | 'MATERNITY_LEAVE' | 'SICK_LEAVE' | 'TERMINATED'; reason?: string },
  ): Promise<any> {
    return await apiFetch(`/api/v1/ops/hr/employees/${id}/employment-status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
};

// ==========================================
// PAYMENTS & RECEIPT VERIFICATION SERVICE
// ==========================================
export interface PaymentReceiptItem {
  id: string;
  claimId: string;
  debtorId: string;
  debtorName: string;
  creditorId: string;
  creditorName: string;
  amount: number;
  currency: string;
  paymentDate: string;
  receiptNumber: string;
  documentTitle?: string | null;
  receiptFileUrl?: string | null;
  debtorNotes?: string | null;
  submittedByUserId?: string | null;
  submittedByRole?: string | null;
  submittedByName?: string | null;
  status: 'PENDING_CONFIRMATION' | 'CONFIRMED_BY_CREDITOR' | 'CONFIRMED_BY_ACCOUNTANT' | 'REJECTED';
  confirmedByRole?: 'CREDITOR' | 'ACCOUNTANT';
  confirmedByUserId?: string;
  confirmedByUserName?: string;
  confirmationReceiptUrl?: string;
  accountantOrderNumber?: string;
  accountantOrderNotes?: string;
  confirmedAt?: string;
  rejectedByUserId?: string | null;
  rejectedByName?: string | null;
  rejectionReason?: string | null;
  rejectedAt?: string | null;
  caseNumber?: string | null;
  debtorIdentification?: string | null;
  creditorTaxId?: string | null;
  createdAt: string;
  claim?: {
    caseNumber?: string;
    remainingAmount?: number;
    initialAmount?: number;
    status?: string;
  };
}

export interface AccountantCompanyGroup {
  creditorId: string;
  creditorName: string;
  creditorTaxId?: string | null;
  totalDocs: number;
  pendingDocs: number;
  verifiedDocs: number;
  rejectedDocs: number;
  totalConfirmedGEL: number;
}

export const paymentsService = {
  async submitDebtorReceipt(data: {
    amount: number;
    paymentDate?: string;
    receiptFileUrl?: string;
    documentTitle?: string;
    debtorNotes?: string;
    claimId?: string;
  }): Promise<PaymentReceiptItem> {
    return await apiFetch<PaymentReceiptItem>('/api/v1/payments/submit-receipt', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async uploadPaymentDocument(file: File): Promise<{
    fileUrl: string;
    fileName: string;
    fileSize: string;
  }> {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('debitinfo_access_token') : null;
    assertNotMonitoringWrite('POST', '/api/v1/payments/upload-document');
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${BASE_URL}/api/v1/payments/upload-document`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.message || 'ფაილის ატვირთვა ვერ მოხერხდა');
    }
    return json?.data ?? json;
  },

  async submitStaffDocument(data: {
    claimId?: string;
    caseNumber?: string;
    debtorPersonalId?: string;
    amount: number;
    paymentDate?: string;
    documentTitle?: string;
    receiptFileUrl?: string;
    notes?: string;
  }): Promise<PaymentReceiptItem> {
    return await apiFetch<PaymentReceiptItem>('/api/v1/payments/submit-staff-document', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async getMySubmissions(claimId?: string): Promise<PaymentReceiptItem[]> {
    const qs = claimId ? `?claimId=${encodeURIComponent(claimId)}` : '';
    return await apiFetch<PaymentReceiptItem[]>(`/api/v1/payments/my-submissions${qs}`);
  },

  async getDebtorPayments(): Promise<PaymentReceiptItem[]> {
    return await apiFetch<PaymentReceiptItem[]>('/api/v1/payments/debtor');
  },

  async getCreditorPayments(): Promise<{
    receipts: PaymentReceiptItem[];
    metrics: { totalReceipts: number; pendingCount: number; confirmedCount: number };
  }> {
    return await apiFetch<{
      receipts: PaymentReceiptItem[];
      metrics: { totalReceipts: number; pendingCount: number; confirmedCount: number };
    }>('/api/v1/payments/creditor');
  },

  async confirmByCreditor(receiptId: string, confirmationReceiptUrl?: string): Promise<PaymentReceiptItem> {
    return await apiFetch<PaymentReceiptItem>(`/api/v1/payments/${receiptId}/confirm-creditor`, {
      method: 'POST',
      body: JSON.stringify({ confirmationReceiptUrl }),
    });
  },

  async getAccountantPayments(): Promise<{
    receipts: PaymentReceiptItem[];
    groupedByCompany: AccountantCompanyGroup[];
    metrics: {
      totalCount: number;
      pendingCount: number;
      confirmedByCreditorCount: number;
      confirmedByAccountantCount: number;
      rejectedCount: number;
      totalConfirmedGEL: number;
    };
  }> {
    return await apiFetch<any>('/api/v1/payments/accountant');
  },

  async confirmByAccountant(receiptId: string, notes?: string): Promise<PaymentReceiptItem> {
    return await apiFetch<PaymentReceiptItem>(`/api/v1/payments/${receiptId}/confirm-accountant`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    });
  },

  async rejectByAccountant(receiptId: string, reason: string): Promise<PaymentReceiptItem> {
    return await apiFetch<PaymentReceiptItem>(`/api/v1/payments/${receiptId}/reject-accountant`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
};

export type BonusStaffRole = 'LEGAL' | 'FIELD_OFFICER' | 'OPERATOR' | 'ACCOUNTANT';

export interface RoleBonusRecordItem {
  id: string;
  caseNumber: string;
  reference: string;
  debtorName: string;
  identification: string;
  creditorName: string;
  claimAmount: number;
  baseAmount: number;
  bonusPercent: number;
  earnedBonus: number;
  resolvedAt: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string | null;
  categoryLabel: string;
}

export interface RoleBonusSummaryData {
  role: BonusStaffRole;
  roleTitle: string;
  subtitle: string;
  baseAmountLabel: string;
  bonusPercent: number;
  updatedBy: string;
  updatedAt: string | null;
  totalRecords: number;
  totalBaseAmount: number;
  totalEarnedBonus: number;
  byEmployee: Array<{
    employeeId: string;
    employeeName: string;
    employeeEmail: string | null;
    recordsCount: number;
    totalBaseAmount: number;
    totalEarnedBonus: number;
  }>;
  items: RoleBonusRecordItem[];
}

export interface AnalystBonusesOverview {
  overall: {
    totalEarnedBonus: number;
    totalBaseAmount: number;
    totalRecords: number;
  };
  configs: Array<{
    role: BonusStaffRole;
    roleTitle: string;
    bonusPercent: number;
    updatedBy: string;
    updatedAt: string | null;
  }>;
  byRole: Record<BonusStaffRole, RoleBonusSummaryData>;
}

export const bonusesService = {
  async getMySummary(role?: BonusStaffRole): Promise<RoleBonusSummaryData> {
    const qs = role ? `?role=${encodeURIComponent(role)}` : '';
    return await apiFetch<RoleBonusSummaryData>(`/api/v1/bonuses/my-summary${qs}`);
  },

  async getAnalystOverview(): Promise<AnalystBonusesOverview> {
    return await apiFetch<AnalystBonusesOverview>('/api/v1/bonuses/overview');
  },

  async updateRoleConfig(role: BonusStaffRole, bonusPercent: number) {
    return await apiFetch<{ role: BonusStaffRole; bonusPercent: number; updatedBy: string; updatedAt: string }>(
      '/api/v1/bonuses/config',
      {
        method: 'PUT',
        body: JSON.stringify({ role, bonusPercent }),
      },
    );
  },
};

// ==========================================
// CONTENT MANAGEMENT (CMS) SERVICE
// ==========================================
export interface CmsSectionItem {
  id: string;
  key: string;
  pageKey: 'home' | 'about' | 'contact' | string;
  pageLabel: string;
  sectionLabel: string;
  sortOrder: number;
  isVisible: boolean;
  content: Record<string, any>;
  updatedByName?: string | null;
  updatedAt?: string;
}

export interface CmsMediaItem {
  id: string;
  fileName: string;
  fileUrl: string;
  mimeType: string;
  sizeFormatted?: string | null;
  altText?: string | null;
  uploadedByName?: string | null;
  createdAt: string;
}

export interface CmsPostItem {
  id: string;
  title: string;
  slug: string;
  category: string;
  categoryCode: string;
  categoryKa: string;
  excerpt: string;
  content: string;
  coverImage?: string | null;
  author: string;
  authorName: string;
  authorRole: string;
  published: boolean;
  date: string;
  publishedAt: string;
  readTime: string;
  viewsCount: number;
  tags: string[];
}

export const resolveMediaUrl = (url?: string | null): string => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
};

export const cmsService = {
  async getPublicSections(pageKey?: 'home' | 'about' | 'contact'): Promise<{
    sections: CmsSectionItem[];
    sectionsMap: Record<string, { isVisible: boolean; content: Record<string, any> }>;
  }> {
    const qs = pageKey ? `?pageKey=${encodeURIComponent(pageKey)}` : '';
    return await apiFetch(`/api/v1/cms/public/sections${qs}`);
  },

  async getPublicPosts(): Promise<CmsPostItem[]> {
    return await apiFetch<CmsPostItem[]>('/api/v1/cms/public/posts');
  },

  async getAdminOverview(): Promise<{
    sections: CmsSectionItem[];
    posts: CmsPostItem[];
    media: CmsMediaItem[];
  }> {
    return await apiFetch('/api/v1/cms/admin/overview');
  },

  async updateSection(
    key: string,
    payload: { isVisible?: boolean; sectionLabel?: string; content?: Record<string, any> },
  ): Promise<CmsSectionItem> {
    return await apiFetch<CmsSectionItem>(`/api/v1/cms/sections/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async resetSection(key: string): Promise<CmsSectionItem> {
    return await apiFetch<CmsSectionItem>(`/api/v1/cms/sections/${encodeURIComponent(key)}/reset`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async createPost(data: {
    title: string;
    categoryCode?: string;
    categoryKa?: string;
    excerpt?: string;
    content: string;
    coverImage?: string;
    authorName?: string;
    authorRole?: string;
    published?: boolean;
    tags?: string[];
  }): Promise<CmsPostItem> {
    return await apiFetch<CmsPostItem>('/api/v1/cms/posts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updatePost(id: string, data: Partial<CmsPostItem> & { categoryCode?: string }): Promise<CmsPostItem> {
    return await apiFetch<CmsPostItem>(`/api/v1/cms/posts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  async deletePost(id: string): Promise<{ success: boolean; id: string }> {
    return await apiFetch(`/api/v1/cms/posts/${id}`, {
      method: 'DELETE',
    });
  },

  async getMedia(): Promise<CmsMediaItem[]> {
    return await apiFetch<CmsMediaItem[]>('/api/v1/cms/media');
  },

  async uploadMedia(file: File, altText?: string): Promise<CmsMediaItem> {
    const token =
      typeof window !== 'undefined' ? localStorage.getItem('debitinfo_access_token') : null;
    const formData = new FormData();
    if (altText?.trim()) {
      formData.append('altText', altText.trim());
    }
    assertNotMonitoringWrite('POST', '/api/v1/cms/media/upload');
    formData.append('file', file);
    const res = await fetch(`${BASE_URL}/api/v1/cms/media/upload`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(json?.message || 'მედია ფაილის ატვირთვა ვერ მოხერხდა');
    }
    return json?.data ?? json;
  },

  async deleteMedia(id: string): Promise<{ success: boolean; id: string }> {
    return await apiFetch(`/api/v1/cms/media/${id}`, {
      method: 'DELETE',
    });
  },
};
