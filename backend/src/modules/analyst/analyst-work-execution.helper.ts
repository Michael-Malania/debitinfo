import {
  CallDisposition,
  ClaimStatus,
  LegalCaseStatus,
  UserRole,
  VisitStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type WorkExecutionBucket = 'COMPLETED' | 'IN_PROGRESS' | 'REMAINING';

export interface StaffExecutionFilters {
  role?: string;
  staffId?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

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
  bucket: WorkExecutionBucket;
  criterionKey: string;
  criterionLabelKa: string;
  criterionTone: string;
  criteriaKeys: string[];
  dutyType: string;
  dutyTypeLabelKa: string;
  title: string;
  referenceCode: string;
  creditorName: string;
  debtorName: string;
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

export const ROLE_CRITERIA_DEFINITIONS: Record<string, CriterionDefinition[]> = {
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

export const STAFF_EXECUTION_ROLE_META: Record<
  string,
  {
    role: string;
    roleTitleKa: string;
    portalRoute: string;
    portalLabelKa: string;
    dutyFocusKa: string;
  }
> = {
  FIELD_OFFICER: {
    role: 'FIELD_OFFICER',
    roleTitleKa: 'ვიზიტორი',
    portalRoute: '/field-officer',
    portalLabelKa: 'ვიზიტორის პორტალი',
    dutyFocusKa: 'ჩანიშნული და განხორციელებული ვიზიტები, შეთანხმებები, გრაფიკები, დაპირებები და კომენტარები',
  },
  OPERATOR: {
    role: 'OPERATOR',
    roleTitleKa: 'კრედიტ მენეჯერი',
    portalRoute: '/crm',
    portalLabelKa: 'კრედიტ მენეჯერის პორტალი',
    dutyFocusKa: 'ჩანიშნული და განხორციელებული ზარები, შეთანხმებები, გრაფიკები, დაპირებები და კომენტარები',
  },
  LEGAL: {
    role: 'LEGAL',
    roleTitleKa: 'იურისტი',
    portalRoute: '/legal',
    portalLabelKa: 'იურიდიული პორტალი',
    dutyFocusKa: 'შეტანილი სარჩელები, მიღწეული შეთანხმებები, მოგებული დავები, გრაფიკები და სააღსრულებო წარმოება',
  },
};

const PARTY_INCLUDE = {
  include: { individualProfile: true, companyProfile: true },
};

function resolvePartyName(party: any, fallback: string): string {
  if (!party) return fallback;
  if (party.companyProfile?.companyName) {
    return party.companyProfile.companyName;
  }
  const fn = party.individualProfile?.firstName || '';
  const ln = party.individualProfile?.lastName || '';
  return `${fn} ${ln}`.trim() || party.email || party.personalId || fallback;
}

function resolveUserDisplayName(u: any): string {
  const fn = u.staffProfile?.firstName || u.individualProfile?.firstName || '';
  const ln = u.staffProfile?.lastName || u.individualProfile?.lastName || '';
  return (
    u.staffProfile?.fullName ||
    (fn || ln ? `${fn} ${ln}`.trim() : '') ||
    u.email?.split('@')[0] ||
    'თანამშრომელი'
  );
}

function parseDateBounds(filters?: StaffExecutionFilters): {
  fromDate: Date | null;
  toDate: Date | null;
} {
  let fromDate: Date | null = null;
  let toDate: Date | null = null;
  if (filters?.dateFrom) {
    const parsed = new Date(filters.dateFrom);
    if (!Number.isNaN(parsed.getTime())) {
      parsed.setHours(0, 0, 0, 0);
      fromDate = parsed;
    }
  }
  if (filters?.dateTo) {
    const parsed = new Date(filters.dateTo);
    if (!Number.isNaN(parsed.getTime())) {
      parsed.setHours(23, 59, 59, 999);
      toDate = parsed;
    }
  }
  return { fromDate, toDate };
}

function isWithinDateBounds(
  rawDate: Date | string | null | undefined,
  fromDate: Date | null,
  toDate: Date | null,
): boolean {
  if (!fromDate && !toDate) return true;
  if (!rawDate) return false;
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return false;
  if (fromDate && d < fromDate) return false;
  if (toDate && d > toDate) return false;
  return true;
}

const LEGAL_STAGE_LABELS_KA: Record<string, string> = {
  OFFICIAL_WARNING: 'ოფიციალური გაფრთხილება',
  LAWSUIT_PREPARATION: 'სარჩელის მომზადება',
  COURT_PROCEEDINGS: 'სასამართლო წარმოება',
  SETTLEMENT: 'მორიგების ეტაპი',
  ENFORCEMENT: 'სააღსრულებო წარმოება',
  CLOSED: 'დასრულებული წარმოება',
};

const VISIT_STATUS_LABELS_KA: Record<string, string> = {
  COMPLETED: 'წარმატებით განხორციელებული',
  RESCHEDULED: 'გადადებული (მოვალის თხოვნით)',
  PENDING: 'ჩანიშნული (დაგეგმილი)',
  UNREACHABLE: 'წარუმატებელი (ვერ მოიძებნა)',
};

const CALL_DISPOSITION_LABELS_KA: Record<string, string> = {
  PROMISE_TO_PAY: 'გადახდის დაპირება',
  REFUSED: 'უარი გადახდაზე',
  WRONG_NUMBER: 'არასწორი ნომერი',
  CALLBACK: 'ჩანიშნული გადარეკვა',
  VOICEMAIL: 'ხმოვანი შეტყობინება',
  DISPUTE_RAISED: 'დავა დაფიქსირდა',
};

const SCHEDULE_STATUS_LABELS_KA: Record<string, string> = {
  APPROVED: 'მიღწეული / დამტკიცებული გრაფიკი',
  PENDING_DEBTOR_APPROVAL: 'დებიტორის დასტურის მოლოდინში',
  REJECTED: 'უარყოფილი გრაფიკი',
};

function findCriterionMeta(
  role: string,
  key: string,
  fallbackLabel = 'დავალება',
  fallbackTone = 'slate',
): CriterionDefinition {
  const list = ROLE_CRITERIA_DEFINITIONS[role] || [];
  const found = list.find((c) => c.key === key);
  return found || { key, labelKa: fallbackLabel, tone: fallbackTone };
}

function appendStandaloneNotes(
  tasks: SyncedDutyItem[],
  noteEvents: any[],
  userId: string,
  role: string,
  fromDate: Date | null,
  toDate: Date | null,
) {
  const commentMeta = findCriterionMeta(role, 'COMMENT_ADDED', 'დადებული კომენტარი', 'amber');
  for (const ev of noteEvents) {
    if (ev.authorId !== userId) continue;
    if (!isWithinDateBounds(ev.createdAt, fromDate, toDate)) continue;
    const text = String(ev.description || '').trim();
    if (!text) continue;
    const claimObj = ev.claim || ev.legalCase?.claim;
    const creditorName = resolvePartyName(claimObj?.creditor, 'კრედიტორი');
    const debtorName = resolvePartyName(claimObj?.debtor, 'დებიტორი');
    tasks.push({
      id: `note-${ev.id}`,
      bucket: 'COMPLETED',
      criterionKey: commentMeta.key,
      criterionLabelKa: commentMeta.labelKa,
      criterionTone: commentMeta.tone,
      criteriaKeys: [commentMeta.key],
      dutyType: 'TIMELINE_COMMENT',
      dutyTypeLabelKa: 'დადებული კომენტარი',
      title: `კომენტარი: ${debtorName}`,
      referenceCode: ev.legalCase?.caseNumber || claimObj?.caseNumber || 'N/A',
      creditorName,
      debtorName,
      counterparty: debtorName,
      amountGel: claimObj?.remainingAmount ? Number(claimObj.remainingAmount) : null,
      statusCode: ev.actionType || 'NOTE_ADDED',
      statusLabelKa: 'კომენტარი დაფიქსირებულია',
      priority: 'REGULAR',
      timestamp: ev.createdAt.toISOString(),
      notes: text,
      isSharedQueue: false,
    });
  }
}

function appendSchedulesForStaff(
  tasks: SyncedDutyItem[],
  schedules: any[],
  userId: string,
  role: string,
  scheduleCriterionKey: string,
  fromDate: Date | null,
  toDate: Date | null,
  excludedClaimIds?: Set<string>,
) {
  for (const sched of schedules) {
    if (sched.createdById !== userId) continue;
    if (!isWithinDateBounds(sched.updatedAt, fromDate, toDate)) continue;
    if (excludedClaimIds && excludedClaimIds.has(sched.claimId)) continue;

    const isApproved = sched.approvalStatus === 'APPROVED';
    const hasNotes = Boolean(sched.notes && String(sched.notes).trim());
    const criteriaKeys: string[] = [scheduleCriterionKey];
    if (isApproved) criteriaKeys.unshift('AGREEMENT_REACHED');
    if (hasNotes && (role === UserRole.OPERATOR || role === UserRole.FIELD_OFFICER)) {
      criteriaKeys.push('COMMENT_ADDED');
    }

    const primaryMeta = findCriterionMeta(
      role,
      isApproved ? 'AGREEMENT_REACHED' : scheduleCriterionKey,
      'გადახდის გრაფიკი',
      'teal',
    );
    const creditorName = resolvePartyName(sched.claim?.creditor, 'კრედიტორი');
    const debtorName = resolvePartyName(sched.claim?.debtor, 'დებიტორი');

    tasks.push({
      id: `sched-${sched.id}`,
      bucket: isApproved ? 'COMPLETED' : sched.approvalStatus === 'REJECTED' ? 'REMAINING' : 'IN_PROGRESS',
      criterionKey: primaryMeta.key,
      criterionLabelKa: primaryMeta.labelKa,
      criterionTone: primaryMeta.tone,
      criteriaKeys,
      dutyType: 'REPAYMENT_SCHEDULE',
      dutyTypeLabelKa: 'გადახდის გრაფიკი',
      title: `გრაფიკი (${sched.totalMonths} თვე): ${debtorName}`,
      referenceCode: sched.claim?.caseNumber || 'N/A',
      creditorName,
      debtorName,
      counterparty: debtorName,
      amountGel: Number(sched.monthlyAmount || 0),
      statusCode: sched.approvalStatus,
      statusLabelKa: SCHEDULE_STATUS_LABELS_KA[sched.approvalStatus] || sched.approvalStatus,
      priority: sched.approvalStatus === 'REJECTED' ? 'HIGH' : 'REGULAR',
      timestamp: sched.updatedAt.toISOString(),
      notes: sched.notes || null,
      isSharedQueue: false,
    });
  }
}

function buildFieldOfficerTasks(
  userId: string,
  allFieldTasks: any[],
  allRepaymentSchedules: any[],
  noteEvents: any[],
  fromDate: Date | null,
  toDate: Date | null,
): { tasks: SyncedDutyItem[]; roleSpecificMetrics: Record<string, any> } {
  const tasks: SyncedDutyItem[] = [];
  const myVisits = allFieldTasks.filter(
    (t) =>
      t.officerId === userId &&
      isWithinDateBounds(t.completedAt || t.scheduledTime, fromDate, toDate),
  );

  for (const v of myVisits) {
    const isExecuted = v.status !== VisitStatus.PENDING;
    const isCompleted = v.status === VisitStatus.COMPLETED;
    const isRescheduled = v.status === VisitStatus.RESCHEDULED;
    const visitorComment =
      isExecuted && v.notes && String(v.notes).trim().length > 0
        ? String(v.notes).trim()
        : null;

    const criteriaKeys: string[] = ['VISIT'];
    if (v.status === VisitStatus.PENDING || isRescheduled) {
      criteriaKeys.push('SCHEDULED_VISITS');
    }
    if (isExecuted) {
      criteriaKeys.push('EXECUTED_VISITS');
    }
    if (isCompleted || Number(v.collectedAmount || 0) > 0) {
      criteriaKeys.push('AGREEMENT_REACHED');
    }
    if (isCompleted || isRescheduled) {
      criteriaKeys.push('PROMISE');
    }
    if (visitorComment) {
      criteriaKeys.push('COMMENT_ADDED');
    }

    const primaryKey = isCompleted
      ? 'AGREEMENT_REACHED'
      : isExecuted
      ? 'EXECUTED_VISITS'
      : 'SCHEDULED_VISITS';
    const primaryMeta = findCriterionMeta(UserRole.FIELD_OFFICER, primaryKey);

    let bucket: WorkExecutionBucket = 'REMAINING';
    if (isCompleted) bucket = 'COMPLETED';
    else if (isRescheduled || v.status === VisitStatus.UNREACHABLE) bucket = 'IN_PROGRESS';

    const creditorName = resolvePartyName(v.claim?.creditor, 'კრედიტორი');
    const debtorName = resolvePartyName(v.claim?.debtor, 'დებიტორი');
    const locationHint = v.district || v.addressSnapshot || null;
    const amt = isCompleted
      ? Number(
          v.collectedAmount !== null && v.collectedAmount !== undefined
            ? v.collectedAmount
            : v.claim?.remainingAmount || 0,
        )
      : Number(v.claim?.remainingAmount || 0);

    tasks.push({
      id: v.id,
      bucket,
      criterionKey: primaryMeta.key,
      criterionLabelKa: primaryMeta.labelKa,
      criterionTone: primaryMeta.tone,
      criteriaKeys,
      dutyType: 'FIELD_VISIT',
      dutyTypeLabelKa: 'ვიზიტი',
      title: `ვიზიტი: ${debtorName}`,
      referenceCode: v.claim?.caseNumber || 'N/A',
      creditorName,
      debtorName,
      counterparty: `${debtorName}${locationHint ? ` (${locationHint})` : ''}`,
      locationHint,
      amountGel: amt,
      statusCode: v.status,
      statusLabelKa: VISIT_STATUS_LABELS_KA[v.status] || v.status,
      priority: v.priority || 'REGULAR',
      timestamp: (v.completedAt || v.scheduledTime || v.createdAt).toISOString(),
      dueDate: v.scheduledTime ? v.scheduledTime.toISOString() : null,
      notes: visitorComment,
      visitComment: visitorComment,
      isSharedQueue: false,
    });
  }

  appendSchedulesForStaff(
    tasks,
    allRepaymentSchedules,
    userId,
    UserRole.FIELD_OFFICER,
    'SCHEDULE_CREATED',
    fromDate,
    toDate,
  );
  appendStandaloneNotes(tasks, noteEvents, userId, UserRole.FIELD_OFFICER, fromDate, toDate);

  const recoveredAmountGel = myVisits
    .filter((v) => v.status === VisitStatus.COMPLETED)
    .reduce(
      (sum, v) =>
        sum +
        Number(
          v.collectedAmount !== null && v.collectedAmount !== undefined
            ? v.collectedAmount
            : v.claim?.remainingAmount || 0,
        ),
      0,
    );

  return {
    tasks,
    roleSpecificMetrics: {
      totalVisits: myVisits.length,
      recoveredAmountGel,
    },
  };
}

function buildOperatorTasks(
  userId: string,
  assignedOperatorClaims: any[],
  allCrmCallLogs: any[],
  allRepaymentSchedules: any[],
  noteEvents: any[],
  fromDate: Date | null,
  toDate: Date | null,
  startOfToday: Date,
  activeCrmPoolCount: number,
): { tasks: SyncedDutyItem[]; roleSpecificMetrics: Record<string, any> } {
  const tasks: SyncedDutyItem[] = [];
  const myClaims = assignedOperatorClaims.filter(
    (c) => c.assignedOperatorId === userId && isWithinDateBounds(c.updatedAt, fromDate, toDate),
  );
  const myCalls = allCrmCallLogs.filter(
    (l) => l.operatorId === userId && isWithinDateBounds(l.createdAt, fromDate, toDate),
  );
  const calledClaimIds = new Set(myCalls.map((c) => c.claimId));

  for (const claim of myClaims) {
    const isClosedAgreement =
      claim.status === ClaimStatus.SETTLED || claim.status === ClaimStatus.CLEAN;
    const isRestructured = claim.status === ClaimStatus.RESTRUCTURED;
    const hasBeenCalled = calledClaimIds.has(claim.id);

    // Only emit an ASSIGNED_CLAIM item for uncalled scheduled calls or settled/restructured outcomes
    // to avoid double-counting calls that already appear from myCalls
    if (!hasBeenCalled || isClosedAgreement) {
      const criteriaKeys: string[] = [];
      let primaryKey = 'SCHEDULED_CALL';
      let statusLabelKa = 'ჩანიშნული ზარი (დასარეკი)';
      let bucket: WorkExecutionBucket = 'REMAINING';

      if (isClosedAgreement) {
        criteriaKeys.push('AGREEMENT_REACHED');
        primaryKey = 'AGREEMENT_REACHED';
        statusLabelKa = 'მიღწეული შეთანხმება / დაფარული';
        bucket = 'COMPLETED';
      } else if (isRestructured) {
        criteriaKeys.push('AGREEMENT_REACHED', 'SCHEDULE_CREATED');
        primaryKey = 'AGREEMENT_REACHED';
        statusLabelKa = 'რესტრუქტურიზაცია / გრაფიკი';
        bucket = 'IN_PROGRESS';
      } else {
        criteriaKeys.push('SCHEDULED_CALL');
      }

      const primaryMeta = findCriterionMeta(UserRole.OPERATOR, primaryKey);
      const creditorName = resolvePartyName(claim.creditor, 'კრედიტორი');
      const debtorName = resolvePartyName(claim.debtor, 'დებიტორი');
      tasks.push({
        id: `claim-${claim.id}`,
        bucket,
        criterionKey: primaryMeta.key,
        criterionLabelKa: primaryMeta.labelKa,
        criterionTone: primaryMeta.tone,
        criteriaKeys,
        dutyType: 'ASSIGNED_CLAIM',
        dutyTypeLabelKa: 'მიბმული საქმე',
        title: `მოვალის დამუშავება: ${debtorName}`,
        referenceCode: claim.caseNumber,
        creditorName,
        debtorName,
        counterparty: debtorName,
        amountGel: Number(claim.remainingAmount || 0),
        statusCode: claim.status,
        statusLabelKa,
        priority: claim.daysOverdue >= 60 ? 'HIGH' : 'REGULAR',
        timestamp: claim.updatedAt.toISOString(),
        notes: `ვადაგადაცილება: ${claim.daysOverdue} დღე`,
        isSharedQueue: false,
      });
    }
  }

  appendSchedulesForStaff(
    tasks,
    allRepaymentSchedules,
    userId,
    UserRole.OPERATOR,
    'SCHEDULE_CREATED',
    fromDate,
    toDate,
  );

  for (const call of myCalls) {
    const isCallback = call.disposition === CallDisposition.CALLBACK;
    const isPromise =
      call.disposition === CallDisposition.PROMISE_TO_PAY ||
      Boolean(call.promisedDate) ||
      Boolean(call.promisedAmount);
    const hasComment = Boolean(call.notes && String(call.notes).trim());

    const criteriaKeys: string[] = ['CALLS_MADE'];
    if (isCallback) criteriaKeys.push('SCHEDULED_CALL');
    if (isPromise) criteriaKeys.push('PROMISE');
    if (hasComment) criteriaKeys.push('COMMENT_ADDED');

    const primaryKey = isCallback
      ? 'SCHEDULED_CALL'
      : isPromise
      ? 'PROMISE'
      : 'CALLS_MADE';
    const primaryMeta = findCriterionMeta(UserRole.OPERATOR, primaryKey);

    const creditorName = resolvePartyName(call.claim?.creditor, 'კრედიტორი');
    const debtorName = resolvePartyName(call.claim?.debtor, 'დებიტორი');
    tasks.push({
      id: `call-${call.id}`,
      bucket: isCallback ? 'IN_PROGRESS' : 'COMPLETED',
      criterionKey: primaryMeta.key,
      criterionLabelKa: primaryMeta.labelKa,
      criterionTone: primaryMeta.tone,
      criteriaKeys,
      dutyType: 'CRM_CALL',
      dutyTypeLabelKa: isCallback ? 'ჩანიშნული ზარი' : 'განხორციელებული ზარი',
      title: `ზარი: ${debtorName}`,
      referenceCode: call.claim?.caseNumber || 'N/A',
      creditorName,
      debtorName,
      counterparty: debtorName,
      amountGel: call.promisedAmount ? Number(call.promisedAmount) : null,
      statusCode: call.disposition,
      statusLabelKa: CALL_DISPOSITION_LABELS_KA[call.disposition] || call.disposition,
      priority: isCallback ? 'HIGH' : 'REGULAR',
      timestamp: call.createdAt.toISOString(),
      dueDate: call.promisedDate ? call.promisedDate.toISOString() : null,
      notes: call.notes || null,
      isSharedQueue: false,
    });
  }

  appendStandaloneNotes(tasks, noteEvents, userId, UserRole.OPERATOR, fromDate, toDate);

  return {
    tasks,
    roleSpecificMetrics: {
      callsToday: myCalls.filter((c) => c.createdAt >= startOfToday).length,
      dailyTarget: 60,
      activeCrmPoolCount,
    },
  };
}

function buildLegalTasks(
  userId: string,
  allLegalCases: any[],
  unassignedLegalCases: any[],
  allRepaymentSchedules: any[],
  fromDate: Date | null,
  toDate: Date | null,
): { tasks: SyncedDutyItem[]; roleSpecificMetrics: Record<string, any> } {
  const tasks: SyncedDutyItem[] = [];
  const myCases = allLegalCases.filter(
    (c) => c.assignedLawyerId === userId && isWithinDateBounds(c.updatedAt, fromDate, toDate),
  );
  const poolSubset =
    myCases.length === 0
      ? unassignedLegalCases.filter((c) => isWithinDateBounds(c.updatedAt, fromDate, toDate))
      : [];

  const lawyerScheduleClaimIds = new Set(
    allRepaymentSchedules
      .filter((s) => s.createdById === userId || s.createdByRole === 'LEGAL')
      .map((s) => s.claimId),
  );

  const mapCase = (lc: any, isPool: boolean) => {
    const isLawsuitFiled =
      Boolean(lc.checklistLawsuitDrafted) ||
      Boolean(lc.lawsuitFiledAt) ||
      lc.stage === 'COURT_PROCEEDINGS' ||
      lc.status === LegalCaseStatus.IN_COURT;

    const isAgreementReached =
      lc.stage === 'SETTLEMENT' ||
      lc.outcome === 'SETTLED' ||
      lc.claim?.status === ClaimStatus.SETTLED;

    const isWonDispute =
      (typeof lc.outcome === 'string' && lc.outcome.startsWith('WON')) ||
      ((lc.stage === 'CLOSED' || lc.status === LegalCaseStatus.CLOSED) &&
        lc.outcome !== 'SETTLED' &&
        lc.outcome !== 'LOST');

    const isScheduleApplied =
      Boolean(lc.settlementTerms && String(lc.settlementTerms).trim()) ||
      lc.claim?.status === ClaimStatus.RESTRUCTURED ||
      lawyerScheduleClaimIds.has(lc.claimId);

    const isEnforcement =
      lc.stage === 'ENFORCEMENT' ||
      lc.status === LegalCaseStatus.DECISION_ENFORCED ||
      Boolean(lc.enforcedAt) ||
      Boolean(lc.executionSheetNumber && String(lc.executionSheetNumber).trim());

    const criteriaKeys: string[] = [];
    if (isLawsuitFiled) criteriaKeys.push('LAWSUIT_FILED');
    if (isAgreementReached) criteriaKeys.push('AGREEMENT_REACHED');
    if (isWonDispute) criteriaKeys.push('WON_DISPUTE');
    if (isScheduleApplied) criteriaKeys.push('SCHEDULE_APPLIED');
    if (isEnforcement) criteriaKeys.push('ENFORCEMENT');

    const primaryOrder = [
      'WON_DISPUTE',
      'ENFORCEMENT',
      'AGREEMENT_REACHED',
      'SCHEDULE_APPLIED',
      'LAWSUIT_FILED',
    ];
    const matchedPrimaryKey = primaryOrder.find((k) => criteriaKeys.includes(k));
    const primaryMeta = matchedPrimaryKey
      ? findCriterionMeta(UserRole.LEGAL, matchedPrimaryKey)
      : {
          key: lc.stage || 'LAWSUIT_PREPARATION',
          labelKa: LEGAL_STAGE_LABELS_KA[lc.stage] || 'სარჩელის მომზადება',
          tone: 'slate',
        };

    const inCourtStages = ['COURT_PROCEEDINGS', 'SETTLEMENT', 'ENFORCEMENT'];
    const inCourtStatuses: LegalCaseStatus[] = [
      LegalCaseStatus.IN_COURT,
      LegalCaseStatus.DECISION_ENFORCED,
      LegalCaseStatus.APPEALED,
    ];
    let bucket: WorkExecutionBucket = 'REMAINING';
    if (lc.stage === 'CLOSED' || lc.status === LegalCaseStatus.CLOSED) bucket = 'COMPLETED';
    else if (inCourtStages.includes(lc.stage) || inCourtStatuses.includes(lc.status)) {
      bucket = 'IN_PROGRESS';
    }

    const creditorName = resolvePartyName(lc.claim?.creditor, 'კრედიტორი');
    const debtorName = resolvePartyName(lc.claim?.debtor, 'დებიტორი');
    const locationHint = lc.courtInstance || null;
    const notesParts: string[] = [];
    if (lc.settlementTerms) notesParts.push(`გრაფიკი: ${lc.settlementTerms}`);
    if (lc.legalOpinion) notesParts.push(lc.legalOpinion);

    tasks.push({
      id: isPool ? `pool-${lc.id}` : lc.id,
      bucket,
      criterionKey: primaryMeta.key,
      criterionLabelKa: primaryMeta.labelKa,
      criterionTone: primaryMeta.tone,
      criteriaKeys,
      dutyType: isPool ? 'LEGAL_CASE_POOL' : 'LEGAL_CASE',
      dutyTypeLabelKa: isPool ? 'იურიდიული ბორდი (საერთო რიგი)' : 'იურიდიული საქმე',
      title: `${lc.caseNumber}: ${debtorName}`,
      referenceCode: lc.courtCaseNumber || lc.claim?.caseNumber || lc.caseNumber,
      creditorName,
      debtorName,
      counterparty: `${debtorName}${locationHint ? ` • ${locationHint}` : ''}`,
      locationHint,
      amountGel: Number(lc.claim?.remainingAmount || 0),
      statusCode: lc.stage,
      statusLabelKa: LEGAL_STAGE_LABELS_KA[lc.stage] || lc.stage,
      priority: lc.priority || 'MEDIUM',
      timestamp: (lc.resolvedAt || lc.updatedAt || lc.createdAt).toISOString(),
      dueDate: (lc.deadlineDate || lc.nextHearingDate)?.toISOString() || null,
      notes: notesParts.length > 0 ? notesParts.join(' • ') : null,
      isSharedQueue: isPool,
    });
  };

  for (const lc of myCases) mapCase(lc, false);
  for (const lc of poolSubset) mapCase(lc, true);

  const representedClaimIds = new Set([...myCases, ...poolSubset].map((c) => c.claimId));
  appendSchedulesForStaff(
    tasks,
    allRepaymentSchedules,
    userId,
    UserRole.LEGAL,
    'SCHEDULE_APPLIED',
    fromDate,
    toDate,
    representedClaimIds,
  );

  const recoveredTotalGel = myCases.reduce(
    (acc, c) =>
      acc +
      Math.max(
        Number(c.recoveredAmount || 0),
        Number(c.claim?.initialAmount || 0) - Number(c.claim?.remainingAmount || 0),
      ),
    0,
  );

  return {
    tasks,
    roleSpecificMetrics: {
      totalAssignedCases: myCases.length,
      recoveredTotalGel,
      unassignedPoolCases: unassignedLegalCases.length,
    },
  };
}

export async function buildStaffWorkExecutionReport(
  prisma: PrismaService,
  filters?: StaffExecutionFilters,
) {
  const operationalRoles: UserRole[] = [
    UserRole.FIELD_OFFICER,
    UserRole.OPERATOR,
    UserRole.LEGAL,
  ];

  const { fromDate, toDate } = parseDateBounds(filters);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const whereUser: any = {
    role:
      filters?.role &&
      filters.role !== 'ALL' &&
      operationalRoles.includes(filters.role as UserRole)
        ? (filters.role as UserRole)
        : { in: operationalRoles },
  };
  if (filters?.staffId) {
    whereUser.id = filters.staffId;
  }

  const [
    staffUsers,
    allFieldTasks,
    allCrmCallLogs,
    assignedOperatorClaims,
    activeCrmPoolCount,
    allRepaymentSchedules,
    allLegalCases,
    noteEvents,
  ] = await Promise.all([
    prisma.user.findMany({
      where: whereUser,
      include: {
        staffProfile: true,
        individualProfile: true,
        staffWorkSchedule: true,
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'desc' }],
    }),
    prisma.fieldVisitTask.findMany({
      include: {
        claim: {
          include: {
            creditor: PARTY_INCLUDE,
            debtor: PARTY_INCLUDE,
          },
        },
      },
      orderBy: [{ priority: 'asc' }, { scheduledTime: 'desc' }],
    }),
    prisma.crmCallLog.findMany({
      include: {
        claim: {
          include: {
            creditor: PARTY_INCLUDE,
            debtor: PARTY_INCLUDE,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.debtClaim.findMany({
      where: { assignedOperatorId: { not: null } },
      include: {
        creditor: PARTY_INCLUDE,
        debtor: PARTY_INCLUDE,
      },
      orderBy: [{ daysOverdue: 'desc' }, { remainingAmount: 'desc' }],
    }),
    prisma.debtClaim.count({
      where: {
        status: {
          in: [ClaimStatus.ACTIVE, ClaimStatus.OVERDUE, ClaimStatus.IN_LITIGATION],
        },
      },
    }),
    prisma.repaymentSchedule.findMany({
      include: {
        claim: {
          include: {
            creditor: PARTY_INCLUDE,
            debtor: PARTY_INCLUDE,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.legalCase.findMany({
      include: {
        claim: {
          include: {
            creditor: PARTY_INCLUDE,
            debtor: PARTY_INCLUDE,
          },
        },
      },
      orderBy: [{ priority: 'asc' }, { updatedAt: 'desc' }],
    }),
    prisma.caseTimelineEvent.findMany({
      where: { actionType: 'NOTE_ADDED' },
      include: {
        claim: {
          include: {
            creditor: PARTY_INCLUDE,
            debtor: PARTY_INCLUDE,
          },
        },
        legalCase: {
          select: {
            id: true,
            caseNumber: true,
            claim: {
              include: {
                creditor: PARTY_INCLUDE,
                debtor: PARTY_INCLUDE,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const unassignedLegalCases = allLegalCases.filter((c) => !c.assignedLawyerId);

  const employees = staffUsers.map((u) => {
    const fullName = resolveUserDisplayName(u);
    const meta = STAFF_EXECUTION_ROLE_META[u.role] || {
      role: u.role,
      roleTitleKa: u.role,
      portalRoute: '/',
      portalLabelKa: 'პორტალი',
      dutyFocusKa: 'სამსახურებრივი მოვალეობები',
    };

    let built: { tasks: SyncedDutyItem[]; roleSpecificMetrics: Record<string, any> } = {
      tasks: [],
      roleSpecificMetrics: {},
    };

    if (u.role === UserRole.FIELD_OFFICER) {
      built = buildFieldOfficerTasks(
        u.id,
        allFieldTasks,
        allRepaymentSchedules,
        noteEvents,
        fromDate,
        toDate,
      );
    } else if (u.role === UserRole.OPERATOR) {
      built = buildOperatorTasks(
        u.id,
        assignedOperatorClaims,
        allCrmCallLogs,
        allRepaymentSchedules,
        noteEvents,
        fromDate,
        toDate,
        startOfToday,
        activeCrmPoolCount,
      );
    } else if (u.role === UserRole.LEGAL) {
      built = buildLegalTasks(
        u.id,
        allLegalCases,
        unassignedLegalCases,
        allRepaymentSchedules,
        fromDate,
        toDate,
      );
    }

    const tasks = built.tasks.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );

    const roleCriteriaDefs = ROLE_CRITERIA_DEFINITIONS[u.role] || [];
    const criteriaCounts: Record<string, number> = {};
    const criteriaItems: CriterionCountItem[] = roleCriteriaDefs.map((def) => {
      const count = tasks.filter((t) => t.criteriaKeys.includes(def.key)).length;
      criteriaCounts[def.key] = count;
      return { ...def, count };
    });

    const dutyHighlights = criteriaItems.map((c) => ({
      key: c.key,
      label: c.labelKa,
      value: String(c.count),
      tone: c.tone,
    }));

    const completedCount = tasks.filter((t) => t.bucket === 'COMPLETED').length;
    const inProgressCount = tasks.filter((t) => t.bucket === 'IN_PROGRESS').length;
    const remainingCount = tasks.filter((t) => t.bucket === 'REMAINING').length;
    const urgentCount = tasks.filter(
      (t) =>
        t.bucket !== 'COMPLETED' &&
        (t.priority === 'URGENT' || t.priority === 'HIGH'),
    ).length;
    const totalCount = tasks.length;
    const completionRatePct =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return {
      id: u.id,
      personalId: u.personalId,
      email: u.email,
      phone: u.phone || u.staffProfile?.internalExt || null,
      internalExt: u.staffProfile?.internalExt || null,
      fullName,
      photoUrl: u.staffProfile?.photoUrl || null,
      role: u.role,
      roleTitleKa: meta.roleTitleKa,
      department: u.staffProfile?.department || meta.roleTitleKa,
      portalRoute: meta.portalRoute,
      portalLabelKa: meta.portalLabelKa,
      dutyFocusKa: meta.dutyFocusKa,
      systemStatus: u.status,
      employmentStatus: u.staffProfile?.status || u.status,
      joinedDate: (u.staffProfile?.joinedDate || u.createdAt).toISOString(),
      completedCount,
      inProgressCount,
      remainingCount,
      urgentCount,
      totalCount,
      completionRatePct,
      lastActivityAt: tasks.length > 0 ? tasks[0].timestamp : null,
      criteriaCounts,
      criteriaItems,
      dutyHighlights,
      roleSpecificMetrics: built.roleSpecificMetrics,
      tasks,
    };
  });

  const q = filters?.search?.trim().toLowerCase() || '';
  const filteredEmployees = q
    ? employees.filter(
        (e) =>
          e.fullName.toLowerCase().includes(q) ||
          e.personalId.toLowerCase().includes(q) ||
          e.roleTitleKa.toLowerCase().includes(q) ||
          e.email.toLowerCase().includes(q) ||
          e.tasks.some(
            (t) =>
              t.title.toLowerCase().includes(q) ||
              t.referenceCode.toLowerCase().includes(q) ||
              t.creditorName.toLowerCase().includes(q) ||
              t.debtorName.toLowerCase().includes(q) ||
              t.counterparty.toLowerCase().includes(q),
          ),
      )
    : employees;

  const byRoleSummary = operationalRoles.map((role) => {
    const meta = STAFF_EXECUTION_ROLE_META[role];
    const defs = ROLE_CRITERIA_DEFINITIONS[role] || [];
    const roleEmployees = employees.filter((e) => e.role === role);
    const completed = roleEmployees.reduce((s, e) => s + e.completedCount, 0);
    const inProgress = roleEmployees.reduce((s, e) => s + e.inProgressCount, 0);
    const remaining = roleEmployees.reduce((s, e) => s + e.remainingCount, 0);
    const total = completed + inProgress + remaining;

    const criteriaTotals: CriterionCountItem[] = defs.map((def) => ({
      ...def,
      count: roleEmployees.reduce(
        (s, e) => s + (e.criteriaCounts[def.key] || 0),
        0,
      ),
    }));

    let portalLiveQueueLabel = '';
    if (role === UserRole.FIELD_OFFICER) {
      const done = allFieldTasks.filter((t) => t.status === VisitStatus.COMPLETED).length;
      const open = allFieldTasks.filter((t) => t.status !== VisitStatus.COMPLETED).length;
      portalLiveQueueLabel = `სულ ვიზიტი: ${allFieldTasks.length} (განხორც.: ${done}, ჩანიშნ.: ${open})`;
    } else if (role === UserRole.OPERATOR) {
      const callsToday = allCrmCallLogs.filter((c) => c.createdAt >= startOfToday).length;
      portalLiveQueueLabel = `აქტიური CRM რიგი: ${activeCrmPoolCount} | დღის ზარები: ${callsToday}`;
    } else if (role === UserRole.LEGAL) {
      const wonOrSettled = allLegalCases.filter(
        (c) => c.stage === 'SETTLEMENT' || c.stage === 'CLOSED',
      ).length;
      portalLiveQueueLabel = `იურიდიული საქმეები: ${allLegalCases.length} (შეთანხმ./მოგებ.: ${wonOrSettled})`;
    }

    return {
      role,
      roleTitleKa: meta.roleTitleKa,
      portalRoute: meta.portalRoute,
      portalLabelKa: meta.portalLabelKa,
      dutyFocusKa: meta.dutyFocusKa,
      employeesCount: roleEmployees.length,
      completedCount: completed,
      inProgressCount: inProgress,
      remainingCount: remaining,
      completionRatePct: total > 0 ? Math.round((completed / total) * 100) : 0,
      portalLiveQueueLabel,
      criteriaDefinitions: defs,
      criteriaTotals,
    };
  });

  const totals = {
    employeesCount: filteredEmployees.length,
    completedCount: filteredEmployees.reduce((s, e) => s + e.completedCount, 0),
    inProgressCount: filteredEmployees.reduce((s, e) => s + e.inProgressCount, 0),
    remainingCount: filteredEmployees.reduce((s, e) => s + e.remainingCount, 0),
    urgentCount: filteredEmployees.reduce((s, e) => s + e.urgentCount, 0),
  };

  return {
    syncedAt: new Date().toISOString(),
    roleCriteriaDefinitions: ROLE_CRITERIA_DEFINITIONS,
    totals,
    byRoleSummary,
    employees: filteredEmployees,
  };
}
