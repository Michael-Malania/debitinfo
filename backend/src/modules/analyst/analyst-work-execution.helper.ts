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
    dutyFocusKa: 'საველე ვიზიტები, ადგილზე კომუნიკაცია და თანხების ამოღება',
  },
  OPERATOR: {
    role: 'OPERATOR',
    roleTitleKa: 'კრედიტ მენეჯერი',
    portalRoute: '/crm',
    portalLabelKa: 'CRM & ქოლ-ცენტრი',
    dutyFocusKa: 'მოვალეებთან ზარები, შეპირებები და გადახდის გრაფიკები',
  },
  LEGAL: {
    role: 'LEGAL',
    roleTitleKa: 'იურისტი',
    portalRoute: '/legal',
    portalLabelKa: 'იურიდიული პორტალი',
    dutyFocusKa: 'გაფრთხილებები, სარჩელები, სასამართლო და აღსრულება',
  },
};

function resolveDebtorName(debtor: any): string {
  if (!debtor) return 'დებიტორი';
  if (debtor.entityType === 'LEGAL') {
    return debtor.companyProfile?.companyName || debtor.email || 'იურიდიული პირი';
  }
  const fn = debtor.individualProfile?.firstName || '';
  const ln = debtor.individualProfile?.lastName || '';
  return `${fn} ${ln}`.trim() || debtor.email || 'ფიზიკური პირი';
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
  CLOSED: 'დასრულებული საქმე',
};

const VISIT_STATUS_LABELS_KA: Record<string, string> = {
  COMPLETED: 'წარმატებით შესრულებული',
  RESCHEDULED: 'გადადებული (მოვალის თხოვნით)',
  PENDING: 'დარჩენილი (დაგეგმილი)',
  UNREACHABLE: 'წარუმატებელი (ვერ მოიძებნა / ესკალაცია)',
};

const CALL_DISPOSITION_LABELS_KA: Record<string, string> = {
  PROMISE_TO_PAY: 'გადახდის დაპირება',
  REFUSED: 'უარი გადახდაზე',
  WRONG_NUMBER: 'არასწორი ნომერი',
  CALLBACK: 'უკუკავშირი (განსახორციელებელი)',
  VOICEMAIL: 'ხმოვანი შეტყობინება',
  DISPUTE_RAISED: 'დავა დაფიქსირდა',
};

const SCHEDULE_STATUS_LABELS_KA: Record<string, string> = {
  APPROVED: 'დამტკიცებული გრაფიკი',
  PENDING_DEBTOR_APPROVAL: 'დებიტორის დასტურის მოლოდინში',
  REJECTED: 'უარყოფილი გრაფიკი',
};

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

  // Parallel live DB queries mirroring each role portal's exact sources of truth
  const [
    staffUsers,
    allFieldTasks,
    allCrmCallLogs,
    assignedOperatorClaims,
    activeCrmPoolCount,
    allRepaymentSchedules,
    allLegalCases,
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
            debtor: { include: { individualProfile: true, companyProfile: true } },
          },
        },
      },
      orderBy: [{ priority: 'asc' }, { scheduledTime: 'desc' }],
    }),
    prisma.crmCallLog.findMany({
      include: {
        claim: {
          include: {
            debtor: { include: { individualProfile: true, companyProfile: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.debtClaim.findMany({
      where: { assignedOperatorId: { not: null } },
      include: {
        debtor: { include: { individualProfile: true, companyProfile: true } },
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
            debtor: { include: { individualProfile: true, companyProfile: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.legalCase.findMany({
      include: {
        claim: {
          include: {
            debtor: { include: { individualProfile: true, companyProfile: true } },
          },
        },
      },
      orderBy: [{ priority: 'asc' }, { updatedAt: 'desc' }],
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

    const tasks: SyncedDutyItem[] = [];
    let roleSpecificMetrics: Record<string, any> = {};
    let dutyHighlights: Array<{ label: string; value: string; tone?: string }> = [];

    if (u.role === UserRole.FIELD_OFFICER) {
      const myVisits = allFieldTasks.filter(
        (t) =>
          t.officerId === u.id &&
          isWithinDateBounds(t.completedAt || t.scheduledTime, fromDate, toDate),
      );

      for (const v of myVisits) {
        let bucket: WorkExecutionBucket = 'REMAINING';
        if (v.status === VisitStatus.COMPLETED) bucket = 'COMPLETED';
        else if (
          v.status === VisitStatus.RESCHEDULED ||
          v.status === VisitStatus.UNREACHABLE
        ) {
          bucket = 'IN_PROGRESS';
        }

        // Visitor comment ("დეტალური აღწერა / ვიზიტის კომენტარი *") appears ONLY for visits
        // actually executed by the visitor (both successful and unsuccessful), never on PENDING memos.
        const isExecutedVisit = v.status !== VisitStatus.PENDING;
        const visitorComment =
          isExecutedVisit && v.notes && v.notes.trim().length > 0 ? v.notes.trim() : null;

        const debtorName = resolveDebtorName(v.claim?.debtor);
        const amt =
          v.status === VisitStatus.COMPLETED
            ? Number(
                v.collectedAmount !== null && v.collectedAmount !== undefined
                  ? v.collectedAmount
                  : v.claim?.remainingAmount || 0,
              )
            : Number(v.claim?.remainingAmount || 0);

        tasks.push({
          id: v.id,
          bucket,
          dutyType: 'FIELD_VISIT',
          dutyTypeLabelKa: 'საველე ვიზიტი',
          title: `ვიზიტი: ${debtorName}`,
          referenceCode: v.claim?.caseNumber || 'N/A',
          counterparty: `${debtorName}${v.addressSnapshot || v.district ? ` (${v.district || v.addressSnapshot})` : ''}`,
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

      const completed = myVisits.filter((v) => v.status === VisitStatus.COMPLETED);
      const rescheduled = myVisits.filter((v) => v.status === VisitStatus.RESCHEDULED);
      const pending = myVisits.filter((v) => v.status === VisitStatus.PENDING);
      const unreachable = myVisits.filter((v) => v.status === VisitStatus.UNREACHABLE);
      const recoveredAmountGel = completed.reduce(
        (sum, v) =>
          sum +
          Number(
            v.collectedAmount !== null && v.collectedAmount !== undefined
              ? v.collectedAmount
              : v.claim?.remainingAmount || 0,
          ),
        0,
      );
      const urgentCount = [...pending, ...unreachable].filter(
        (v) => v.priority === 'URGENT' || v.priority === 'HIGH',
      ).length;

      roleSpecificMetrics = {
        totalScheduled: myVisits.length,
        completed: completed.length,
        rescheduled: rescheduled.length,
        pending: pending.length,
        unreachable: unreachable.length,
        urgentCount,
        recoveredAmountGel,
      };
      dutyHighlights = [
        { label: 'დასრულებული ვიზიტი', value: `${completed.length} / ${myVisits.length}`, tone: 'emerald' },
        { label: 'ამოღებული თანხა', value: `${recoveredAmountGel.toLocaleString('ka-GE')} ₾`, tone: 'blue' },
        { label: 'გადადებული / მიუწვდ.', value: `${rescheduled.length} / ${unreachable.length}`, tone: 'amber' },
      ];
    } else if (u.role === UserRole.OPERATOR) {
      const myClaims = assignedOperatorClaims.filter(
        (c) => c.assignedOperatorId === u.id && isWithinDateBounds(c.updatedAt, fromDate, toDate),
      );
      const myCalls = allCrmCallLogs.filter(
        (l) => l.operatorId === u.id && isWithinDateBounds(l.createdAt, fromDate, toDate),
      );
      const mySchedules = allRepaymentSchedules.filter(
        (s) => s.createdById === u.id && isWithinDateBounds(s.updatedAt, fromDate, toDate),
      );

      const callsToday = myCalls.filter((c) => c.createdAt >= startOfToday).length;
      const ptpCalls = myCalls.filter((c) => c.disposition === CallDisposition.PROMISE_TO_PAY).length;
      const callbackCalls = myCalls.filter((c) => c.disposition === CallDisposition.CALLBACK).length;
      const approvedSchedules = mySchedules.filter((s) => s.approvalStatus === 'APPROVED').length;
      const pendingSchedules = mySchedules.filter(
        (s) => s.approvalStatus === 'PENDING_DEBTOR_APPROVAL',
      ).length;

      const calledClaimIds = new Set(myCalls.map((c) => c.claimId));

      for (const claim of myClaims) {
        let bucket: WorkExecutionBucket = 'REMAINING';
        let statusLabelKa = 'ზარის მოლოდინში';
        if (claim.status === ClaimStatus.SETTLED || claim.status === ClaimStatus.CLEAN) {
          bucket = 'COMPLETED';
          statusLabelKa = 'დახურული საქმე';
        } else if (
          claim.status === ClaimStatus.RESTRUCTURED ||
          claim.status === ClaimStatus.DISPUTED ||
          calledClaimIds.has(claim.id)
        ) {
          bucket = 'IN_PROGRESS';
          statusLabelKa = 'მიმდინარე მოლაპარაკება';
        }

        const debtorName = resolveDebtorName(claim.debtor);
        tasks.push({
          id: `claim-${claim.id}`,
          bucket,
          dutyType: 'ASSIGNED_CLAIM',
          dutyTypeLabelKa: 'მიბმული საქმე',
          title: `მოვალის დამუშავება: ${debtorName}`,
          referenceCode: claim.caseNumber,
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

      for (const sched of mySchedules) {
        let bucket: WorkExecutionBucket = 'IN_PROGRESS';
        if (sched.approvalStatus === 'APPROVED') bucket = 'COMPLETED';
        else if (sched.approvalStatus === 'REJECTED') bucket = 'REMAINING';

        const debtorName = resolveDebtorName(sched.claim?.debtor);
        tasks.push({
          id: `sched-${sched.id}`,
          bucket,
          dutyType: 'REPAYMENT_SCHEDULE',
          dutyTypeLabelKa: 'გადახდის გრაფიკი',
          title: `გრაფიკი (${sched.totalMonths} თვე): ${debtorName}`,
          referenceCode: sched.claim?.caseNumber || 'N/A',
          counterparty: debtorName,
          amountGel: Number(sched.monthlyAmount || 0),
          statusCode: sched.approvalStatus,
          statusLabelKa: SCHEDULE_STATUS_LABELS_KA[sched.approvalStatus] || sched.approvalStatus,
          priority: sched.approvalStatus === 'REJECTED' ? 'HIGH' : 'REGULAR',
          timestamp: sched.updatedAt.toISOString(),
          notes: sched.notes,
          isSharedQueue: false,
        });
      }

      for (const call of myCalls) {
        const bucket: WorkExecutionBucket =
          call.disposition === CallDisposition.CALLBACK ? 'IN_PROGRESS' : 'COMPLETED';
        const debtorName = resolveDebtorName(call.claim?.debtor);
        tasks.push({
          id: `call-${call.id}`,
          bucket,
          dutyType: 'CRM_CALL',
          dutyTypeLabelKa: 'განხორციელებული ზარი',
          title: `ზარი: ${debtorName}`,
          referenceCode: call.claim?.caseNumber || 'N/A',
          counterparty: debtorName,
          amountGel: call.promisedAmount ? Number(call.promisedAmount) : null,
          statusCode: call.disposition,
          statusLabelKa: CALL_DISPOSITION_LABELS_KA[call.disposition] || call.disposition,
          priority: call.disposition === CallDisposition.CALLBACK ? 'HIGH' : 'REGULAR',
          timestamp: call.createdAt.toISOString(),
          dueDate: call.promisedDate ? call.promisedDate.toISOString() : null,
          notes: call.notes,
          isSharedQueue: false,
        });
      }

      roleSpecificMetrics = {
        callsToday,
        dailyTarget: 60,
        totalCalls: myCalls.length,
        ptpCalls,
        callbackCalls,
        approvedSchedules,
        pendingSchedules,
        assignedClaimsCount: myClaims.length,
        activeCrmPoolCount,
      };
      dutyHighlights = [
        { label: 'დღის ზარები / გეგმა', value: `${callsToday} / 60`, tone: 'blue' },
        { label: 'შეთანხმებული გრაფიკები', value: `${approvedSchedules} დამტკ. / ${pendingSchedules} ლოდინში`, tone: 'emerald' },
        { label: 'დაპირება (PTP) / ზარები', value: `${ptpCalls} / ${myCalls.length}`, tone: 'indigo' },
      ];
    } else if (u.role === UserRole.LEGAL) {
      const myCases = allLegalCases.filter(
        (c) => c.assignedLawyerId === u.id && isWithinDateBounds(c.updatedAt, fromDate, toDate),
      );
      const inCourtStages = ['COURT_PROCEEDINGS', 'SETTLEMENT', 'ENFORCEMENT'];
      const inCourtStatuses: LegalCaseStatus[] = [
        LegalCaseStatus.IN_COURT,
        LegalCaseStatus.DECISION_ENFORCED,
        LegalCaseStatus.APPEALED,
      ];

      for (const lc of myCases) {
        let bucket: WorkExecutionBucket = 'REMAINING';
        if (lc.stage === 'CLOSED' || lc.status === LegalCaseStatus.CLOSED) {
          bucket = 'COMPLETED';
        } else if (inCourtStages.includes(lc.stage) || inCourtStatuses.includes(lc.status)) {
          bucket = 'IN_PROGRESS';
        }

        const debtorName = resolveDebtorName(lc.claim?.debtor);
        tasks.push({
          id: lc.id,
          bucket,
          dutyType: 'LEGAL_CASE',
          dutyTypeLabelKa: 'იურიდიული საქმე',
          title: `${lc.caseNumber}: ${debtorName}`,
          referenceCode: lc.courtCaseNumber || lc.claim?.caseNumber || lc.caseNumber,
          counterparty: `${debtorName}${lc.courtInstance ? ` • ${lc.courtInstance}` : ''}`,
          amountGel: Number(lc.claim?.remainingAmount || 0),
          statusCode: lc.stage,
          statusLabelKa: LEGAL_STAGE_LABELS_KA[lc.stage] || lc.stage,
          priority: lc.priority || 'MEDIUM',
          timestamp: (lc.resolvedAt || lc.updatedAt || lc.createdAt).toISOString(),
          dueDate: (lc.deadlineDate || lc.nextHearingDate)?.toISOString() || null,
          notes: lc.legalOpinion || lc.settlementTerms,
          isSharedQueue: false,
        });
      }

      // Also expose shared unassigned LegalCase pool items so Legal Portal's open board is synced
      const poolSubset =
        myCases.length === 0
          ? unassignedLegalCases.filter((c) => isWithinDateBounds(c.updatedAt, fromDate, toDate))
          : [];
      for (const lc of poolSubset) {
        let bucket: WorkExecutionBucket = 'REMAINING';
        if (lc.stage === 'CLOSED' || lc.status === LegalCaseStatus.CLOSED) bucket = 'COMPLETED';
        else if (inCourtStages.includes(lc.stage) || inCourtStatuses.includes(lc.status)) bucket = 'IN_PROGRESS';
        const debtorName = resolveDebtorName(lc.claim?.debtor);
        tasks.push({
          id: `pool-${lc.id}`,
          bucket,
          dutyType: 'LEGAL_CASE_POOL',
          dutyTypeLabelKa: 'იურიდიული ბორდი (საერთო რიგი)',
          title: `${lc.caseNumber}: ${debtorName}`,
          referenceCode: lc.courtCaseNumber || lc.claim?.caseNumber || lc.caseNumber,
          counterparty: debtorName,
          amountGel: Number(lc.claim?.remainingAmount || 0),
          statusCode: lc.stage,
          statusLabelKa: LEGAL_STAGE_LABELS_KA[lc.stage] || lc.stage,
          priority: lc.priority || 'MEDIUM',
          timestamp: lc.updatedAt.toISOString(),
          dueDate: (lc.deadlineDate || lc.nextHearingDate)?.toISOString() || null,
          notes: lc.legalOpinion,
          isSharedQueue: true,
        });
      }

      const closedCount = myCases.filter(
        (c) => c.stage === 'CLOSED' || c.status === LegalCaseStatus.CLOSED,
      ).length;
      const inCourtCount = myCases.filter((c) => c.stage === 'COURT_PROCEEDINGS').length;
      const enforcementCount = myCases.filter(
        (c) => c.stage === 'ENFORCEMENT' || c.status === LegalCaseStatus.DECISION_ENFORCED,
      ).length;
      const sequestrationsCount = myCases.filter((c) => c.hasSequestration).length;
      const urgentDeadlinesCount = myCases.filter((c) => {
        if (c.deadlineDate) {
          const diffDays = (new Date(c.deadlineDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
          return diffDays > 0 && diffDays <= 2;
        }
        return c.priority === 'HIGH' && c.stage === 'LAWSUIT_PREPARATION';
      }).length;
      const recoveredTotalGel = myCases.reduce(
        (acc, c) =>
          acc +
          Math.max(
            Number(c.recoveredAmount || 0),
            Number(c.claim?.initialAmount || 0) - Number(c.claim?.remainingAmount || 0),
          ),
        0,
      );

      roleSpecificMetrics = {
        totalAssignedCases: myCases.length,
        closedCount,
        inCourtCount,
        enforcementCount,
        sequestrationsCount,
        urgentDeadlinesCount,
        recoveredTotalGel,
        unassignedPoolCases: unassignedLegalCases.length,
      };
      dutyHighlights = [
        { label: 'სასამართლო / აღსრულება', value: `${inCourtCount} / ${enforcementCount}`, tone: 'indigo' },
        { label: 'დადებული ყადაღები', value: `${sequestrationsCount} საქმე`, tone: 'amber' },
        { label: 'საერთო იურიდიული რიგი', value: `${unassignedLegalCases.length} საქმე`, tone: 'slate' },
      ];
    }

    tasks.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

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
      dutyHighlights,
      roleSpecificMetrics,
      tasks,
    };
  });

  // Apply text search filter if supplied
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
              t.counterparty.toLowerCase().includes(q),
          ),
      )
    : employees;

  // Build synchronized per-role live overview cards directly from the portal DB state
  const byRoleSummary = operationalRoles.map((role) => {
    const meta = STAFF_EXECUTION_ROLE_META[role];
    const roleEmployees = employees.filter((e) => e.role === role);
    const completed = roleEmployees.reduce((s, e) => s + e.completedCount, 0);
    const inProgress = roleEmployees.reduce((s, e) => s + e.inProgressCount, 0);
    const remaining = roleEmployees.reduce((s, e) => s + e.remainingCount, 0);
    const total = completed + inProgress + remaining;

    let portalLiveQueueLabel = '';
    if (role === UserRole.FIELD_OFFICER) {
      const done = allFieldTasks.filter((t) => t.status === VisitStatus.COMPLETED).length;
      const open = allFieldTasks.filter((t) => t.status !== VisitStatus.COMPLETED).length;
      portalLiveQueueLabel = `სულ ვიზიტები: ${allFieldTasks.length} (შესრ.: ${done}, დარჩ.: ${open})`;
    } else if (role === UserRole.OPERATOR) {
      const callsToday = allCrmCallLogs.filter((c) => c.createdAt >= startOfToday).length;
      portalLiveQueueLabel = `აქტიური CRM რიგი: ${activeCrmPoolCount} | დღის ზარები: ${callsToday}`;
    } else if (role === UserRole.LEGAL) {
      const closed = allLegalCases.filter((c) => c.stage === 'CLOSED').length;
      portalLiveQueueLabel = `იურიდიული საქმეები: ${allLegalCases.length} (დასრ.: ${closed})`;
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
    totals,
    byRoleSummary,
    employees: filteredEmployees,
  };
}
