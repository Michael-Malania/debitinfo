import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  UserRole,
  VisitStatus,
  CallDisposition,
  PaymentReceiptStatus,
} from '@prisma/client';

export type BonusStaffRole = 'LEGAL' | 'FIELD_OFFICER' | 'OPERATOR' | 'ACCOUNTANT';

interface BonusRoleConfigMeta {
  settingKey: string;
  defaultPercent: number;
  titleKa: string;
  subtitleKa: string;
  baseAmountLabelKa: string;
}

export const BONUS_ROLE_META: Record<BonusStaffRole, BonusRoleConfigMeta> = {
  LEGAL: {
    settingKey: 'LEGAL_BONUS_PERCENT',
    defaultPercent: 5,
    titleKa: 'იურისტები',
    subtitleKa: 'დასრულებული იურიდიული საქმეებიდან ამოღებული თანხების მიხედვით',
    baseAmountLabelKa: 'ამოღებული თანხა (₾)',
  },
  FIELD_OFFICER: {
    settingKey: 'FIELD_OFFICER_BONUS_PERCENT',
    defaultPercent: 3,
    titleKa: 'ვიზიტორები',
    subtitleKa: 'წარმატებით შესრულებული საველე ვიზიტებიდან ამოღებული თანხების მიხედვით',
    baseAmountLabelKa: 'ვიზიტით ამოღებული (₾)',
  },
  OPERATOR: {
    settingKey: 'OPERATOR_BONUS_PERCENT',
    defaultPercent: 2,
    titleKa: 'კრედიტ მენეჯერები (CRM)',
    subtitleKa: 'მოლაპარაკებებით დაფარული და შეთანხმებული (PTP) თანხების მიხედვით',
    baseAmountLabelKa: 'დაფარული / შეთანხმებული (₾)',
  },
  ACCOUNTANT: {
    settingKey: 'ACCOUNTANT_BONUS_PERCENT',
    defaultPercent: 1,
    titleKa: 'ბუღალტრები',
    subtitleKa: 'დადასტურებული საბანკო ქვითრებისა და ორდერების მოცულობის მიხედვით',
    baseAmountLabelKa: 'დადასტურებული თანხა (₾)',
  },
};

export interface BonusRecordItem {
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
  resolvedAt: Date | string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string | null;
  categoryLabel: string;
}

export interface BonusEmployeeAggregate {
  employeeId: string;
  employeeName: string;
  employeeEmail: string | null;
  recordsCount: number;
  totalBaseAmount: number;
  totalEarnedBonus: number;
}

export interface RoleBonusSummary {
  role: BonusStaffRole;
  roleTitle: string;
  subtitle: string;
  baseAmountLabel: string;
  bonusPercent: number;
  updatedBy: string;
  updatedAt: Date | null;
  totalRecords: number;
  totalBaseAmount: number;
  totalEarnedBonus: number;
  byEmployee: BonusEmployeeAggregate[];
  items: BonusRecordItem[];
}

function roundMoney(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
}

function extractDebtorMeta(debtor: any): { name: string; identification: string } {
  if (!debtor) return { name: 'უცნობი მოვალე', identification: '—' };
  if (debtor.companyProfile) {
    return {
      name: debtor.companyProfile.companyName || debtor.email || 'კომპანია',
      identification: debtor.companyProfile.taxId || debtor.personalId || '—',
    };
  }
  const fn = debtor.individualProfile?.firstName || '';
  const ln = debtor.individualProfile?.lastName || '';
  return {
    name: `${fn} ${ln}`.trim() || debtor.email || 'ფიზიკური პირი',
    identification: debtor.personalId || '—',
  };
}

function extractCreditorName(creditor: any): string {
  if (!creditor) return 'სს ლიდერ კრედიტი';
  if (creditor.companyProfile?.companyName) return creditor.companyProfile.companyName;
  if (creditor.individualProfile) {
    return `${creditor.individualProfile.firstName || ''} ${creditor.individualProfile.lastName || ''}`.trim() || creditor.email;
  }
  return creditor.email || 'კრედიტორი';
}

@Injectable()
export class BonusesService {
  constructor(private readonly prisma: PrismaService) {}

  async getRoleConfig(role: BonusStaffRole) {
    const meta = BONUS_ROLE_META[role];
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: meta.settingKey },
    });
    const parsed = setting ? Number(setting.value) : meta.defaultPercent;
    return {
      role,
      bonusPercent:
        Number.isFinite(parsed) && parsed >= 0 ? parsed : meta.defaultPercent,
      updatedBy: setting?.updatedBy || 'სისტემური ნაგულისხმევი',
      updatedAt: setting?.updatedAt || null,
    };
  }

  async updateRoleConfig(role: string, bonusPercent: number, user?: any) {
    if (!['LEGAL', 'FIELD_OFFICER', 'OPERATOR', 'ACCOUNTANT'].includes(role)) {
      throw new BadRequestException('არასწორი თანამშრომლის როლი');
    }
    if (!Number.isFinite(bonusPercent) || bonusPercent < 0 || bonusPercent > 100) {
      throw new BadRequestException('ბონუსის პროცენტი უნდა იყოს 0-დან 100-მდე');
    }

    const validRole = role as BonusStaffRole;
    const meta = BONUS_ROLE_META[validRole];
    const cleanPercent = roundMoney(bonusPercent);
    const actor = user?.staffProfile?.fullName || user?.name || user?.email || 'ანალიტიკოსი';

    const saved = await this.prisma.systemSetting.upsert({
      where: { key: meta.settingKey },
      update: { value: String(cleanPercent), updatedBy: actor },
      create: {
        key: meta.settingKey,
        value: String(cleanPercent),
        updatedBy: actor,
      },
    });

    if (user?.id) {
      await this.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'UPDATE_ROLE_BONUS_RATE',
          entity: 'SYSTEM_SETTING',
          entityId: meta.settingKey,
          metadata: { role: validRole, bonusPercent: cleanPercent, updatedBy: actor },
        },
      });
    }

    return {
      role: validRole,
      bonusPercent: cleanPercent,
      updatedBy: saved.updatedBy,
      updatedAt: saved.updatedAt,
    };
  }

  async getRoleSummary(role: BonusStaffRole, scopeUserId?: string): Promise<RoleBonusSummary> {
    const cfg = await this.getRoleConfig(role);
    const rate = cfg.bonusPercent;
    const meta = BONUS_ROLE_META[role];
    let items: BonusRecordItem[] = [];

    if (role === 'LEGAL') {
      const where: any = { stage: 'CLOSED' };
      if (scopeUserId) {
        where.OR = [{ assignedLawyerId: scopeUserId }, { assignedLawyerId: null }];
      }
      const rows = await this.prisma.legalCase.findMany({
        where,
        include: {
          claim: {
            include: {
              debtor: { include: { companyProfile: true, individualProfile: true } },
              creditor: { include: { companyProfile: true, individualProfile: true } },
            },
          },
          assignedLawyer: { include: { staffProfile: true } },
        },
        orderBy: [{ resolvedAt: 'desc' }, { updatedAt: 'desc' }],
      });

      items = rows.map((c) => {
        const d = extractDebtorMeta(c.claim?.debtor);
        const baseAmount = roundMoney(Number(c.recoveredAmount || 0));
        return {
          id: c.id,
          caseNumber: c.caseNumber,
          reference: c.courtCaseNumber || c.courtInstance || 'დასრულებული საქმე',
          debtorName: d.name,
          identification: d.identification,
          creditorName: extractCreditorName(c.claim?.creditor),
          claimAmount: roundMoney(Number(c.claim?.remainingAmount || 0)),
          baseAmount,
          bonusPercent: rate,
          earnedBonus: roundMoney(baseAmount * (rate / 100)),
          resolvedAt: c.resolvedAt || c.updatedAt,
          employeeId: c.assignedLawyerId || 'unassigned-legal',
          employeeName:
            c.assignedLawyer?.staffProfile?.fullName ||
            c.assignedLawyer?.email ||
            'მთავარი იურისტი',
          employeeEmail: c.assignedLawyer?.email || null,
          categoryLabel: 'იურიდიული დასრულება',
        };
      });
    } else if (role === 'FIELD_OFFICER') {
      const where: any = { status: VisitStatus.COMPLETED };
      if (scopeUserId) {
        where.officerId = scopeUserId;
      }
      const tasks = await this.prisma.fieldVisitTask.findMany({
        where,
        include: {
          claim: {
            include: {
              debtor: { include: { companyProfile: true, individualProfile: true } },
              creditor: { include: { companyProfile: true, individualProfile: true } },
            },
          },
          officer: { include: { staffProfile: true } },
        },
        orderBy: [{ completedAt: 'desc' }, { updatedAt: 'desc' }],
      });

      items = tasks.map((t) => {
        const d = extractDebtorMeta(t.claim?.debtor);
        const paidDelta = Math.max(
          0,
          Number(t.claim?.initialAmount || 0) - Number(t.claim?.remainingAmount || 0),
        );
        const fallbackBase = paidDelta > 0 ? paidDelta : Number(t.claim?.remainingAmount || 0);
        const baseAmount = roundMoney(
          t.collectedAmount !== null && t.collectedAmount !== undefined
            ? Number(t.collectedAmount)
            : fallbackBase,
        );
        return {
          id: t.id,
          caseNumber: t.claim?.caseNumber || '—',
          reference: `${t.district} • ${t.addressSnapshot}`,
          debtorName: d.name,
          identification: d.identification,
          creditorName: extractCreditorName(t.claim?.creditor),
          claimAmount: roundMoney(Number(t.claim?.remainingAmount || 0)),
          baseAmount,
          bonusPercent: rate,
          earnedBonus: roundMoney(baseAmount * (rate / 100)),
          resolvedAt: t.completedAt || t.updatedAt,
          employeeId: t.officerId,
          employeeName:
            t.officer?.staffProfile?.fullName || t.officer?.email || 'საველე ვიზიტორი',
          employeeEmail: t.officer?.email || null,
          categoryLabel: 'შესრულებული ვიზიტი',
        };
      });
    } else if (role === 'OPERATOR') {
      const logWhere: any = { disposition: CallDisposition.PROMISE_TO_PAY };
      if (scopeUserId) {
        logWhere.operatorId = scopeUserId;
      }
      const ptpLogs = await this.prisma.crmCallLog.findMany({
        where: logWhere,
        include: {
          claim: {
            include: {
              debtor: { include: { companyProfile: true, individualProfile: true } },
              creditor: { include: { companyProfile: true, individualProfile: true } },
            },
          },
          operator: { include: { staffProfile: true } },
        },
        orderBy: { createdAt: 'desc' },
      });

      // Deduplicate per claim+operator so multiple calls on the same claim don't double-count
      const seen = new Set<string>();
      for (const l of ptpLogs) {
        const key = `${l.operatorId}:${l.claimId}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const d = extractDebtorMeta(l.claim?.debtor);
        const paidDelta = Math.max(
          0,
          Number(l.claim?.initialAmount || 0) - Number(l.claim?.remainingAmount || 0),
        );
        const baseAmount = roundMoney(
          paidDelta > 0 ? paidDelta : Number(l.promisedAmount || 0),
        );
        items.push({
          id: l.id,
          caseNumber: l.claim?.caseNumber || '—',
          reference: l.claim?.agreementNumber || 'სატელეფონო შეთანხმება (PTP)',
          debtorName: d.name,
          identification: d.identification,
          creditorName: extractCreditorName(l.claim?.creditor),
          claimAmount: roundMoney(Number(l.claim?.remainingAmount || 0)),
          baseAmount,
          bonusPercent: rate,
          earnedBonus: roundMoney(baseAmount * (rate / 100)),
          resolvedAt: l.createdAt,
          employeeId: l.operatorId,
          employeeName:
            l.operator?.staffProfile?.fullName || l.operator?.email || 'კრედიტ მენეჯერი',
          employeeEmail: l.operator?.email || null,
          categoryLabel: paidDelta > 0 ? 'დაფარული თანხა' : 'დაპირებული (PTP)',
        });
      }
    } else if (role === 'ACCOUNTANT') {
      const receipts = await this.prisma.paymentReceipt.findMany({
        where: {
          status: {
            in: [
              PaymentReceiptStatus.CONFIRMED_BY_ACCOUNTANT,
              PaymentReceiptStatus.CONFIRMED_BY_CREDITOR,
            ],
          },
        },
        include: {
          claim: {
            include: {
              debtor: { include: { companyProfile: true, individualProfile: true } },
              creditor: { include: { companyProfile: true, individualProfile: true } },
            },
          },
        },
        orderBy: [{ confirmedAt: 'desc' }, { updatedAt: 'desc' }],
      });

      // Resolve accountant staff profiles for labeling
      const accountantUsers = await this.prisma.user.findMany({
        where: { role: UserRole.ACCOUNTANT },
        include: { staffProfile: true },
      });
      const defaultAcc = accountantUsers[0];
      const accMap = new Map(accountantUsers.map((u) => [u.id, u]));

      items = receipts
        .filter((r) => {
          if (!scopeUserId) return true;
          if (r.confirmedByUserId === scopeUserId) return true;
          return !r.confirmedByUserId || r.confirmedByRole === UserRole.ACCOUNTANT;
        })
        .map((r) => {
          const d = extractDebtorMeta(r.claim?.debtor);
          const empUser =
            (r.confirmedByUserId ? accMap.get(r.confirmedByUserId) : null) || defaultAcc;
          const empId = empUser?.id || r.confirmedByUserId || 'accountant-main';
          const empName =
            empUser?.staffProfile?.fullName ||
            r.confirmedByUserName ||
            empUser?.email ||
            'მთავარი ბუღალტერი';
          const baseAmount = roundMoney(Number(r.amount || 0));

          return {
            id: r.id,
            caseNumber: r.claim?.caseNumber || r.receiptNumber,
            reference: r.accountantOrderNumber || r.receiptNumber,
            debtorName: r.debtorName || d.name,
            identification: d.identification,
            creditorName: r.creditorName || extractCreditorName(r.claim?.creditor),
            claimAmount: roundMoney(Number(r.claim?.remainingAmount || 0)),
            baseAmount,
            bonusPercent: rate,
            earnedBonus: roundMoney(baseAmount * (rate / 100)),
            resolvedAt: r.confirmedAt || r.paymentDate || r.updatedAt,
            employeeId: empId,
            employeeName: empName,
            employeeEmail: empUser?.email || null,
            categoryLabel:
              r.status === PaymentReceiptStatus.CONFIRMED_BY_ACCOUNTANT
                ? 'ბუღალტრული ორდერი'
                : 'დადასტურებული ქვითარი',
          };
        });
    }

    const empMap = new Map<string, BonusEmployeeAggregate>();
    for (const item of items) {
      const existing = empMap.get(item.employeeId) || {
        employeeId: item.employeeId,
        employeeName: item.employeeName,
        employeeEmail: item.employeeEmail,
        recordsCount: 0,
        totalBaseAmount: 0,
        totalEarnedBonus: 0,
      };
      existing.recordsCount += 1;
      existing.totalBaseAmount = roundMoney(existing.totalBaseAmount + item.baseAmount);
      existing.totalEarnedBonus = roundMoney(existing.totalEarnedBonus + item.earnedBonus);
      empMap.set(item.employeeId, existing);
    }

    const totalBaseAmount = roundMoney(items.reduce((s, i) => s + i.baseAmount, 0));
    const totalEarnedBonus = roundMoney(items.reduce((s, i) => s + i.earnedBonus, 0));

    return {
      role,
      roleTitle: meta.titleKa,
      subtitle: meta.subtitleKa,
      baseAmountLabel: meta.baseAmountLabelKa,
      bonusPercent: rate,
      updatedBy: cfg.updatedBy,
      updatedAt: cfg.updatedAt,
      totalRecords: items.length,
      totalBaseAmount,
      totalEarnedBonus,
      byEmployee: Array.from(empMap.values()),
      items,
    };
  }

  async getMySummary(user: any, requestedRole?: string): Promise<RoleBonusSummary> {
    const validRoles: BonusStaffRole[] = ['LEGAL', 'FIELD_OFFICER', 'OPERATOR', 'ACCOUNTANT'];
    if (
      requestedRole &&
      validRoles.includes(requestedRole as BonusStaffRole) &&
      (user?.role === UserRole.ADMIN || user?.role === UserRole.ANALYST)
    ) {
      return this.getRoleSummary(requestedRole as BonusStaffRole);
    }

    const role = (validRoles.includes(user?.role) ? user.role : 'LEGAL') as BonusStaffRole;
    const scopeUserId =
      user?.role === UserRole.ADMIN || user?.role === UserRole.ANALYST
        ? undefined
        : user?.id;
    return this.getRoleSummary(role, scopeUserId);
  }

  async getAnalystOverview() {
    const roles: BonusStaffRole[] = ['LEGAL', 'FIELD_OFFICER', 'OPERATOR', 'ACCOUNTANT'];
    const summaries = await Promise.all(roles.map((r) => this.getRoleSummary(r)));
    const byRole = Object.fromEntries(summaries.map((s) => [s.role, s])) as Record<
      BonusStaffRole,
      RoleBonusSummary
    >;

    return {
      overall: {
        totalEarnedBonus: roundMoney(
          summaries.reduce((acc, s) => acc + s.totalEarnedBonus, 0),
        ),
        totalBaseAmount: roundMoney(
          summaries.reduce((acc, s) => acc + s.totalBaseAmount, 0),
        ),
        totalRecords: summaries.reduce((acc, s) => acc + s.totalRecords, 0),
      },
      configs: summaries.map((s) => ({
        role: s.role,
        roleTitle: s.roleTitle,
        bonusPercent: s.bonusPercent,
        updatedBy: s.updatedBy,
        updatedAt: s.updatedAt,
      })),
      byRole,
    };
  }
}
