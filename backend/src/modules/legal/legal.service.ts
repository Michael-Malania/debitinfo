import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { R2StorageService } from '../storage/r2-storage.service';

export interface UpdateLegalCaseDto {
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

export interface CreateTimelineEventDto {
  actionType: string;
  description: string;
  department?: string;
  authorRoleTitle?: string;
}

export interface AddDocumentDto {
  title: string;
  documentType: string;
  fileUrl: string;
  fileSize?: string;
  isVerified?: boolean;
}

@Injectable()
export class LegalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly r2Storage: R2StorageService,
  ) {}

  async getLegalCases(filters?: {
    stage?: string;
    tab?: string;
    search?: string;
    priority?: string;
  }) {
    const where: any = {};

    if (filters?.tab) {
      if (filters.tab === 'court') {
        where.stage = 'COURT_PROCEEDINGS';
      } else if (filters.tab === 'lawsuit') {
        where.stage = 'LAWSUIT_PREPARATION';
      } else if (filters.tab === 'completed') {
        where.stage = 'CLOSED';
      } else if (filters.tab === 'active') {
        where.stage = { in: ['OFFICIAL_WARNING', 'LAWSUIT_PREPARATION', 'COURT_PROCEEDINGS', 'SETTLEMENT', 'ENFORCEMENT'] };
      }
    } else if (filters?.stage && filters.stage !== 'ALL' && filters.stage !== 'ყველა სტატუსი') {
      const stageMap: Record<string, string> = {
        'ოფიციალური გაფრთხილება': 'OFFICIAL_WARNING',
        'სარჩელის მომზადება': 'LAWSUIT_PREPARATION',
        'სასამართლო განხილვა': 'COURT_PROCEEDINGS',
        'სასამართლო წარმოება': 'COURT_PROCEEDINGS',
        'მორიგების ეტაპი': 'SETTLEMENT',
        'სააღსრულებო': 'ENFORCEMENT',
        'სააღსრულებო ფურცელი': 'ENFORCEMENT',
      };
      where.stage = stageMap[filters.stage] || filters.stage;
    }

    if (filters?.priority && filters.priority !== 'ALL') {
      const prioMap: Record<string, string> = {
        'მაღალი': 'HIGH',
        'საშუალო': 'MEDIUM',
        'დაბალი': 'LOW',
      };
      where.priority = prioMap[filters.priority] || filters.priority;
    }

    if (filters?.search && filters.search.trim().length > 0) {
      const q = filters.search.trim();
      where.OR = [
        { caseNumber: { contains: q, mode: 'insensitive' } },
        { courtCaseNumber: { contains: q, mode: 'insensitive' } },
        { claim: { caseNumber: { contains: q, mode: 'insensitive' } } },
        {
          claim: {
            debtor: {
              OR: [
                { personalId: { contains: q, mode: 'insensitive' } },
                { companyProfile: { companyName: { contains: q, mode: 'insensitive' } } },
                { companyProfile: { directorName: { contains: q, mode: 'insensitive' } } },
                { companyProfile: { directorLastName: { contains: q, mode: 'insensitive' } } },
                { individualProfile: { firstName: { contains: q, mode: 'insensitive' } } },
                { individualProfile: { lastName: { contains: q, mode: 'insensitive' } } },
              ],
            },
          },
        },
      ];
    }

    const cases = await this.prisma.legalCase.findMany({
      where,
      include: {
        claim: {
          include: {
            debtor: {
              include: {
                companyProfile: true,
                individualProfile: true,
              },
            },
            creditor: {
              include: {
                companyProfile: true,
                individualProfile: true,
              },
            },
          },
        },
        assignedLawyer: {
          include: {
            staffProfile: true,
          },
        },
        documents: {
          orderBy: { createdAt: 'desc' },
        },
        timelineEvents: {
          orderBy: { createdAt: 'desc' },
          include: {
            author: {
              include: {
                staffProfile: true,
              },
            },
          },
        },
      },
      orderBy: [
        { priority: 'asc' }, // HIGH comes first alphabetically
        { createdAt: 'desc' },
      ],
    });

    const bonusCfg = await this.getBonusConfig();
    const supportingMap = await this.resolveSupportingDocsForCases(cases);
    return cases.map((c) =>
      this.formatCase(c, bonusCfg.bonusPercent, supportingMap.get(c.id)),
    );
  }

  async getCaseById(id: string) {
    const legalCase = await this.prisma.legalCase.findFirst({
      where: {
        OR: [{ id }, { caseNumber: id }],
      },
      include: {
        claim: {
          include: {
            debtor: {
              include: {
                companyProfile: true,
                individualProfile: true,
              },
            },
            creditor: {
              include: {
                companyProfile: true,
                individualProfile: true,
              },
            },
          },
        },
        assignedLawyer: {
          include: {
            staffProfile: true,
          },
        },
        documents: {
          orderBy: { createdAt: 'desc' },
        },
        timelineEvents: {
          orderBy: { createdAt: 'desc' },
          include: {
            author: {
              include: {
                staffProfile: true,
              },
            },
          },
        },
      },
    });

    if (!legalCase) {
      throw new NotFoundException(`Legal case ${id} not found`);
    }

    const bonusCfg = await this.getBonusConfig();
    const supportingMap = await this.resolveSupportingDocsForCases([legalCase]);
    return this.formatCase(legalCase, bonusCfg.bonusPercent, supportingMap.get(legalCase.id));
  }

  async updateCase(id: string, dto: UpdateLegalCaseDto, user?: any) {
    const legalCase = await this.prisma.legalCase.findFirst({
      where: { OR: [{ id }, { caseNumber: id }] },
      include: { claim: true },
    });

    if (!legalCase) {
      throw new NotFoundException(`Legal case ${id} not found`);
    }

    const updated = await this.prisma.legalCase.update({
      where: { id: legalCase.id },
      data: {
        stage: dto.stage !== undefined ? dto.stage : undefined,
        legalOpinion: dto.legalOpinion !== undefined ? dto.legalOpinion : undefined,
        checklistWarningSent: dto.checklistWarningSent !== undefined ? dto.checklistWarningSent : undefined,
        checklistLawsuitDrafted: dto.checklistLawsuitDrafted !== undefined ? dto.checklistLawsuitDrafted : undefined,
        checklistDutyPaid: dto.checklistDutyPaid !== undefined ? dto.checklistDutyPaid : undefined,
        courtDutyFee: dto.courtDutyFee !== undefined ? dto.courtDutyFee : undefined,
        courtInstance: dto.courtInstance !== undefined ? dto.courtInstance : undefined,
        courtCaseNumber: dto.courtCaseNumber !== undefined ? dto.courtCaseNumber : undefined,
        judgeName: dto.judgeName !== undefined ? dto.judgeName : undefined,
        enforcementOfficer: dto.enforcementOfficer !== undefined ? dto.enforcementOfficer : undefined,
        executionSheetNumber: dto.executionSheetNumber !== undefined ? dto.executionSheetNumber : undefined,
        hasSequestration: dto.hasSequestration !== undefined ? dto.hasSequestration : undefined,
        settlementTerms: dto.settlementTerms !== undefined ? dto.settlementTerms : undefined,
        nextHearingDate:
          dto.nextHearingDate === null || dto.nextHearingDate === ''
            ? null
            : dto.nextHearingDate
              ? new Date(dto.nextHearingDate)
              : undefined,
        deadlineDate:
          dto.deadlineDate === null || dto.deadlineDate === ''
            ? null
            : dto.deadlineDate
              ? new Date(dto.deadlineDate)
              : undefined,
        priority: dto.priority !== undefined ? dto.priority : undefined,
        recoveredAmount:
          dto.recoveredAmount === null
            ? null
            : dto.recoveredAmount !== undefined && !Number.isNaN(Number(dto.recoveredAmount))
              ? Math.max(0, Math.round(Number(dto.recoveredAmount) * 100) / 100)
              : undefined,
        outcome:
          dto.outcome !== undefined
            ? dto.outcome
            : dto.stage === 'CLOSED' && !legalCase.outcome
              ? 'WON'
              : undefined,
        resolvedAt:
          dto.stage === 'CLOSED' && !legalCase.resolvedAt ? new Date() : undefined,
        assignedLawyerId:
          !legalCase.assignedLawyerId && user?.id ? user.id : undefined,
      },
    });

    const changeNotes: string[] = [];

    if (dto.recoveredAmount !== undefined) {
      const oldRec =
        legalCase.recoveredAmount !== null && legalCase.recoveredAmount !== undefined
          ? Number(legalCase.recoveredAmount)
          : null;
      const newRec =
        dto.recoveredAmount !== null && !Number.isNaN(Number(dto.recoveredAmount))
          ? Math.max(0, Math.round(Number(dto.recoveredAmount) * 100) / 100)
          : null;
      if (newRec !== oldRec) {
        changeNotes.push(
          newRec !== null
            ? `დასრულებულ საქმეზე ამოღებული თანხა დაფიქსირდა: ${newRec.toLocaleString('ka-GE')} ₾`
            : 'ამოღებული თანხის ველი გაიწმინდა',
        );
      }
    }

    if (
      dto.penaltyAmount !== undefined &&
      !Number.isNaN(Number(dto.penaltyAmount)) &&
      Number(dto.penaltyAmount) >= 0 &&
      legalCase.claim
    ) {
      const oldPenalty = Number(legalCase.claim.penaltyAmount || 0);
      const newPenalty = Math.round(Number(dto.penaltyAmount) * 100) / 100;
      if (newPenalty !== oldPenalty) {
        const delta = newPenalty - oldPenalty;
        const nextRemaining = Math.max(0, Number(legalCase.claim.remainingAmount || 0) + delta);
        await this.prisma.debtClaim.update({
          where: { id: legalCase.claimId },
          data: {
            penaltyAmount: newPenalty,
            remainingAmount: nextRemaining,
            lastActivityAt: new Date(),
          },
        });
        changeNotes.push(
          `პირგასამტეხლო / ჯარიმა განახლდა: ${oldPenalty.toLocaleString('ka-GE')} ₾ → ${newPenalty.toLocaleString('ka-GE')} ₾`,
        );
      }
    }

    if (dto.courtDutyFee !== undefined) {
      const oldDuty = legalCase.courtDutyFee !== null ? Number(legalCase.courtDutyFee) : null;
      const newDuty = dto.courtDutyFee !== null ? Number(dto.courtDutyFee) : null;
      if (newDuty !== oldDuty) {
        changeNotes.push(
          newDuty !== null
            ? `სახელმწიფო ბაჟი განისაზღვრა: ${newDuty.toLocaleString('ka-GE')} ₾`
            : 'სახელმწიფო ბაჟის ველი გაიწმინდა',
        );
      }
    }

    if (dto.stage && dto.stage !== legalCase.stage && user?.id) {
      const stageKa: Record<string, string> = {
        OFFICIAL_WARNING: 'ოფიციალური გაფრთხილება',
        LAWSUIT_PREPARATION: 'სარჩელის მომზადება',
        COURT_PROCEEDINGS: 'სასამართლო წარმოება',
        SETTLEMENT: 'მორიგების ეტაპი',
        ENFORCEMENT: 'სააღსრულებო წარმოება',
        CLOSED: 'დასრულებული',
      };
      changeNotes.unshift(`სამართლებრივი ეტაპი შეიცვალა: ${stageKa[dto.stage] || dto.stage}`);
    }

    if (changeNotes.length > 0 && user?.id) {
      await this.prisma.caseTimelineEvent.create({
        data: {
          legalCaseId: legalCase.id,
          claimId: legalCase.claimId,
          authorId: user.id,
          department: 'LEGAL',
          authorRoleTitle: `[იურისტი - ${user.name || user.email}]`,
          actionType: dto.stage && dto.stage !== legalCase.stage ? 'STATUS_CHANGED' : 'AMOUNTS_UPDATED',
          description: changeNotes.join(' • '),
        },
      });
    }

    return await this.getCaseById(updated.id);
  }

  async addTimelineEvent(id: string, dto: CreateTimelineEventDto, user: any) {
    const legalCase = await this.prisma.legalCase.findFirst({
      where: { OR: [{ id }, { caseNumber: id }] },
    });

    if (!legalCase) {
      throw new NotFoundException(`Legal case ${id} not found`);
    }

    const event = await this.prisma.caseTimelineEvent.create({
      data: {
        legalCaseId: legalCase.id,
        claimId: legalCase.claimId,
        authorId: user.id,
        department: dto.department || 'LEGAL',
        authorRoleTitle: dto.authorRoleTitle || `[იურისტი - ${user.name || user.email}]`,
        actionType: dto.actionType || 'NOTE_ADDED',
        description: dto.description,
      },
      include: {
        author: {
          include: { staffProfile: true },
        },
      },
    });

    return event;
  }

  async addDocument(id: string, dto: AddDocumentDto) {
    const legalCase = await this.prisma.legalCase.findFirst({
      where: { OR: [{ id }, { caseNumber: id }] },
    });

    if (!legalCase) {
      throw new NotFoundException(`Legal case ${id} not found`);
    }

    const doc = await this.prisma.legalDocument.create({
      data: {
        legalCaseId: legalCase.id,
        title: dto.title,
        documentType: dto.documentType,
        fileUrl: dto.fileUrl,
        fileSize: dto.fileSize || '1.0 MB',
        isVerified: dto.isVerified ?? false,
      },
    });

    await this.prisma.legalCase.update({
      where: { id: legalCase.id },
      data: { documentsCount: { increment: 1 } },
    });

    return doc;
  }

  async uploadDocument(id: string, req: any) {
    const legalCase = await this.prisma.legalCase.findFirst({
      where: { OR: [{ id }, { caseNumber: id }] },
    });

    if (!legalCase) {
      throw new NotFoundException(`Legal case ${id} not found`);
    }

    const uploaded = await this.r2Storage.uploadSingleFileFromRequest(req, {
      folder: 'documents',
      prefix: 'legal',
      defaultName: 'document.pdf',
      missingFileMessage: 'ფაილი არ არის არჩეული',
    });

    const doc = await this.prisma.legalDocument.create({
      data: {
        legalCaseId: legalCase.id,
        title: uploaded.fields.title || uploaded.fileName,
        documentType: uploaded.fields.documentType || 'OTHER',
        fileUrl: uploaded.fileUrl,
        fileSize: uploaded.sizeFormatted,
        isVerified: true,
      },
    });

    await this.prisma.legalCase.update({
      where: { id: legalCase.id },
      data: { documentsCount: { increment: 1 } },
    });

    return doc;
  }

  private async appendSupportingDocToClaimAndStaged(
    legalCase: { id: string; claimId: string; claim?: any },
    newDoc: Record<string, any>,
  ) {
    const claim = legalCase.claim;
    const existingClaimDocs = Array.isArray(claim?.supportingDocuments)
      ? (claim.supportingDocuments as any[])
      : [];

    await this.prisma.debtClaim.update({
      where: { id: legalCase.claimId },
      data: {
        supportingDocuments: [...existingClaimDocs, newDoc],
      },
    });

    // Keep matching staged debtor registry item synced if one exists
    const debtorIdCode =
      claim?.debtor?.companyProfile?.taxId ||
      claim?.debtor?.individualProfile?.personalId ||
      claim?.debtor?.personalId;

    if (debtorIdCode) {
      const stagedItems = await this.prisma.stagedRegistryItem.findMany({
        where: {
          type: 'DEBTOR',
          OR: [{ personalId: debtorIdCode }, { taxId: debtorIdCode }],
        },
      });
      for (const item of stagedItems) {
        const existingStagedDocs = Array.isArray(item.supportingDocuments)
          ? (item.supportingDocuments as any[])
          : [];
        await this.prisma.stagedRegistryItem.update({
          where: { id: item.id },
          data: {
            supportingDocuments: [...existingStagedDocs, newDoc],
          },
        });
      }
    }

    return await this.getCaseById(legalCase.id);
  }

  async addSupportingDocument(
    id: string,
    dto: { title: string; fileUrl: string },
    user?: any,
  ) {
    const legalCase = await this.prisma.legalCase.findFirst({
      where: { OR: [{ id }, { caseNumber: id }] },
      include: {
        claim: {
          include: {
            debtor: { include: { companyProfile: true, individualProfile: true } },
          },
        },
      },
    });

    if (!legalCase) {
      throw new NotFoundException(`Legal case ${id} not found`);
    }
    if (!dto?.title?.trim() || !dto?.fileUrl?.trim()) {
      throw new BadRequestException('მიუთითეთ დოკუმენტის დასახელება და ბმული');
    }

    const cleanTitle = dto.title.trim();
    const newDoc = {
      id: `sup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanTitle,
      title: cleanTitle,
      fileName: cleanTitle,
      fileUrl: dto.fileUrl.trim(),
      sizeFormatted: 'URL',
      fileSize: 'URL',
      uploadedAt: new Date().toISOString().split('T')[0],
      uploadedBy: user?.staffProfile?.fullName || user?.email || 'იურისტი',
    };

    return await this.appendSupportingDocToClaimAndStaged(legalCase, newDoc);
  }

  async uploadSupportingDocument(id: string, req: any, user?: any) {
    const legalCase = await this.prisma.legalCase.findFirst({
      where: { OR: [{ id }, { caseNumber: id }] },
      include: {
        claim: {
          include: {
            debtor: { include: { companyProfile: true, individualProfile: true } },
          },
        },
      },
    });

    if (!legalCase) {
      throw new NotFoundException(`Legal case ${id} not found`);
    }

    const uploaded = await this.r2Storage.uploadSingleFileFromRequest(req, {
      folder: 'documents',
      prefix: 'claim-proof',
      defaultName: 'document.pdf',
      missingFileMessage: 'ფაილი არ არის არჩეული',
    });

    const displayTitle = uploaded.fields.title?.trim() || uploaded.fileName;
    const newDoc = {
      id: `sup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: displayTitle,
      title: displayTitle,
      fileName: uploaded.fileName,
      fileUrl: uploaded.fileUrl,
      fileType: uploaded.mimeType,
      sizeBytes: uploaded.sizeBytes,
      sizeFormatted: uploaded.sizeFormatted,
      fileSize: uploaded.sizeFormatted,
      uploadedAt: new Date().toISOString().split('T')[0],
      uploadedBy: user?.staffProfile?.fullName || user?.email || 'იურისტი',
    };

    return await this.appendSupportingDocToClaimAndStaged(legalCase, newDoc);
  }

  async getLegalStats() {
    const cases = await this.prisma.legalCase.findMany({
      include: {
        claim: true,
      },
    });

    const activeCasesCount = cases.length;
    const totalAmount = cases.reduce((acc, c) => acc + Number(c.claim?.remainingAmount || 0), 0);
    const settledCount = cases.filter((c) => c.stage === 'SETTLEMENT' || c.stage === 'CLOSED').length;
    const settlementRate = cases.length > 0 ? Math.round((settledCount / cases.length) * 100) : 75;

    const urgentDeadlines = cases.filter((c) => {
      if (c.deadlineDate) {
        const diffMs = new Date(c.deadlineDate).getTime() - Date.now();
        const diffDays = diffMs / (1000 * 60 * 60 * 24);
        return diffDays > 0 && diffDays <= 2;
      }
      return c.priority === 'HIGH' && c.stage === 'LAWSUIT_PREPARATION';
    }).length;

    return {
      activeCases: activeCasesCount,
      totalDisputedAmount: totalAmount,
      successfulSettlementRate: settlementRate,
      urgentDeadlinesCount: urgentDeadlines,
      countsByStage: {
        all: cases.length,
        court: cases.filter((c) => c.stage === 'COURT_PROCEEDINGS').length,
        lawsuit: cases.filter((c) => c.stage === 'LAWSUIT_PREPARATION').length,
        settlement: cases.filter((c) => c.stage === 'SETTLEMENT').length,
        enforcement: cases.filter((c) => c.stage === 'ENFORCEMENT').length,
        warning: cases.filter((c) => c.stage === 'OFFICIAL_WARNING').length,
        closed: cases.filter((c) => c.stage === 'CLOSED').length,
      },
    };
  }

  private static readonly BONUS_KEY = 'LEGAL_BONUS_PERCENT';
  private static readonly DEFAULT_BONUS_PERCENT = 5;

  async getBonusConfig() {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: LegalService.BONUS_KEY },
    });
    const parsed = setting ? Number(setting.value) : LegalService.DEFAULT_BONUS_PERCENT;
    return {
      bonusPercent: Number.isFinite(parsed) && parsed >= 0 ? parsed : LegalService.DEFAULT_BONUS_PERCENT,
      updatedBy: setting?.updatedBy || 'სისტემური ნაგულისხმევი',
      updatedAt: setting?.updatedAt || null,
    };
  }

  async updateBonusConfig(bonusPercent: number, user?: any) {
    if (!Number.isFinite(bonusPercent) || bonusPercent < 0 || bonusPercent > 100) {
      throw new BadRequestException('ბონუსის პროცენტი უნდა იყოს 0-დან 100-მდე');
    }
    const cleanPercent = Math.round(bonusPercent * 100) / 100;
    const actor = user?.name || user?.email || 'ბუღალტერი';

    const saved = await this.prisma.systemSetting.upsert({
      where: { key: LegalService.BONUS_KEY },
      update: {
        value: String(cleanPercent),
        updatedBy: actor,
      },
      create: {
        key: LegalService.BONUS_KEY,
        value: String(cleanPercent),
        updatedBy: actor,
      },
    });

    if (user?.id) {
      await this.prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'UPDATE_LEGAL_BONUS_RATE',
          entity: 'SYSTEM_SETTING',
          entityId: LegalService.BONUS_KEY,
          metadata: { bonusPercent: cleanPercent, updatedBy: actor },
        },
      });
    }

    return {
      bonusPercent: cleanPercent,
      updatedBy: saved.updatedBy,
      updatedAt: saved.updatedAt,
    };
  }

  async getBonusesSummary(user?: any) {
    const cfg = await this.getBonusConfig();
    const rate = cfg.bonusPercent;

    const recoveryFilter = {
      OR: [{ stage: 'CLOSED' }, { recoveredAmount: { gt: 0 } }],
    };
    const where: any =
      user?.role === 'LEGAL' && user?.id
        ? {
            AND: [
              recoveryFilter,
              { OR: [{ assignedLawyerId: user.id }, { assignedLawyerId: null }] },
            ],
          }
        : recoveryFilter;

    const closedCases = await this.prisma.legalCase.findMany({
      where,
      include: {
        claim: {
          include: {
            debtor: {
              include: {
                companyProfile: true,
                individualProfile: true,
              },
            },
            creditor: {
              include: {
                companyProfile: true,
                individualProfile: true,
              },
            },
          },
        },
        assignedLawyer: {
          include: { staffProfile: true },
        },
      },
      orderBy: [{ resolvedAt: 'desc' }, { updatedAt: 'desc' }],
    });

    const items = closedCases.map((c) => {
      const formatted = this.formatCase(c, rate);
      return {
        id: formatted.id,
        caseNumber: formatted.caseNumber,
        courtCaseNumber: formatted.courtCaseNumber,
        debtorName: formatted.debtor.name,
        identification: formatted.debtor.identification,
        isCompany: formatted.debtor.isCompany,
        creditorName: formatted.creditorName,
        totalClaim: formatted.amounts.totalClaim,
        principalAmount: formatted.amounts.principalAmount,
        recoveredAmount: formatted.recoveredAmount ?? 0,
        bonusPercent: rate,
        earnedBonus: formatted.earnedBonus,
        resolvedAt: formatted.resolvedAt || formatted.updatedAt,
        assignedLawyerId: formatted.assignedLawyer?.id || null,
        lawyerName: formatted.assignedLawyer?.name || 'იურისტი',
        lawyerEmail: formatted.assignedLawyer?.email || null,
      };
    });

    const lawyerMap = new Map<
      string,
      {
        lawyerId: string;
        lawyerName: string;
        lawyerEmail: string | null;
        casesCount: number;
        totalRecoveredAmount: number;
        totalEarnedBonus: number;
      }
    >();

    for (const item of items) {
      const key = item.assignedLawyerId || 'unassigned';
      const existing = lawyerMap.get(key) || {
        lawyerId: key,
        lawyerName: item.lawyerName,
        lawyerEmail: item.lawyerEmail,
        casesCount: 0,
        totalRecoveredAmount: 0,
        totalEarnedBonus: 0,
      };
      existing.casesCount += 1;
      existing.totalRecoveredAmount =
        Math.round((existing.totalRecoveredAmount + item.recoveredAmount) * 100) / 100;
      existing.totalEarnedBonus =
        Math.round((existing.totalEarnedBonus + item.earnedBonus) * 100) / 100;
      lawyerMap.set(key, existing);
    }

    const totalRecoveredAmount =
      Math.round(items.reduce((s, i) => s + i.recoveredAmount, 0) * 100) / 100;
    const totalEarnedBonus =
      Math.round(items.reduce((s, i) => s + i.earnedBonus, 0) * 100) / 100;

    return {
      bonusPercent: rate,
      updatedBy: cfg.updatedBy,
      updatedAt: cfg.updatedAt,
      totalCases: items.length,
      totalRecoveredAmount,
      totalEarnedBonus,
      byLawyer: Array.from(lawyerMap.values()),
      cases: items,
    };
  }

  private async resolveSupportingDocsForCases(cases: any[]): Promise<Map<string, any[]>> {
    const result = new Map<string, any[]>();
    if (!cases || cases.length === 0) return result;

    const debtorIdCodes = new Set<string>();
    const creditorIdCodes = new Set<string>();
    const creditorNames = new Set<string>();

    for (const c of cases) {
      const claim = c.claim;
      const dCode =
        claim?.debtor?.companyProfile?.taxId ||
        claim?.debtor?.individualProfile?.personalId ||
        claim?.debtor?.personalId;
      if (dCode) debtorIdCodes.add(dCode);

      const cr = claim?.creditor;
      const crCode =
        cr?.companyProfile?.taxId ||
        cr?.individualProfile?.personalId ||
        cr?.personalId;
      if (crCode) creditorIdCodes.add(crCode);

      const crName =
        cr?.companyProfile?.companyName ||
        (cr?.individualProfile
          ? `${cr.individualProfile.firstName} ${cr.individualProfile.lastName}`.trim()
          : '');
      if (crName) creditorNames.add(crName);
    }

    const orClauses: any[] = [];
    if (debtorIdCodes.size > 0) {
      const arr = Array.from(debtorIdCodes);
      orClauses.push({ type: 'DEBTOR', personalId: { in: arr } });
      orClauses.push({ type: 'DEBTOR', taxId: { in: arr } });
    }
    if (creditorIdCodes.size > 0) {
      const arr = Array.from(creditorIdCodes);
      orClauses.push({ type: 'CREDITOR', personalId: { in: arr } });
      orClauses.push({ type: 'CREDITOR', taxId: { in: arr } });
    }
    if (creditorNames.size > 0) {
      orClauses.push({ type: 'CREDITOR', name: { in: Array.from(creditorNames) } });
    }

    const stagedRows =
      orClauses.length > 0
        ? await this.prisma.stagedRegistryItem.findMany({
            where: { OR: orClauses },
            select: {
              type: true,
              name: true,
              personalId: true,
              taxId: true,
              creditorName: true,
              supportingDocuments: true,
            },
          })
        : [];

    for (const c of cases) {
      const claim = c.claim;
      const dCode =
        claim?.debtor?.companyProfile?.taxId ||
        claim?.debtor?.individualProfile?.personalId ||
        claim?.debtor?.personalId ||
        '';
      const cr = claim?.creditor;
      const crCode =
        cr?.companyProfile?.taxId ||
        cr?.individualProfile?.personalId ||
        cr?.personalId ||
        '';
      const crName =
        cr?.companyProfile?.companyName ||
        (cr?.individualProfile
          ? `${cr.individualProfile.firstName} ${cr.individualProfile.lastName}`.trim()
          : '');

      const rawSources: any[] = [
        ...(Array.isArray(claim?.supportingDocuments)
          ? (claim.supportingDocuments as any[])
          : []),
      ];

      for (const row of stagedRows) {
        if (!Array.isArray(row.supportingDocuments) || row.supportingDocuments.length === 0) {
          continue;
        }
        if (
          row.type === 'DEBTOR' &&
          dCode &&
          (row.personalId === dCode || row.taxId === dCode) &&
          (!row.creditorName || !crName || row.creditorName.trim() === crName.trim())
        ) {
          rawSources.push(...(row.supportingDocuments as any[]));
        } else if (
          row.type === 'CREDITOR' &&
          ((crCode && (row.personalId === crCode || row.taxId === crCode)) ||
            (crName && row.name?.trim() === crName.trim()))
        ) {
          rawSources.push(...(row.supportingDocuments as any[]));
        }
      }

      const seen = new Set<string>();
      const merged = rawSources.filter((doc) => {
        if (!doc) return false;
        const key = String(doc.fileUrl || doc.id || doc.fileName || doc.name || doc.title || '');
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      result.set(c.id, merged);
    }

    return result;
  }

  private formatCase(
    c: any,
    bonusPercent = LegalService.DEFAULT_BONUS_PERCENT,
    supportingDocuments?: any[],
  ) {
    const claim = c.claim;
    const debtor = claim?.debtor;
    const company = debtor?.companyProfile;
    const ind = debtor?.individualProfile;

    const debtorName = company?.companyName || (ind ? `${ind.firstName} ${ind.lastName}` : debtor?.email || 'უცნობი');
    const identification = company?.taxId || ind?.personalId || debtor?.personalId || '';
    const isCompany = !!company;
    const legalAddress = company?.legalAddress || ind?.legalAddress || '';
    const actualAddress = company?.actualAddress || ind?.actualAddress || '';
    const directorName = company ? `${company.directorName} ${company.directorLastName}` : '';
    const creditor = claim?.creditor;
    const creditorCompany = creditor?.companyProfile;
    const creditorInd = creditor?.individualProfile;
    const creditorName =
      creditorCompany?.companyName ||
      (creditorInd
        ? `${creditorInd.firstName} ${creditorInd.lastName}`.trim()
        : creditor?.email || 'სს ლიდერ კრედიტი');
    const creditorIdentification =
      creditorCompany?.taxId || creditorInd?.personalId || creditor?.personalId || '';
    const creditorIsCompany = !!creditorCompany;
    const creditorDirectorName = creditorCompany
      ? `${creditorCompany.directorName || ''} ${creditorCompany.directorLastName || ''}`.trim()
      : '';

    return {
      id: c.id,
      caseNumber: c.caseNumber,
      claimId: c.claimId,
      claimCaseNumber: claim?.caseNumber,
      agreementNumber: claim?.agreementNumber,
      creditorName,
      creditor: {
        id: creditor?.id,
        name: creditorName,
        identification: creditorIdentification,
        isCompany: creditorIsCompany,
        legalForm: creditorCompany?.legalForm || '',
        legalAddress: creditorCompany?.legalAddress || creditorInd?.legalAddress || '',
        actualAddress: creditorCompany?.actualAddress || creditorInd?.actualAddress || '',
        phone: creditor?.phone || creditorCompany?.directorPhone || '',
        email: creditor?.email || creditorCompany?.directorEmail || '',
        directorName: creditorDirectorName,
        directorPin: creditorCompany?.directorPin || '',
        directorPhone: creditorCompany?.directorPhone || '',
        directorEmail: creditorCompany?.directorEmail || '',
        isVatPayer: Boolean(creditorCompany?.isVatPayer),
      },
      debtOriginationDate: claim?.debtOriginationDate || null,
      claimStatus: claim?.status || 'ACTIVE',
      stage: c.stage,
      priority: c.priority,
      status: c.status,
      courtInstance: c.courtInstance,
      courtCaseNumber: c.courtCaseNumber,
      judgeName: c.judgeName,
      enforcementOfficer: c.enforcementOfficer,
      courtDutyFee: c.courtDutyFee ? Number(c.courtDutyFee) : null,
      hasSequestration: c.hasSequestration,
      settlementTerms: c.settlementTerms,
      nextHearingDate: c.nextHearingDate,
      deadlineDate: c.deadlineDate,
      executionSheetNumber: c.executionSheetNumber,
      legalOpinion: c.legalOpinion,
      checklistWarningSent: c.checklistWarningSent,
      checklistLawsuitDrafted: c.checklistLawsuitDrafted,
      checklistDutyPaid: c.checklistDutyPaid,
      recoveredAmount:
        c.recoveredAmount !== null && c.recoveredAmount !== undefined
          ? Number(c.recoveredAmount)
          : null,
      resolvedAt: c.resolvedAt || null,
      outcome: c.outcome || 'IN_PROGRESS',
      legalBonusPercent: bonusPercent,
      earnedBonus:
        c.recoveredAmount !== null &&
        c.recoveredAmount !== undefined &&
        (c.stage === 'CLOSED' || Number(c.recoveredAmount) > 0)
          ? Math.round(Number(c.recoveredAmount) * (bonusPercent / 100) * 100) / 100
          : 0,
      documentsCount: c.documentsCount,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      // Debtor details
      debtor: {
        id: debtor?.id,
        name: debtorName,
        firstName: ind?.firstName || (debtorName.trim().split(/\s+/)[0] || ''),
        lastName: ind?.lastName || (debtorName.trim().split(/\s+/).slice(1).join(' ') || ''),
        identification,
        isCompany,
        legalAddress,
        actualAddress,
        directorName,
        directorPin: company?.directorPin || '',
        directorPhone: company?.directorPhone || '',
        directorEmail: company?.directorEmail || '',
        phone: debtor?.phone,
        email: debtor?.email,
        hasMortgage: company?.hasMortgage || false,
        hasSequestration: company?.hasSequestration || c.hasSequestration || false,
      },
      // Financial amounts
      amounts: {
        totalClaim: Number(claim?.remainingAmount || 0),
        principalAmount: Number(claim?.initialAmount || 0),
        penaltyAmount: Number(claim?.penaltyAmount || 0),
        daysOverdue: claim?.daysOverdue || 0,
        riskRating: claim?.rating || 'B',
        riskScore: claim?.riskScore || 50,
        currency: claim?.currency || 'GEL',
      },
      documents: c.documents || [],
      supportingDocuments:
        supportingDocuments !== undefined
          ? supportingDocuments
          : Array.isArray(claim?.supportingDocuments)
            ? claim.supportingDocuments
            : [],
      timelineEvents: (c.timelineEvents || []).map((t: any) => ({
        id: t.id,
        department: t.department,
        authorRoleTitle: t.authorRoleTitle,
        actionType: t.actionType,
        description: t.description,
        createdAt: t.createdAt,
        author: {
          id: t.author?.id,
          name: t.author?.staffProfile?.fullName || t.author?.email,
          role: t.author?.role,
        },
      })),
      assignedLawyer: c.assignedLawyer
        ? {
            id: c.assignedLawyer.id,
            name: c.assignedLawyer.staffProfile?.fullName || c.assignedLawyer.email,
            email: c.assignedLawyer.email,
          }
        : null,
    };
  }
}
