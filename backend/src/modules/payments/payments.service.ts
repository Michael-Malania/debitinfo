import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { R2StorageService } from '../storage/r2-storage.service';
import {
  UserRole,
  PaymentReceiptStatus,
  PaymentStatus,
  ClaimStatus,
} from '@prisma/client';

export interface SubmitDebtorReceiptDto {
  claimId?: string;
  amount: number;
  paymentDate?: string;
  receiptFileUrl?: string;
  documentTitle?: string;
  debtorNotes?: string;
}

export interface SubmitStaffPaymentDocumentDto {
  claimId?: string;
  caseNumber?: string;
  debtorPersonalId?: string;
  amount: number;
  paymentDate?: string;
  documentTitle?: string;
  receiptFileUrl?: string;
  notes?: string;
}

export interface ConfirmByCreditorDto {
  confirmationReceiptUrl?: string;
  notes?: string;
}

export interface ConfirmByAccountantDto {
  notes?: string;
}

export interface RejectByAccountantDto {
  reason: string;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly r2Storage: R2StorageService,
  ) {}

  private resolveActorName(user: any, fallback = 'თანამშრომელი'): string {
    return (
      user?.staffProfile?.fullName ||
      (user?.individualProfile
        ? `${user.individualProfile.firstName || ''} ${user.individualProfile.lastName || ''}`.trim()
        : '') ||
      user?.companyProfile?.companyName ||
      user?.name ||
      user?.email ||
      fallback
    );
  }

  /**
   * Save physical payment document / receipt into Cloudflare R2 Storage
   */
  async saveUploadedPaymentDocument(req: any) {
    const uploaded = await this.r2Storage.uploadSingleFileFromRequest(req, {
      folder: 'documents',
      prefix: 'paydoc',
      defaultName: 'payment_document.pdf',
      missingFileMessage: 'დოკუმენტის ფაილი არ არის არჩეული',
    });

    return {
      fileUrl: uploaded.fileUrl,
      fileName: uploaded.fileName,
      fileSize: uploaded.sizeFormatted,
    };
  }

  /**
   * 1 & 2: Debtor submits payment receipt
   */
  async submitDebtorReceipt(dto: SubmitDebtorReceiptDto, user: any) {
    if (!dto.amount || dto.amount <= 0) {
      throw new BadRequestException('გთხოვთ მიუთითოთ ვალიდური გადახდილი თანხა');
    }

    let claim: any = null;
    if (dto.claimId) {
      claim = await this.prisma.debtClaim.findUnique({
        where: { id: dto.claimId },
        include: {
          creditor: { include: { companyProfile: true } },
          debtor: { include: { individualProfile: true, companyProfile: true } },
        },
      });
    } else {
      claim = await this.prisma.debtClaim.findFirst({
        where: { debtorId: user.id },
        include: {
          creditor: { include: { companyProfile: true } },
          debtor: { include: { individualProfile: true, companyProfile: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (!claim) {
      claim = await this.prisma.debtClaim.findFirst({
        include: {
          creditor: { include: { companyProfile: true } },
          debtor: { include: { individualProfile: true, companyProfile: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (!claim) {
      throw new NotFoundException('აქტიური საკრედიტო საქმე ვერ მოიძებნა');
    }

    const debtorName = user.individualProfile
      ? `${user.individualProfile.firstName} ${user.individualProfile.lastName}`.trim()
      : user.companyProfile?.companyName || user.email;

    const creditorName =
      claim.creditor?.companyProfile?.companyName || claim.creditor?.email || 'კრედიტორი';

    const receiptNumber = `REC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    return this.prisma.paymentReceipt.create({
      data: {
        claimId: claim.id,
        debtorId: user.id || claim.debtorId,
        debtorName,
        creditorId: claim.creditorId,
        creditorName,
        amount: dto.amount,
        paymentDate: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
        receiptNumber,
        documentTitle: dto.documentTitle?.trim() || 'დებიტორის გადახდის ქვითარი',
        receiptFileUrl: dto.receiptFileUrl || `/receipts/transfer_${receiptNumber}.pdf`,
        debtorNotes: dto.debtorNotes || 'გადახდის ქვითარი ატვირთულია დებიტორის მიერ',
        submittedByUserId: user?.id || null,
        submittedByRole: user?.role || UserRole.DEBTOR,
        submittedByName: debtorName,
        status: PaymentReceiptStatus.PENDING_CONFIRMATION,
      },
    });
  }

  /**
   * Staff (Analyst, Credit Manager, Lawyer, Field Officer) sends payment document to Accountant
   */
  async submitStaffPaymentDocument(dto: SubmitStaffPaymentDocumentDto, user: any) {
    const amount = Number(dto.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('გთხოვთ მიუთითოთ ვალიდური გადახდილი თანხა');
    }

    const includeSpec = {
      creditor: { include: { companyProfile: true } },
      debtor: { include: { individualProfile: true, companyProfile: true } },
    };

    let claim: any = null;
    if (dto.claimId) {
      claim = await this.prisma.debtClaim.findFirst({
        where: { OR: [{ id: dto.claimId }, { caseNumber: dto.claimId }] },
        include: includeSpec,
      });
    }
    if (!claim && dto.caseNumber) {
      claim = await this.prisma.debtClaim.findFirst({
        where: { caseNumber: dto.caseNumber.replace(/^#/, '').trim() },
        include: includeSpec,
      });
    }
    if (!claim && dto.debtorPersonalId) {
      claim = await this.prisma.debtClaim.findFirst({
        where: { debtor: { personalId: dto.debtorPersonalId.trim() } },
        include: includeSpec,
        orderBy: { createdAt: 'desc' },
      });
    }

    if (!claim) {
      throw new NotFoundException('მითითებული საქმე ვერ მოიძებნა საგადახდო დოკუმენტის მისაბმელად');
    }

    const debtorName =
      claim.debtor?.entityType === 'LEGAL'
        ? claim.debtor?.companyProfile?.companyName || claim.debtor?.email
        : claim.debtor?.individualProfile
        ? `${claim.debtor.individualProfile.firstName || ''} ${claim.debtor.individualProfile.lastName || ''}`.trim()
        : claim.debtor?.email || 'დებიტორი';

    const creditorName =
      claim.creditor?.companyProfile?.companyName || claim.creditor?.email || 'კრედიტორი';

    const staffName = this.resolveActorName(user);
    const receiptNumber = `REC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;

    const created = await this.prisma.paymentReceipt.create({
      data: {
        claimId: claim.id,
        debtorId: claim.debtorId,
        debtorName,
        creditorId: claim.creditorId,
        creditorName,
        amount,
        paymentDate: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
        receiptNumber,
        documentTitle: dto.documentTitle?.trim() || 'თანამშრომლის მიერ გაგზავნილი გადახდის დოკუმენტი',
        receiptFileUrl: dto.receiptFileUrl?.trim() || null,
        debtorNotes: dto.notes?.trim() || `გამოგზავნილია ბუღალტერიაში (${staffName})`,
        submittedByUserId: user?.id || null,
        submittedByRole: user?.role || null,
        submittedByName: staffName,
        status: PaymentReceiptStatus.PENDING_CONFIRMATION,
      },
      include: {
        claim: {
          select: {
            caseNumber: true,
            remainingAmount: true,
            initialAmount: true,
          },
        },
      },
    });

    await this.prisma.caseTimelineEvent.create({
      data: {
        claimId: claim.id,
        authorId: user?.id || claim.debtorId,
        department: String(user?.role || 'OPERATIONS'),
        authorRoleTitle: staffName,
        actionType: 'PAYMENT_DOCUMENT_SUBMITTED',
        description: `გადახდის დოკუმენტი #${receiptNumber} (${amount.toLocaleString('ka-GE')} ₾) გადაიგზავნა ბუღალტერიაში ვერიფიკაციაზე.`,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || claim.debtorId,
        action: 'STAFF_SUBMIT_PAYMENT_DOCUMENT',
        entity: 'PAYMENT_RECEIPT',
        entityId: created.id,
        metadata: {
          receiptNumber,
          claimId: claim.id,
          creditorName,
          amount,
          submittedByRole: user?.role,
          submittedByName: staffName,
        },
      },
    });

    return created;
  }

  /**
   * Staff view submitted payment documents (track Accountant approval or anti-fraud rejection)
   */
  async getMySubmissions(user: any, claimId?: string) {
    const where: any = {};
    if (claimId) {
      where.OR = [{ claimId }, { claim: { caseNumber: claimId.replace(/^#/, '') } }];
    } else if (user?.role !== UserRole.ADMIN && user?.role !== UserRole.ACCOUNTANT) {
      where.submittedByUserId = user.id;
    }

    return this.prisma.paymentReceipt.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: {
        claim: {
          select: {
            caseNumber: true,
            remainingAmount: true,
            initialAmount: true,
          },
        },
      },
    });
  }

  /**
   * Get Debtor payments & receipt history
   */
  async getDebtorPayments(user: any) {
    return this.prisma.paymentReceipt.findMany({
      where: user?.role === UserRole.DEBTOR ? { debtorId: user.id } : undefined,
      orderBy: { paymentDate: 'desc' },
    });
  }

  /**
   * 3 & 4: Get Creditor's pending and historical receipts
   */
  async getCreditorPayments(user: any) {
    const receipts = await this.prisma.paymentReceipt.findMany({
      where: user?.role === UserRole.CREDITOR ? { creditorId: user.id } : undefined,
      orderBy: { paymentDate: 'desc' },
    });

    const pendingCount = receipts.filter((r) => r.status === PaymentReceiptStatus.PENDING_CONFIRMATION).length;
    const confirmedCount = receipts.filter(
      (r) =>
        r.status === PaymentReceiptStatus.CONFIRMED_BY_CREDITOR ||
        r.status === PaymentReceiptStatus.CONFIRMED_BY_ACCOUNTANT,
    ).length;

    return {
      receipts,
      metrics: {
        totalReceipts: receipts.length,
        pendingCount,
        confirmedCount,
      },
    };
  }

  /**
   * Shared transactional helper for confirming a payment receipt idempotently
   * and synchronizing DebtClaim, StagedRegistryItem, PaymentTransaction, and RepaymentInstallment
   */
  private async processReceiptConfirmation(
    receiptId: string,
    buildReceiptUpdate: (receipt: any, alreadyConfirmed: boolean) => any,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const receipt = await tx.paymentReceipt.findUnique({
        where: { id: receiptId },
        include: {
          claim: {
            include: {
              debtor: { include: { individualProfile: true, companyProfile: true } },
              creditor: { include: { companyProfile: true, individualProfile: true } },
            },
          },
        },
      });

      if (!receipt) {
        throw new NotFoundException('დოკუმენტი ვერ მოიძებნა');
      }

      if (receipt.status === PaymentReceiptStatus.REJECTED) {
        throw new BadRequestException(
          'ეს გადახდის დოკუმენტი უარყოფილია და დაბრუნებულია გამომგზავნთან; საჭიროა ხელახალი დოკუმენტის ატვირთვა.',
        );
      }

      const alreadyConfirmed =
        receipt.status === PaymentReceiptStatus.CONFIRMED_BY_CREDITOR ||
        receipt.status === PaymentReceiptStatus.CONFIRMED_BY_ACCOUNTANT;

      const updated = await tx.paymentReceipt.update({
        where: { id: receiptId },
        data: buildReceiptUpdate(receipt, alreadyConfirmed),
        include: {
          claim: {
            select: {
              caseNumber: true,
              remainingAmount: true,
              initialAmount: true,
            },
          },
        },
      });

      if (!alreadyConfirmed && receipt.claim) {
        const paidAmt = Number(receipt.amount || 0);
        const currentRemaining = Number(receipt.claim.remainingAmount || 0);
        const newRemaining = Math.max(0, Math.round((currentRemaining - paidAmt) * 100) / 100);
        const newStatus = newRemaining === 0 ? ClaimStatus.SETTLED : receipt.claim.status;

        await tx.debtClaim.update({
          where: { id: receipt.claimId },
          data: {
            remainingAmount: newRemaining,
            status: newStatus,
            lastActivityAt: new Date(),
          },
        });

        const txRef = receipt.receiptNumber || `RCP-${receipt.id}`;
        await tx.paymentTransaction.upsert({
          where: { transactionRef: txRef },
          update: {
            amount: paidAmt,
            status: PaymentStatus.COMPLETED,
            paidAt: new Date(),
          },
          create: {
            claimId: receipt.claimId,
            amount: paidAmt,
            currency: 'GEL',
            provider: 'BANK_TRANSFER',
            transactionRef: txRef,
            status: PaymentStatus.COMPLETED,
            paidAt: new Date(),
          },
        });

        const unpaidInstallments = await tx.repaymentInstallment.findMany({
          where: {
            schedule: { claimId: receipt.claimId, isActive: true },
            isPaid: false,
          },
          orderBy: { installmentNo: 'asc' },
        });

        let remainingToAllocate = paidAmt;
        for (const inst of unpaidInstallments) {
          if (remainingToAllocate <= 0) break;
          const instTotal = Number(inst.amount || 0);
          const instPaid = Number(inst.paidAmount || 0);
          const instNeed = Math.max(0, instTotal - instPaid);
          if (instNeed <= 0) continue;

          const applied = Math.min(remainingToAllocate, instNeed);
          const newInstPaid = Math.round((instPaid + applied) * 100) / 100;
          const isNowPaid = newInstPaid >= instTotal - 0.01;
          remainingToAllocate = Math.max(0, Math.round((remainingToAllocate - applied) * 100) / 100);

          await tx.repaymentInstallment.update({
            where: { id: inst.id },
            data: {
              paidAmount: newInstPaid,
              isPaid: isNowPaid,
              paidAt: isNowPaid ? new Date() : inst.paidAt,
            },
          });
        }

        const debtorPin = receipt.claim.debtor?.personalId;
        const agrNum = receipt.claim.agreementNumber;
        const stagedCandidates = await tx.stagedRegistryItem.findMany({
          where: {
            type: 'DEBTOR',
            OR: [
              { matchedUserId: receipt.debtorId },
              ...(debtorPin ? [{ personalId: debtorPin }, { taxId: debtorPin }] : []),
              ...(agrNum ? [{ agreementNumber: agrNum }] : []),
            ],
          },
          orderBy: { createdAt: 'desc' },
        });

        const exactStaged =
          stagedCandidates.find((s) => agrNum && s.agreementNumber === agrNum) ||
          stagedCandidates[0];

        if (exactStaged) {
          await tx.stagedRegistryItem.update({
            where: { id: exactStaged.id },
            data: {
              amount: newRemaining,
              status: newRemaining === 0 ? 'CLOSED' : exactStaged.status,
              matchedUserId: receipt.debtorId || exactStaged.matchedUserId,
            },
          });
        }

        if (newRemaining === 0) {
          const existingPaidAct = await tx.writtenOffDebt.findFirst({
            where: {
              status: { not: 'REVERSED' },
              OR: [
                { claimId: receipt.claimId },
                ...(receipt.claim.caseNumber ? [{ caseNumber: receipt.claim.caseNumber }] : []),
                ...(exactStaged?.id ? [{ stagedItemId: exactStaged.id }] : []),
              ],
            },
          });

          if (!existingPaidAct) {
            const dName =
              receipt.debtorName ||
              receipt.claim.debtor?.companyProfile?.companyName ||
              `${receipt.claim.debtor?.individualProfile?.firstName || ''} ${receipt.claim.debtor?.individualProfile?.lastName || ''}`.trim() ||
              debtorPin ||
              'მოვალე';
            const cName =
              receipt.creditorName ||
              receipt.claim.creditor?.companyProfile?.companyName ||
              `${receipt.claim.creditor?.individualProfile?.firstName || ''} ${receipt.claim.creditor?.individualProfile?.lastName || ''}`.trim() ||
              'კრედიტორი';
            const cTaxId =
              receipt.claim.creditor?.companyProfile?.taxId ||
              receipt.claim.creditor?.personalId ||
              null;
            const initialAmt = Math.max(Number(receipt.claim.initialAmount || 0), paidAmt);
            const cleanPinVal = debtorPin || exactStaged?.personalId || '00000000000';
            const year = new Date().getFullYear();
            const actNo = `ACT-PAID-${year}-${Math.floor(100000 + Math.random() * 900000)}`;

            await tx.writtenOffDebt.create({
              data: {
                caseNumber: receipt.claim.caseNumber || `PAID-${year}-${Date.now().toString().slice(-5)}`,
                debtorName: dName,
                personalId: cleanPinVal,
                entityType: receipt.claim.debtor?.entityType || (cleanPinVal.length === 9 ? 'LEGAL' : 'PHYSICAL'),
                creditorName: cName,
                creditorTaxId: cTaxId,
                claimId: receipt.claimId,
                debtorUserId: receipt.debtorId || receipt.claim.debtorId || null,
                stagedItemId: exactStaged?.id || null,
                originalAmount: initialAmt,
                writtenOffAmount: initialAmt,
                currency: receipt.claim.currency || 'GEL',
                reasonCategory: 'PAID_OFF',
                reasonDescription: `დავალიანება სრულად დაიფარა გადახდით (დარჩენილი ნაშთი: 0 ₾). ქვითარი № ${receipt.receiptNumber}.`,
                actNumber: actNo,
                proofDocumentName: receipt.receiptFileUrl
                  ? receipt.receiptFileUrl.split('/').pop() || `payment_${receipt.receiptNumber}.pdf`
                  : `payment_${receipt.receiptNumber}.pdf`,
                proofDocumentUrl: receipt.receiptFileUrl || null,
                proofDocumentType: 'application/pdf',
                status: 'APPROVED',
                writtenOffByUserId: updated.confirmedByUserId || null,
                writtenOffByName: updated.confirmedByUserName || 'ბუღალტერია / ავტომატური დაფარვა',
                writtenOffDate: updated.confirmedAt || new Date(),
              },
            });
          }
        }
      }

      return updated;
    });
  }

  /**
   * 4: Creditor confirms receipt of payment
   */
  async confirmByCreditor(receiptId: string, dto: ConfirmByCreditorDto, user: any) {
    const creditorName =
      user?.companyProfile?.companyName || user?.email || 'შპს ჯეო ტრეიდინგი (კრედიტორი)';

    return this.processReceiptConfirmation(receiptId, (receipt) => ({
      status: PaymentReceiptStatus.CONFIRMED_BY_CREDITOR,
      confirmedByRole: UserRole.CREDITOR,
      confirmedByUserId: user?.id,
      confirmedByUserName: `${creditorName}`,
      confirmationReceiptUrl:
        dto.confirmationReceiptUrl || `/receipts/creditor_confirm_${receipt.receiptNumber}.pdf`,
      confirmedAt: new Date(),
    }));
  }

  /**
   * 5 & 6: Accountant retrieves all payment documents organized by Company
   */
  async getAccountantPayments() {
    const rawReceipts = await this.prisma.paymentReceipt.findMany({
      orderBy: [{ creditorName: 'asc' }, { paymentDate: 'desc' }],
      include: {
        claim: {
          select: {
            caseNumber: true,
            remainingAmount: true,
            initialAmount: true,
            status: true,
            debtor: {
              select: {
                personalId: true,
              },
            },
            creditor: {
              select: {
                companyProfile: {
                  select: {
                    taxId: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    const receipts = rawReceipts.map((r) => ({
      ...r,
      amount: Number(r.amount || 0),
      caseNumber: r.claim?.caseNumber || null,
      debtorIdentification: r.claim?.debtor?.personalId || null,
      creditorTaxId: r.claim?.creditor?.companyProfile?.taxId || null,
      submittedByRole: r.submittedByRole || UserRole.DEBTOR,
      submittedByName: r.submittedByName || r.debtorName,
    }));

    const pendingList = receipts.filter((r) => r.status === PaymentReceiptStatus.PENDING_CONFIRMATION);
    const confirmedByCreditor = receipts.filter(
      (r) => r.status === PaymentReceiptStatus.CONFIRMED_BY_CREDITOR,
    );
    const confirmedByAccountant = receipts.filter(
      (r) => r.status === PaymentReceiptStatus.CONFIRMED_BY_ACCOUNTANT,
    );
    const rejectedList = receipts.filter((r) => r.status === PaymentReceiptStatus.REJECTED);

    const totalConfirmedGEL = [...confirmedByCreditor, ...confirmedByAccountant].reduce(
      (sum, r) => sum + Number(r.amount),
      0,
    );

    // Company grouping summary sorted alphabetically
    const companyMap = new Map<
      string,
      {
        creditorId: string;
        creditorName: string;
        creditorTaxId: string | null;
        totalDocs: number;
        pendingDocs: number;
        verifiedDocs: number;
        rejectedDocs: number;
        totalConfirmedGEL: number;
      }
    >();

    for (const r of receipts) {
      const key = r.creditorId || r.creditorName;
      if (!companyMap.has(key)) {
        companyMap.set(key, {
          creditorId: r.creditorId,
          creditorName: r.creditorName,
          creditorTaxId: r.creditorTaxId,
          totalDocs: 0,
          pendingDocs: 0,
          verifiedDocs: 0,
          rejectedDocs: 0,
          totalConfirmedGEL: 0,
        });
      }
      const bucket = companyMap.get(key)!;
      bucket.totalDocs += 1;
      if (r.status === PaymentReceiptStatus.PENDING_CONFIRMATION) bucket.pendingDocs += 1;
      else if (r.status === PaymentReceiptStatus.REJECTED) bucket.rejectedDocs += 1;
      else {
        bucket.verifiedDocs += 1;
        bucket.totalConfirmedGEL += Number(r.amount || 0);
      }
    }

    const groupedByCompany = Array.from(companyMap.values()).sort((a, b) =>
      a.creditorName.localeCompare(b.creditorName, 'ka'),
    );

    return {
      receipts,
      groupedByCompany,
      metrics: {
        totalCount: receipts.length,
        pendingCount: pendingList.length,
        confirmedByCreditorCount: confirmedByCreditor.length,
        confirmedByAccountantCount: confirmedByAccountant.length,
        rejectedCount: rejectedList.length,
        totalConfirmedGEL,
      },
    };
  }

  /**
   * 6: Accountant confirms payment document and generates official order
   */
  async confirmByAccountant(receiptId: string, dto: ConfirmByAccountantDto, user: any) {
    const orderNumber = `ACC-ORD-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const accountantName = this.resolveActorName(user, 'მარიამ წიკლაური (მთავარი ბუღალტერი)');

    const updated = await this.processReceiptConfirmation(receiptId, () => ({
      status: PaymentReceiptStatus.CONFIRMED_BY_ACCOUNTANT,
      confirmedByRole: UserRole.ACCOUNTANT,
      confirmedByUserId: user?.id,
      confirmedByUserName: accountantName,
      accountantOrderNumber: orderNumber,
      accountantOrderNotes:
        dto.notes || 'დადასტურებულია ბუღალტრული გადამოწმების საფუძველზე',
      confirmedAt: new Date(),
    }));

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || updated.debtorId,
        action: 'ACCOUNTANT_CONFIRM_PAYMENT_DOCUMENT',
        entity: 'PAYMENT_RECEIPT',
        entityId: updated.id,
        metadata: {
          receiptNumber: updated.receiptNumber,
          accountantOrderNumber: orderNumber,
          amount: Number(updated.amount),
          confirmedBy: accountantName,
        },
      },
    });

    return updated;
  }

  /**
   * 7: Accountant rejects / returns invalid or unverified payment document back to sender
   */
  async rejectByAccountant(receiptId: string, dto: RejectByAccountantDto, user: any) {
    const reason = dto?.reason?.trim();
    if (!reason) {
      throw new BadRequestException('უარყოფისა და უკან დაბრუნების მიზეზის მითითება სავალდებულოა');
    }

    const receipt = await this.prisma.paymentReceipt.findUnique({
      where: { id: receiptId },
    });

    if (!receipt) {
      throw new NotFoundException('დოკუმენტი ვერ მოიძებნა');
    }

    if (
      receipt.status === PaymentReceiptStatus.CONFIRMED_BY_ACCOUNTANT ||
      receipt.status === PaymentReceiptStatus.CONFIRMED_BY_CREDITOR
    ) {
      throw new BadRequestException('უკვე დადასტურებული საგადახდო დოკუმენტის უარყოფა დაუშვებელია');
    }

    const accountantName = this.resolveActorName(user, 'მთავარი ბუღალტერი');

    const updated = await this.prisma.paymentReceipt.update({
      where: { id: receiptId },
      data: {
        status: PaymentReceiptStatus.REJECTED,
        rejectedByUserId: user?.id || null,
        rejectedByName: accountantName,
        rejectionReason: reason,
        rejectedAt: new Date(),
      },
      include: {
        claim: {
          select: {
            caseNumber: true,
            remainingAmount: true,
            initialAmount: true,
          },
        },
      },
    });

    await this.prisma.caseTimelineEvent.create({
      data: {
        claimId: receipt.claimId,
        authorId: user?.id || receipt.debtorId,
        department: 'ACCOUNTING',
        authorRoleTitle: accountantName,
        actionType: 'PAYMENT_DOCUMENT_REJECTED',
        description: `გადახდის დოკუმენტი #${receipt.receiptNumber} უარყოფილია ბუღალტრის მიერ და დაუბრუნდა გამომგზავნს. მიზეზი: ${reason}`,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user?.id || receipt.debtorId,
        action: 'ACCOUNTANT_REJECT_PAYMENT_DOCUMENT',
        entity: 'PAYMENT_RECEIPT',
        entityId: receipt.id,
        metadata: {
          receiptNumber: receipt.receiptNumber,
          submittedByRole: receipt.submittedByRole,
          submittedByName: receipt.submittedByName,
          reason,
          rejectedBy: accountantName,
        },
      },
    });

    return updated;
  }

  /**
   * 8: Document metadata / printable voucher details
   */
  async getReceiptDocument(receiptId: string) {
    const receipt = await this.prisma.paymentReceipt.findUnique({
      where: { id: receiptId },
      include: { claim: true },
    });

    if (!receipt) {
      throw new NotFoundException('დოკუმენტი ვერ მოიძებნა');
    }

    return {
      receipt,
      documentType:
        receipt.status === PaymentReceiptStatus.CONFIRMED_BY_ACCOUNTANT
          ? 'ACCOUNTANT_CONFIRMATION_ORDER'
          : 'CREDITOR_PAYMENT_RECEIPT',
    };
  }
}
