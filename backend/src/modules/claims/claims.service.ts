import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { R2StorageService } from '../storage/r2-storage.service';

@Injectable()
export class ClaimsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly r2Storage: R2StorageService,
  ) {}

  /**
   * Get all liabilities for the currently authenticated debtor
   */
  async getDebtorLiabilities(debtorUserId: string) {
    const claims = await this.prisma.debtClaim.findMany({
      where: { debtorId: debtorUserId },
      include: {
        creditor: {
          select: {
            id: true,
            email: true,
            personalId: true,
            companyProfile: true,
          },
        },
        schedules: {
          include: {
            installments: {
              orderBy: { installmentNo: 'asc' },
            },
          },
        },
        disputes: {
          orderBy: { createdAt: 'desc' },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Compute aggregated KPI summary
    let totalInitial = 0;
    let totalRemaining = 0;
    let totalPaid = 0;
    let activeDisputesCount = 0;

    claims.forEach((c) => {
      const init = Number(c.initialAmount) || 0;
      const rem = Number(c.remainingAmount) || 0;
      totalInitial += init;
      totalRemaining += rem;
      totalPaid += Math.max(0, init - rem);
      activeDisputesCount += c.disputes.filter((d) => d.status === 'OPEN').length;
    });

    return {
      summary: {
        totalInitial,
        totalRemaining,
        totalPaid,
        activeClaimsCount: claims.length,
        activeDisputesCount,
        rating: claims[0]?.rating || 'B',
        riskScore: claims[0]?.riskScore || 68,
      },
      claims,
    };
  }

  /**
   * Get all claims portfolio for the currently authenticated creditor
   */
  async getCreditorClaims(creditorUserId: string) {
    const claims = await this.prisma.debtClaim.findMany({
      where: { creditorId: creditorUserId },
      include: {
        debtor: {
          select: {
            id: true,
            email: true,
            phone: true,
            personalId: true,
            entityType: true,
            individualProfile: true,
            companyProfile: true,
          },
        },
        schedules: {
          include: {
            installments: {
              orderBy: { installmentNo: 'asc' },
            },
          },
        },
        payments: true,
        disputes: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalPrincipal = 0;
    let totalRecovered = 0;
    let activeDebtorsCount = new Set<string>();

    claims.forEach((c) => {
      const init = Number(c.initialAmount) || 0;
      const rem = Number(c.remainingAmount) || 0;
      totalPrincipal += init;
      totalRecovered += Math.max(0, init - rem);
      activeDebtorsCount.add(c.debtorId);
    });

    const recoveryRate = totalPrincipal > 0 ? (totalRecovered / totalPrincipal) * 100 : 0;

    const dbConfigs = await this.prisma.claimStatusConfig.findMany();
    const statusConfigsMap: Record<string, any> = {};
    dbConfigs.forEach((cfg) => {
      statusConfigsMap[cfg.code] = cfg;
    });

    const enrichedClaims = claims.map((c) => ({
      ...c,
      statusConfig: statusConfigsMap[c.status] || {
        code: c.status,
        label: c.status,
        bgClass: 'bg-emerald-100',
        textClass: 'text-emerald-800',
        borderClass: 'border-emerald-200',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        colorHex: '#059669',
      },
    }));

    return {
      kpis: {
        totalPrincipal,
        totalRecovered,
        recoveryRate: Math.round(recoveryRate * 10) / 10,
        activeClaimsCount: claims.length,
        activeDebtorsCount: activeDebtorsCount.size,
      },
      statusConfigs: statusConfigsMap,
      claims: enrichedClaims,
    };
  }

  /**
   * Get all database-driven claim status configurations
   */
  async getStatusConfigs() {
    return this.prisma.claimStatusConfig.findMany({
      orderBy: { code: 'asc' },
    });
  }

  /**
   * Upload a proof document for a dispute (Debtor / Admin only)
   */
  async uploadDebtorDisputeDocument(user: any, req: any) {
    const uploaded = await this.r2Storage.uploadSingleFileFromRequest(req, {
      folder: 'documents',
      prefix: 'debtor-dispute',
      defaultName: 'dispute-proof.pdf',
      missingFileMessage: 'ფაილი არ არის არჩეული',
    });

    const disputeId = uploaded.fields.disputeId?.trim();
    const claimId = uploaded.fields.claimId?.trim();
    const title = uploaded.fields.title?.trim() || uploaded.fileName;

    if (disputeId || claimId) {
      const targetDispute = disputeId
        ? await this.prisma.dispute.findUnique({
            where: { id: disputeId },
            include: { claim: true },
          })
        : await this.prisma.dispute.findFirst({
            where: { claimId },
            orderBy: { createdAt: 'desc' },
            include: { claim: true },
          });

      if (targetDispute) {
        if (user?.role !== 'ADMIN' && targetDispute.claim.debtorId !== user?.id) {
          throw new ForbiddenException('თქვენ არ გაქვთ უფლება ატვირთოთ ფაილი სხვა საქმის დავაზე');
        }
        const existingDocs = Array.isArray(targetDispute.claim.supportingDocuments)
          ? (targetDispute.claim.supportingDocuments as any[])
          : [];
        const newDoc = {
          id: `disp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: title,
          title,
          fileName: uploaded.fileName,
          fileUrl: uploaded.fileUrl,
          fileType: uploaded.mimeType,
          sizeFormatted: uploaded.sizeFormatted,
          docType: 'DISPUTE_DOCUMENT',
          category: 'DISPUTE',
          disputeId: targetDispute.id,
          description: `დავის საგანი: ${targetDispute.reason}`,
          uploadedAt: new Date().toISOString().split('T')[0],
          uploadedBy: 'დებიტორი',
        };

        await Promise.all([
          this.prisma.debtClaim.update({
            where: { id: targetDispute.claimId },
            data: { supportingDocuments: [...existingDocs, newDoc] },
          }),
          !targetDispute.attachmentUrl
            ? this.prisma.dispute.update({
                where: { id: targetDispute.id },
                data: { attachmentUrl: uploaded.fileUrl },
              })
            : Promise.resolve(null),
          this.prisma.caseTimelineEvent.create({
            data: {
              claimId: targetDispute.claimId,
              authorId: user?.id,
              department: 'CALL_CENTER',
              authorRoleTitle: 'დებიტორი',
              actionType: 'DOCUMENT_UPLOADED',
              description: `დებიტორმა დავაზე მიამაგრა დოკუმენტი: ${title} (${uploaded.fileName}).`,
            },
          }),
        ]);
      }
    }

    return {
      title,
      fileName: uploaded.fileName,
      fileUrl: uploaded.fileUrl,
      fileType: uploaded.mimeType,
      sizeFormatted: uploaded.sizeFormatted,
    };
  }

  /**
   * Open a dispute on a specific claim (with optional proof attachment)
   */
  async openDispute(
    debtorUserId: string,
    claimId: string,
    reason: string,
    attachmentUrl?: string,
    document?: {
      title?: string;
      fileName: string;
      fileUrl: string;
      fileType?: string;
      sizeFormatted?: string;
    },
  ) {
    const claim = await this.prisma.debtClaim.findUnique({
      where: { id: claimId },
    });

    if (!claim) {
      throw new NotFoundException('სასარჩელო მოთხოვნა ვერ მოიძებნა');
    }

    if (claim.debtorId !== debtorUserId) {
      throw new ForbiddenException('თქვენ არ გაქვთ უფლება გახსნათ დავა ამ საქმეზე');
    }

    const resolvedUrl = document?.fileUrl || attachmentUrl?.trim() || null;
    const dispute = await this.prisma.dispute.create({
      data: {
        claimId,
        reason: reason.trim(),
        attachmentUrl: resolvedUrl,
        status: 'OPEN',
      },
    });

    const existingDocs = Array.isArray(claim.supportingDocuments)
      ? (claim.supportingDocuments as any[])
      : [];
    const nextDocs = document?.fileUrl
      ? [
          ...existingDocs,
          {
            id: `disp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: document.title?.trim() || document.fileName,
            title: document.title?.trim() || document.fileName,
            fileName: document.fileName,
            fileUrl: document.fileUrl,
            fileType: document.fileType || 'application/octet-stream',
            sizeFormatted: document.sizeFormatted || '',
            docType: 'DISPUTE_DOCUMENT',
            category: 'DISPUTE',
            disputeId: dispute.id,
            description: `დავის საგანი: ${reason.trim()}`,
            uploadedAt: new Date().toISOString().split('T')[0],
            uploadedBy: 'დებიტორი',
          },
        ]
      : existingDocs;

    await Promise.all([
      this.prisma.debtClaim.update({
        where: { id: claimId },
        data: {
          status: 'DISPUTED',
          lastActivityAt: new Date(),
          ...(document?.fileUrl ? { supportingDocuments: nextDocs } : {}),
        },
      }),
      this.prisma.caseTimelineEvent.create({
        data: {
          claimId,
          authorId: debtorUserId,
          department: 'CALL_CENTER',
          authorRoleTitle: 'დებიტორი',
          actionType: 'DISPUTE_OPENED',
          description: `დებიტორმა გახსნა დავა. დავის საგანი: ${reason.trim()}.${
            document?.fileName ? ` ატვირთული ფაილი: ${document.fileName}.` : ''
          }`,
        },
      }),
    ]);

    return dispute;
  }

  /**
   * Creditor imports debtors batch (via Excel template or manual modal)
   * These arrive with status 'PENDING_VERIFICATION' for the Analyst to cross-check in RS.GE
   */
  async importCreditorDebtors(creditorUserId: string, debtors: any[]) {
    if (!debtors || !Array.isArray(debtors) || debtors.length === 0) {
      throw new BadRequestException('გთხოვთ ატვირთოთ მინიმუმ ერთი დებიტორის მონაცემი');
    }

    const creditor = await this.prisma.user.findUnique({
      where: { id: creditorUserId },
      include: { companyProfile: true, individualProfile: true },
    });
    const creditorName =
      creditor?.companyProfile?.companyName ||
      (creditor?.individualProfile
        ? `${creditor.individualProfile.firstName} ${creditor.individualProfile.lastName}`.trim()
        : null) ||
      creditor?.email ||
      'კრედიტორი';

    const createdItems = [];
    for (const d of debtors) {
      const debtOrigDate = d.debtOriginationDate ? new Date(d.debtOriginationDate) : null;
      let overdueDays = Number(d.overdueDays) || 0;
      if (!overdueDays && debtOrigDate && !isNaN(debtOrigDate.getTime())) {
        const diffMs = Date.now() - debtOrigDate.getTime();
        overdueDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
      }

      const entityType = d.entityType === 'LEGAL' || d.taxId ? 'LEGAL' : 'PHYSICAL';
      const displayName =
        d.name ||
        (d.firstName ? `${d.firstName} ${d.lastName || ''}`.trim() : entityType === 'LEGAL' ? 'შპს დებიტორი' : 'დებიტორი');

      const item = await this.prisma.stagedRegistryItem.create({
        data: {
          type: 'DEBTOR',
          entityType,
          personalId: d.personalId || d.taxId || d.directorPersonalId || '01019012345',
          taxId: d.taxId || null,
          name: displayName,
          firstName: d.firstName || null,
          lastName: d.lastName || null,
          phone: d.phone || '+995 599 00 00 00',
          email: d.email || null,
          legalAddress: d.legalAddress || null,
          actualAddress: d.actualAddress || d.legalAddress || null,
          amount: Number(d.amount) || 0,
          debtOriginationDate: debtOrigDate && !isNaN(debtOrigDate.getTime()) ? debtOrigDate : null,
          directorFirstName: d.directorFirstName || null,
          directorLastName: d.directorLastName || null,
          directorPersonalId: d.directorPersonalId || null,
          directorEmail: d.directorEmail || null,
          directorPhone: d.directorPhone || null,
          companyOrPerson: entityType === 'LEGAL' ? 'იურიდიული პირი' : 'ფიზიკური პირი',
          agreementNumber: d.agreementNumber || `AGR-${Date.now().toString().slice(-5)}`,
          creditorName,
          overdueDays,
          status: 'PENDING_VERIFICATION',
          sourceFile: d.sourceFile || 'creditor_upload.xlsx',
        },
      });
      createdItems.push(item);
    }
    return { success: true, count: createdItems.length, items: createdItems };
  }

  /**
   * Get unverified debtors uploaded by this creditor (waiting for RS.GE verification).
   * Once verified by an analyst, debtors are promoted to DebtClaim and returned in getCreditorClaims.
   */
  async getCreditorUploadedDebtors(creditorUserId: string) {
    const creditor = await this.prisma.user.findUnique({
      where: { id: creditorUserId },
      include: { companyProfile: true, individualProfile: true },
    });
    const creditorName =
      creditor?.companyProfile?.companyName ||
      (creditor?.individualProfile
        ? `${creditor.individualProfile.firstName} ${creditor.individualProfile.lastName}`.trim()
        : null) ||
      creditor?.email;
    return this.prisma.stagedRegistryItem.findMany({
      where: {
        type: 'DEBTOR',
        creditorName: creditorName,
        status: { in: ['PENDING', 'PENDING_VERIFICATION'] },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Debtor confirms or rejects a proposed repayment schedule
   */
  async respondToSchedule(
    scheduleId: string,
    dto: { decision: 'APPROVED' | 'REJECTED'; comment?: string },
    user: any,
  ) {
    const schedule = await this.prisma.repaymentSchedule.findUnique({
      where: { id: scheduleId },
      include: {
        claim: {
          include: {
            debtor: {
              include: { individualProfile: true, companyProfile: true },
            },
          },
        },
      },
    });

    if (!schedule) {
      throw new NotFoundException(`Schedule ${scheduleId} not found`);
    }

    const decision = dto.decision === 'APPROVED' ? 'APPROVED' : 'REJECTED';

    const updated = await this.prisma.repaymentSchedule.update({
      where: { id: scheduleId },
      data: {
        approvalStatus: decision,
        debtorRespondedAt: new Date(),
        debtorComment: dto.comment || null,
      },
      include: {
        installments: { orderBy: { installmentNo: 'asc' } },
      },
    });

    const debtorName =
      schedule.claim.debtor.entityType === 'LEGAL'
        ? schedule.claim.debtor.companyProfile?.companyName
        : `${schedule.claim.debtor.individualProfile?.firstName || ''} ${schedule.claim.debtor.individualProfile?.lastName || ''}`.trim() ||
          schedule.claim.debtor.email;

    await this.prisma.caseTimelineEvent.create({
      data: {
        claimId: schedule.claimId,
        authorId: user?.id,
        department: 'CALL_CENTER',
        authorRoleTitle: `დებიტორი - ${debtorName}`,
        actionType: decision === 'APPROVED' ? 'SCHEDULE_ACCEPTED' : 'SCHEDULE_REJECTED',
        description:
          decision === 'APPROVED'
            ? `დებიტორმა ოფიციალურად დაადასტურა შემოთავაზებული გადახდის გრაფიკი (${schedule.type === 'STANDARD' ? 'სტანდარტული' : 'არასტანდარტული'}, ${schedule.totalMonths} თვე, ყოველი თვის ${schedule.paymentDay} რიცხვი).`
            : `დებიტორმა უარყო შემოთავაზებული გადახდის გრაფიკი. კომენტარი: ${dto.comment || 'არ არის მითითებული'}.`,
      },
    });

    return updated;
  }
}
