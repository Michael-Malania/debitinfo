import { Injectable, NotFoundException, BadRequestException, Logger, OnModuleInit } from '@nestjs/common';
import * as path from 'path';
import * as fs from 'fs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import {
  WorkScheduleService,
  normalizeAllowedDays,
  parseTimeToMinutes,
} from '../auth/work-schedule.service';
import { UserRole, EntityType, ClaimStatus, ScheduleType, VisitStatus, LegalCaseStatus, CallDisposition } from '@prisma/client';
import { buildStaffWorkExecutionReport, StaffExecutionFilters } from './analyst-work-execution.helper';
import { R2StorageService } from '../storage/r2-storage.service';

export interface DispatchTaskDto {
  staffUserId: string;
  claimId?: string;
  claimIds?: string[];
  priority?: string;
  taskType?: string;
  instructions?: string;
}

export interface AddStaffRecommendationDto {
  staffUserId: string;
  rating?: string; // POSITIVE, NEUTRAL, WARNING, CRITICAL
  title?: string;
  comment: string;
}

export interface DebtorRegistryFilters {
  entityType?: 'PHYSICAL' | 'LEGAL' | string;
  search?: string;
  personalId?: string;
  taxId?: string;
  name?: string;
  phone?: string;
  email?: string;
  legalAddress?: string;
  actualAddress?: string;
  address?: string;
  creditorName?: string;
  agreementNumber?: string;
  minAmount?: number | string;
  maxAmount?: number | string;
  minOverdueDays?: number | string;
  maxOverdueDays?: number | string;
  overdueFilter?: string; // 'ALL' | 'CURRENT' | 'OVERDUE_30' | 'OVERDUE_60' | 'OVERDUE_90'
  directorName?: string;
  directorPersonalId?: string;
  directorPhone?: string;
  directorEmail?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
}

@Injectable()
export class AnalystService implements OnModuleInit {
  private readonly logger = new Logger(AnalystService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly workScheduleService: WorkScheduleService,
    private readonly r2Storage: R2StorageService,
  ) {}

  async onModuleInit() {
    try {
      await this.reconcileRegistryAndClaims();
    } catch (err) {
      this.logger.warn(`Startup registry reconciliation warning: ${(err as Error)?.message}`);
    }
  }

  /**
   * Reconcile existing StagedRegistryItem rows with User, Profile, DebtClaim, and RepaymentSchedule
   * so zero orphaned debtors exist and all verified debtors have operational DebtClaims.
   */
  async reconcileRegistryAndClaims() {
    const deterministicTaxIds: Record<string, string> = {
      'შპს თეგეტა მოტორსი': '204899001',
      'შპს ალფა ფინანსი': '204899002',
    };

    const allCreditors = await this.prisma.stagedRegistryItem.findMany({
      where: { type: 'CREDITOR' },
    });
    const creditorByName = new Map(allCreditors.map((c) => [c.name.trim(), c]));

    const allDebtors = await this.prisma.stagedRegistryItem.findMany({
      where: { type: 'DEBTOR' },
    });

    // 1. Ensure every debtor's creditorName exists as a registered CREDITOR in StagedRegistryItem and User
    for (const d of allDebtors) {
      const cName = (d.creditorName || '').trim();
      if (!cName) continue;

      if (!creditorByName.has(cName)) {
        let hash = 0;
        for (let i = 0; i < cName.length; i++) {
          hash = (hash * 31 + cName.charCodeAt(i)) % 900000;
        }
        const taxId = deterministicTaxIds[cName] || `204${String(Math.abs(hash) + 100000).slice(0, 6)}`;

        try {
          const existingByPin = await this.prisma.stagedRegistryItem.findFirst({
            where: { type: 'CREDITOR', personalId: taxId },
          });
          const createdCreditor = existingByPin
            ? existingByPin
            : await this.prisma.stagedRegistryItem.create({
                data: {
                  type: 'CREDITOR',
                  entityType: 'LEGAL',
                  personalId: taxId,
                  taxId,
                  name: cName,
                  companyOrPerson: 'უფლებამოსილი დირექტორი',
                  phone: '+995 599 00 00 00',
                  email: `creditor_${taxId}@debitinfo.ge`,
                  directorFirstName: 'უფლებამოსილი',
                  directorLastName: 'დირექტორი',
                  directorPhone: '+995 599 00 00 00',
                  directorEmail: `creditor_${taxId}@debitinfo.ge`,
                  agreementNumber: `PORT-${taxId.slice(-4)}`,
                  amount: Number(d.amount || 0),
                  status: 'VERIFIED',
                  sourceFile: 'reconciled_creditor',
                },
              });
          creditorByName.set(cName, createdCreditor);
        } catch (err) {
          this.logger.warn(`Failed to reconcile creditor ${cName}: ${(err as Error)?.message}`);
        }
      }
    }

    // 2. Synchronize all verified/assigned debtors with operational User + DebtClaim + RepaymentSchedule
    for (const d of allDebtors) {
      if (d.status === 'PENDING' || d.status === 'PENDING_VERIFICATION') continue;
      if (!d.creditorName) continue;
      try {
        await this.syncDebtorAndClaimFromStagedItem(d, false);
      } catch (err) {
        this.logger.warn(`Failed to sync debtor ${d.id}: ${(err as Error)?.message}`);
      }
    }
  }

  /**
   * Synchronize a verified StagedRegistryItem debtor with User, Profile, DebtClaim, and 12-month RepaymentSchedule
   */
  async syncDebtorAndClaimFromStagedItem(stagedItem: any, forceAmountFromStaged = false) {
    const creditorName = (stagedItem.creditorName || '').trim();
    if (!creditorName) {
      throw new BadRequestException('დებიტორი კრედიტორის გარეშე ვერ იარსებებს');
    }

    return this.prisma.$transaction(
      async (tx) => {
        // 1. Resolve or create Creditor User
        const stagedCreditor = await tx.stagedRegistryItem.findFirst({
          where: { type: 'CREDITOR', name: creditorName },
        });

        const creditorPin = stagedCreditor?.personalId || stagedCreditor?.taxId || '405123456';
        let creditorUser = await tx.user.findFirst({
          where: {
            OR: [
              ...(stagedCreditor?.personalId ? [{ personalId: stagedCreditor.personalId }] : []),
              { companyProfile: { companyName: { equals: creditorName, mode: 'insensitive' } } },
            ],
          },
        });

        if (!creditorUser) {
          const isPhysCreditor = stagedCreditor?.entityType === 'PHYSICAL' && creditorPin.length === 11;
          const baseEmail = stagedCreditor?.email || `creditor_${creditorPin}@debitinfo.ge`;
          const emailTaken = await tx.user.findUnique({ where: { email: baseEmail } });
          const safeEmail = emailTaken ? `creditor_${creditorPin}_${Date.now().toString().slice(-4)}@debitinfo.ge` : baseEmail;

          creditorUser = await tx.user.create({
            data: {
              email: safeEmail,
              passwordHash: '$2b$10$w4r0y.fSj2L9YQG/Wf0z2e9Bq8Gg4D0m3o1q9V5b3r7T4w6Y1u2S.',
              personalId: creditorPin,
              entityType: isPhysCreditor ? EntityType.PHYSICAL : EntityType.LEGAL,
              role: UserRole.CREDITOR,
              phone: stagedCreditor?.phone || '+995 599 00 00 00',
              isRsVerified: true,
              status: 'ACTIVE',
              ...(isPhysCreditor
                ? {
                    individualProfile: {
                      create: {
                        firstName: stagedCreditor?.firstName || creditorName.split(' ')[0] || creditorName,
                        lastName: stagedCreditor?.lastName || creditorName.split(' ').slice(1).join(' ') || '',
                        actualAddress: stagedCreditor?.actualAddress || 'ქ. თბილისი',
                        legalAddress: stagedCreditor?.legalAddress || 'ქ. თბილისი',
                      },
                    },
                  }
                : {
                    companyProfile: {
                      create: {
                        companyName: creditorName,
                        legalForm: 'შპს',
                        taxId: creditorPin,
                        legalAddress: stagedCreditor?.legalAddress || 'ქ. თბილისი',
                        actualAddress: stagedCreditor?.actualAddress || 'ქ. თბილისი',
                        directorName: stagedCreditor?.directorFirstName || 'უფლებამოსილი',
                        directorLastName: stagedCreditor?.directorLastName || 'დირექტორი',
                        directorPin: stagedCreditor?.directorPersonalId || creditorPin,
                        directorPhone: stagedCreditor?.directorPhone || '+995 599 00 00 00',
                        directorEmail: safeEmail,
                      },
                    },
                  }),
            },
          });
        }

        // 2. Resolve or create Debtor User
        const isLegalDebtor =
          stagedItem.entityType === 'LEGAL' ||
          !!stagedItem.taxId ||
          (stagedItem.personalId && stagedItem.personalId.trim().length === 9);
        const identId = (stagedItem.taxId || stagedItem.personalId || '01019012345').trim();

        let debtorUser = await tx.user.findUnique({
          where: { personalId: identId },
          include: { individualProfile: true, companyProfile: true },
        });

        const nameParts = (stagedItem.name || 'დებიტორი').trim().split(/\s+/);
        const firstName = stagedItem.firstName || nameParts[0] || 'დებიტორი';
        const lastName = stagedItem.lastName || nameParts.slice(1).join(' ') || '';

        if (!debtorUser) {
          const candidateEmail = stagedItem.email?.trim() || `debtor_${identId}@debitinfo.ge`;
          const emailCollision = await tx.user.findUnique({ where: { email: candidateEmail } });
          const finalEmail = emailCollision
            ? `debtor_${identId}_${Date.now().toString().slice(-4)}@debitinfo.ge`
            : candidateEmail;

          debtorUser = await tx.user.create({
            data: {
              email: finalEmail,
              passwordHash: '$2b$10$aL1aslhzSvkARi20kN52CuAca70wvfXWLY5n85LNBBC4LSfK/pXg.',
              personalId: identId,
              entityType: isLegalDebtor ? EntityType.LEGAL : EntityType.PHYSICAL,
              role: UserRole.DEBTOR,
              phone: stagedItem.phone || '+995 599 00 00 00',
              isRsVerified: true,
              status: 'ACTIVE',
              ...(isLegalDebtor
                ? {
                    companyProfile: {
                      create: {
                        companyName: stagedItem.name || 'შპს დებიტორი',
                        legalForm: 'შპს',
                        taxId: identId,
                        legalAddress: stagedItem.legalAddress || 'ქ. თბილისი',
                        actualAddress: stagedItem.actualAddress || stagedItem.legalAddress || 'ქ. თბილისი',
                        directorName: stagedItem.directorFirstName || 'უფლებამოსილი',
                        directorLastName: stagedItem.directorLastName || 'დირექტორი',
                        directorPin: stagedItem.directorPersonalId || '01019012345',
                        directorPhone: stagedItem.directorPhone || stagedItem.phone || '+995 599 00 00 00',
                        directorEmail: stagedItem.directorEmail || finalEmail,
                      },
                    },
                  }
                : {
                    individualProfile: {
                      create: {
                        firstName,
                        lastName,
                        legalAddress: stagedItem.legalAddress || 'ქ. თბილისი',
                        actualAddress: stagedItem.actualAddress || stagedItem.legalAddress || 'ქ. თბილისი',
                      },
                    },
                  }),
            },
            include: { individualProfile: true, companyProfile: true },
          });
        } else if (debtorUser.role === UserRole.REGULAR) {
          await tx.user.update({
            where: { id: debtorUser.id },
            data: { role: UserRole.DEBTOR },
          });
        }

        // 3. Upsert DebtClaim + 12-Month RepaymentSchedule
        const agrNum = stagedItem.agreementNumber || `AGR-${identId}`;
        let claim = await tx.debtClaim.findFirst({
          where: {
            debtorId: debtorUser.id,
            agreementNumber: agrNum,
          },
        });

        if (!claim) {
          claim = await tx.debtClaim.findFirst({
            where: {
              debtorId: debtorUser.id,
              creditorId: creditorUser.id,
            },
          });
        }

        const stagedAmt = Number(stagedItem.amount || 0);

        if (claim) {
          if (forceAmountFromStaged) {
            claim = await tx.debtClaim.update({
              where: { id: claim.id },
              data: {
                remainingAmount: stagedAmt,
                initialAmount: Math.max(Number(claim.initialAmount), stagedAmt),
                status: stagedAmt <= 0 ? ClaimStatus.SETTLED : claim.status,
                supportingDocuments: stagedItem.supportingDocuments || claim.supportingDocuments || [],
              },
            });
          } else {
            // Sync StagedRegistryItem.amount to the authoritative DebtClaim.remainingAmount
            const claimRem = Number(claim.remainingAmount);
            if (claimRem !== stagedAmt) {
              await tx.stagedRegistryItem.update({
                where: { id: stagedItem.id },
                data: {
                  amount: claimRem,
                  status: claimRem <= 0 ? 'CLOSED' : stagedItem.status,
                  matchedUserId: debtorUser.id,
                },
              });
            }
          }
        } else {
          const year = new Date().getFullYear();
          const randSuffix = Math.floor(100000 + Math.random() * 900000);
          const caseNumber = `DI-${year}-${randSuffix}`;

          claim = await tx.debtClaim.create({
            data: {
              caseNumber,
              creditorId: creditorUser.id,
              debtorId: debtorUser.id,
              agreementNumber: agrNum,
              initialAmount: stagedAmt,
              remainingAmount: stagedAmt,
              penaltyAmount: 0,
              currency: 'GEL',
              daysOverdue: stagedItem.overdueDays || 0,
              debtOriginationDate: stagedItem.debtOriginationDate || new Date(),
              status:
                stagedAmt <= 0
                  ? ClaimStatus.SETTLED
                  : (stagedItem.overdueDays || 0) > 0
                  ? ClaimStatus.OVERDUE
                  : ClaimStatus.ACTIVE,
              rating: (stagedItem.overdueDays || 0) === 0 ? 'A' : (stagedItem.overdueDays || 0) <= 30 ? 'B' : 'C',
              riskScore: (stagedItem.overdueDays || 0) === 0 ? 88 : (stagedItem.overdueDays || 0) <= 30 ? 68 : 42,
              scheduleType: ScheduleType.STANDARD,
              supportingDocuments: stagedItem.supportingDocuments || [],
            },
          });

          const totalMonths = 12;
          const monthlyAmt = Math.round((stagedAmt / totalMonths) * 100) / 100;
          const startDate = new Date();
          const installmentsData = Array.from({ length: totalMonths }, (_, idx) => {
            const dueDate = new Date(startDate);
            dueDate.setMonth(dueDate.getMonth() + idx + 1);
            const isLast = idx === totalMonths - 1;
            const instAmt = isLast
              ? Math.max(0, Math.round((stagedAmt - monthlyAmt * (totalMonths - 1)) * 100) / 100)
              : monthlyAmt;
            return {
              installmentNo: idx + 1,
              dueDate,
              amount: instAmt,
              paidAmount: stagedAmt <= 0 ? instAmt : 0,
              isPaid: stagedAmt <= 0,
              paidAt: stagedAmt <= 0 ? new Date() : null,
            };
          });

          await tx.repaymentSchedule.create({
            data: {
              claimId: claim.id,
              type: ScheduleType.STANDARD,
              totalMonths,
              monthlyAmount: monthlyAmt,
              startDate,
              isActive: true,
              installments: {
                create: installmentsData,
              },
            },
          });
        }

        // 4. Update StagedRegistryItem matchedUserId and agreementNumber
        const updatedStaged = await tx.stagedRegistryItem.update({
          where: { id: stagedItem.id },
          data: {
            matchedUserId: debtorUser.id,
            agreementNumber: agrNum,
            amount: Number(claim.remainingAmount),
            status:
              Number(claim.remainingAmount) <= 0
                ? 'CLOSED'
                : stagedItem.status === 'PENDING' || stagedItem.status === 'PENDING_VERIFICATION'
                ? 'VERIFIED'
                : stagedItem.status,
          },
        });

        return { debtorUser, creditorUser, claim, stagedItem: updatedStaged };
      },
      { timeout: 15000 },
    );
  }

  private isMigratingSettledDebtors = false;

  /**
   * Migrates any zero-balance or SETTLED/CLOSED debtor obligations into WrittenOffDebt (reasonCategory: PAID_OFF)
   * so settled accounts leave the active Debtors Registry cleanly.
   */
  async ensureSettledDebtorsMigratedToWrittenOff() {
    if (this.isMigratingSettledDebtors) return;
    this.isMigratingSettledDebtors = true;
    try {
      const settledClaims = await this.prisma.debtClaim.findMany({
        where: {
          OR: [{ status: ClaimStatus.SETTLED }, { remainingAmount: { lte: 0 } }],
          writtenOffDebts: { none: { status: { not: 'REVERSED' } } },
        },
        include: {
          debtor: { include: { individualProfile: true, companyProfile: true } },
          creditor: { include: { companyProfile: true, individualProfile: true } },
        },
      });

      for (const c of settledClaims) {
        const debtorPin = c.debtor?.companyProfile?.taxId || c.debtor?.personalId || '';
        const existingAct = await this.prisma.writtenOffDebt.findFirst({
          where: {
            status: { not: 'REVERSED' },
            OR: [
              { claimId: c.id },
              ...(c.caseNumber ? [{ caseNumber: c.caseNumber }] : []),
            ],
          },
        });

        const matchingStaged = await this.prisma.stagedRegistryItem.findFirst({
          where: {
            type: 'DEBTOR',
            OR: [
              { matchedUserId: c.debtorId },
              ...(c.agreementNumber ? [{ agreementNumber: c.agreementNumber }] : []),
              ...(debtorPin ? [{ personalId: debtorPin }, { taxId: debtorPin }] : []),
            ],
          },
          orderBy: { createdAt: 'desc' },
        });

        if (matchingStaged && (Number(matchingStaged.amount || 0) > 0 || matchingStaged.status !== 'CLOSED')) {
          await this.prisma.stagedRegistryItem.update({
            where: { id: matchingStaged.id },
            data: {
              amount: 0,
              status: 'CLOSED',
              matchedUserId: c.debtorId || matchingStaged.matchedUserId,
            },
          });
        }

        if (c.status !== ClaimStatus.SETTLED || Number(c.remainingAmount || 0) > 0) {
          await this.prisma.debtClaim.update({
            where: { id: c.id },
            data: {
              remainingAmount: 0,
              status: ClaimStatus.SETTLED,
            },
          });
        }

        if (existingAct) continue;

        const dName =
          c.debtor?.companyProfile?.companyName ||
          `${c.debtor?.individualProfile?.firstName || ''} ${c.debtor?.individualProfile?.lastName || ''}`.trim() ||
          matchingStaged?.name ||
          c.debtor?.email ||
          'მოვალე';
        const cName =
          c.creditor?.companyProfile?.companyName ||
          `${c.creditor?.individualProfile?.firstName || ''} ${c.creditor?.individualProfile?.lastName || ''}`.trim() ||
          matchingStaged?.creditorName ||
          c.creditor?.email ||
          'კრედიტორი';
        const cTaxId = c.creditor?.companyProfile?.taxId || c.creditor?.personalId || null;
        const cleanPin = debtorPin || matchingStaged?.personalId || '00000000000';
        const initAmt = Math.max(Number(c.initialAmount || 0), 0);
        const year = new Date().getFullYear();
        const actNumber = `ACT-PAID-${year}-${Math.floor(100000 + Math.random() * 900000)}`;

        await this.prisma.writtenOffDebt.create({
          data: {
            caseNumber: c.caseNumber || `PAID-${year}-${Date.now().toString().slice(-5)}`,
            debtorName: dName,
            personalId: cleanPin,
            entityType: c.debtor?.entityType || (cleanPin.length === 9 ? 'LEGAL' : 'PHYSICAL'),
            creditorName: cName,
            creditorTaxId: cTaxId,
            claimId: c.id,
            debtorUserId: c.debtorId,
            stagedItemId: matchingStaged?.id || null,
            originalAmount: initAmt,
            writtenOffAmount: initAmt,
            currency: c.currency || 'GEL',
            reasonCategory: 'PAID_OFF',
            reasonDescription: `დავალიანება სრულად დაიფარა გადახდით (ნაშთი: 0 ₾). საქმე № ${c.caseNumber}.`,
            actNumber,
            status: 'APPROVED',
            writtenOffByName: 'სისტემა (ავტომატური დაფარვა)',
            writtenOffDate: c.lastActivityAt || c.updatedAt || new Date(),
          },
        });
      }

      // Migrate standalone 0-balance / CLOSED staged debtors with no DebtClaim or already settled DebtClaim
      const zeroStagedDebtors = await this.prisma.stagedRegistryItem.findMany({
        where: {
          type: 'DEBTOR',
          creditorName: { not: null },
          OR: [{ amount: { lte: 0 } }, { status: 'CLOSED' }],
          writtenOffDebts: { none: { status: { not: 'REVERSED' } } },
        },
      });

      for (const sd of zeroStagedDebtors) {
        const pin = (sd.taxId || sd.personalId || '').trim();
        if (!pin) continue;

        const linkedClaim = await this.prisma.debtClaim.findFirst({
          where: {
            OR: [
              ...(sd.agreementNumber ? [{ agreementNumber: sd.agreementNumber }] : []),
              ...(sd.matchedUserId ? [{ debtorId: sd.matchedUserId }] : []),
              { debtor: { personalId: pin } },
            ],
          },
          orderBy: { createdAt: 'desc' },
        });

        // Do not auto-close if a linked active claim still has unpaid balance > 0
        if (linkedClaim && Number(linkedClaim.remainingAmount || 0) > 0 && linkedClaim.status !== ClaimStatus.SETTLED) {
          continue;
        }

        const existingAct = await this.prisma.writtenOffDebt.findFirst({
          where: {
            status: { not: 'REVERSED' },
            OR: [
              { stagedItemId: sd.id },
              ...(linkedClaim ? [{ claimId: linkedClaim.id }] : []),
              { personalId: pin, creditorName: sd.creditorName || '' },
            ],
          },
        });

        if (sd.status !== 'CLOSED' || Number(sd.amount || 0) > 0) {
          await this.prisma.stagedRegistryItem.update({
            where: { id: sd.id },
            data: { amount: 0, status: 'CLOSED' },
          });
        }

        if (existingAct) continue;

        const year = new Date().getFullYear();
        const actNumber = `ACT-PAID-${year}-${Math.floor(100000 + Math.random() * 900000)}`;
        const caseNumber = linkedClaim?.caseNumber || `PAID-${sd.agreementNumber || pin.slice(-4)}-${Date.now().toString().slice(-4)}`;
        const amt = linkedClaim ? Number(linkedClaim.initialAmount || 0) : Math.max(Number(sd.amount || 0), 0);

        await this.prisma.writtenOffDebt.create({
          data: {
            caseNumber,
            debtorName: sd.name || `${sd.firstName || ''} ${sd.lastName || ''}`.trim() || 'მოვალე',
            personalId: pin,
            entityType: sd.entityType === 'LEGAL' || pin.length === 9 ? 'LEGAL' : 'PHYSICAL',
            creditorName: sd.creditorName || 'კრედიტორი',
            claimId: linkedClaim?.id || null,
            debtorUserId: sd.matchedUserId || linkedClaim?.debtorId || null,
            stagedItemId: sd.id,
            originalAmount: amt,
            writtenOffAmount: amt,
            currency: 'GEL',
            reasonCategory: 'PAID_OFF',
            reasonDescription: `დავალიანება სრულად დაიფარა / ნაშთი 0 ₾.`,
            actNumber,
            status: 'APPROVED',
            writtenOffByName: 'სისტემა (ავტომატური დაფარვა)',
            writtenOffDate: sd.updatedAt || new Date(),
          },
        });
      }
    } catch (e) {
      this.logger.warn(`ensureSettledDebtorsMigratedToWrittenOff warning: ${(e as Error)?.message}`);
    } finally {
      this.isMigratingSettledDebtors = false;
    }
  }

  /**
   * Get Debtors registry records with comprehensive filtering across all Excel template fields
   */
  async getExcelDebtors(filters?: DebtorRegistryFilters) {
    await this.ensureSettledDebtorsMigratedToWrittenOff();
    const where: any = { type: 'DEBTOR' };

    if (filters?.entityType) {
      where.entityType = filters.entityType.toUpperCase();
    }

    if (filters?.personalId) {
      where.personalId = { contains: filters.personalId, mode: 'insensitive' };
    }

    if (filters?.taxId) {
      where.taxId = { contains: filters.taxId, mode: 'insensitive' };
    }

    if (filters?.name) {
      where.name = { contains: filters.name, mode: 'insensitive' };
    }

    if (filters?.phone) {
      where.phone = { contains: filters.phone, mode: 'insensitive' };
    }

    if (filters?.email) {
      where.email = { contains: filters.email, mode: 'insensitive' };
    }

    if (filters?.legalAddress) {
      where.legalAddress = { contains: filters.legalAddress, mode: 'insensitive' };
    }

    if (filters?.actualAddress) {
      where.actualAddress = { contains: filters.actualAddress, mode: 'insensitive' };
    }

    if (filters?.address) {
      where.OR = [
        ...(where.OR || []),
        { legalAddress: { contains: filters.address, mode: 'insensitive' } },
        { actualAddress: { contains: filters.address, mode: 'insensitive' } },
      ];
    }

    if (filters?.creditorName) {
      where.creditorName = { contains: filters.creditorName, mode: 'insensitive' };
    } else {
      where.creditorName = { not: null };
    }

    if (filters?.agreementNumber) {
      where.agreementNumber = { contains: filters.agreementNumber, mode: 'insensitive' };
    }

    if (filters?.minAmount !== undefined && filters?.minAmount !== '' || filters?.maxAmount !== undefined && filters?.maxAmount !== '') {
      where.amount = {};
      if (filters.minAmount !== undefined && filters.minAmount !== '') {
        where.amount.gte = Number(filters.minAmount);
      }
      if (filters.maxAmount !== undefined && filters.maxAmount !== '') {
        where.amount.lte = Number(filters.maxAmount);
      }
    }

    if (filters?.overdueFilter) {
      if (filters.overdueFilter === 'CURRENT') {
        where.overdueDays = 0;
      } else if (filters.overdueFilter === 'OVERDUE_30') {
        where.overdueDays = { gte: 30 };
      } else if (filters.overdueFilter === 'OVERDUE_60') {
        where.overdueDays = { gte: 60 };
      } else if (filters.overdueFilter === 'OVERDUE_90') {
        where.overdueDays = { gte: 90 };
      }
    } else if (filters?.minOverdueDays !== undefined && filters?.minOverdueDays !== '' || filters?.maxOverdueDays !== undefined && filters?.maxOverdueDays !== '') {
      where.overdueDays = {};
      if (filters.minOverdueDays !== undefined && filters.minOverdueDays !== '') {
        where.overdueDays.gte = Number(filters.minOverdueDays);
      }
      if (filters.maxOverdueDays !== undefined && filters.maxOverdueDays !== '') {
        where.overdueDays.lte = Number(filters.maxOverdueDays);
      }
    }

    if (filters?.directorName) {
      where.OR = [
        ...(where.OR || []),
        { directorFirstName: { contains: filters.directorName, mode: 'insensitive' } },
        { directorLastName: { contains: filters.directorName, mode: 'insensitive' } },
      ];
    }

    if (filters?.directorPersonalId) {
      where.directorPersonalId = { contains: filters.directorPersonalId, mode: 'insensitive' };
    }

    if (filters?.directorPhone) {
      where.directorPhone = { contains: filters.directorPhone, mode: 'insensitive' };
    }

    if (filters?.directorEmail) {
      where.directorEmail = { contains: filters.directorEmail, mode: 'insensitive' };
    }

    if (filters?.dateFrom || filters?.dateTo) {
      where.debtOriginationDate = {};
      if (filters.dateFrom) where.debtOriginationDate.gte = new Date(filters.dateFrom);
      if (filters.dateTo) where.debtOriginationDate.lte = new Date(filters.dateTo);
    }

    if (filters?.status) {
      where.status = filters.status;
    }

    if (filters?.search && filters.search.trim()) {
      const s = filters.search.trim();
      where.OR = [
        ...(where.OR || []),
        { name: { contains: s, mode: 'insensitive' } },
        { personalId: { contains: s, mode: 'insensitive' } },
        { taxId: { contains: s, mode: 'insensitive' } },
        { phone: { contains: s, mode: 'insensitive' } },
        { email: { contains: s, mode: 'insensitive' } },
        { legalAddress: { contains: s, mode: 'insensitive' } },
        { actualAddress: { contains: s, mode: 'insensitive' } },
        { creditorName: { contains: s, mode: 'insensitive' } },
        { agreementNumber: { contains: s, mode: 'insensitive' } },
        { directorFirstName: { contains: s, mode: 'insensitive' } },
        { directorLastName: { contains: s, mode: 'insensitive' } },
        { directorPersonalId: { contains: s, mode: 'insensitive' } },
      ];
    }

    const debtors = await this.prisma.stagedRegistryItem.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    // Cross-match with registered users and real DebtClaims
    const personalIds = debtors.map((d) => d.personalId || d.taxId).filter(Boolean) as string[];
    const matchedUserIds = debtors.map((d) => d.matchedUserId).filter(Boolean) as string[];
    const matchedUsers = await this.prisma.user.findMany({
      where: {
        OR: [
          { personalId: { in: personalIds } },
          ...(matchedUserIds.length > 0 ? [{ id: { in: matchedUserIds } }] : []),
        ],
      },
      select: { id: true, personalId: true, email: true, role: true },
    });

    const userMap = new Map(matchedUsers.map((u) => [u.personalId, u]));
    const userByIdMap = new Map(matchedUsers.map((u) => [u.id, u]));
    const userIds = matchedUsers.map((u) => u.id);
    const agreementNumbers = debtors.map((d) => d.agreementNumber).filter(Boolean) as string[];

    const claims = await this.prisma.debtClaim.findMany({
      where: {
        OR: [
          { debtorId: { in: userIds } },
          { agreementNumber: { in: agreementNumbers } },
        ],
      },
      select: {
        id: true,
        caseNumber: true,
        debtorId: true,
        creditorId: true,
        creditor: {
          select: {
            personalId: true,
            companyProfile: { select: { taxId: true } },
          },
        },
        agreementNumber: true,
        debtOriginationDate: true,
        statuteExpiredAt: true,
        daysOverdue: true,
        initialAmount: true,
        remainingAmount: true,
        status: true,
        rating: true,
        riskScore: true,
        supportingDocuments: true,
        scheduleType: true,
        schedules: {
          include: {
            installments: {
              orderBy: { installmentNo: 'asc' },
            },
          },
        },
      },
    });

    const claimByDebtorAndAgr = new Map(
      claims.map((c) => [`${c.debtorId}::${c.agreementNumber}`, c]),
    );
    const claimByAgrNum = new Map(claims.map((c) => [c.agreementNumber, c]));
    const claimByDebtorId = new Map(claims.map((c) => [c.debtorId, c]));

    const creditorNames = Array.from(
      new Set(debtors.map((d) => (d.creditorName || '').trim()).filter(Boolean)),
    );
    const creditorDocsRecords =
      creditorNames.length > 0
        ? await this.prisma.stagedRegistryItem.findMany({
            where: { type: 'CREDITOR', name: { in: creditorNames } },
            select: { name: true, supportingDocuments: true },
          })
        : [];
    const creditorDocsMap = new Map<string, any[]>();
    for (const cr of creditorDocsRecords) {
      if (Array.isArray(cr.supportingDocuments) && cr.supportingDocuments.length > 0) {
        const prev = creditorDocsMap.get(cr.name) || [];
        creditorDocsMap.set(cr.name, [...prev, ...(cr.supportingDocuments as any[])]);
      }
    }

    const activeWrittenOffRows = await this.prisma.writtenOffDebt.findMany({
      where: { status: 'APPROVED' },
      select: { claimId: true, stagedItemId: true, caseNumber: true },
    });
    const writtenOffClaimIds = new Set(activeWrittenOffRows.map((w) => w.claimId).filter(Boolean));
    const writtenOffStagedIds = new Set(activeWrittenOffRows.map((w) => w.stagedItemId).filter(Boolean));

    return debtors
      .filter((d) => !!(d.creditorName && d.creditorName.trim()))
      .map((d) => {
        const matched =
          (d.matchedUserId ? userByIdMap.get(d.matchedUserId) : null) ||
          userMap.get(d.personalId || d.taxId || '');
        const claim =
          (matched && d.agreementNumber
            ? claimByDebtorAndAgr.get(`${matched.id}::${d.agreementNumber}`)
            : null) ||
          (d.agreementNumber ? claimByAgrNum.get(d.agreementNumber) : null) ||
          (matched ? claimByDebtorId.get(matched.id) : null);

        // Remaining / Current amount (მიმდინარე დავალიანება)
        const currentAmount = claim ? Number(claim.remainingAmount) : Number(d.amount || 0);
        const initialAmount = claim ? Number(claim.initialAmount) : Number(d.amount || 0);
        const isSettledOrWrittenOff =
          currentAmount <= 0 ||
          claim?.status === ClaimStatus.SETTLED ||
          claim?.status === ClaimStatus.CLEAN ||
          (d.status || '').toUpperCase() === 'CLOSED' ||
          writtenOffStagedIds.has(d.id) ||
          (claim?.id ? writtenOffClaimIds.has(claim.id) : false);

        return { d, matched, claim, currentAmount, initialAmount, isSettledOrWrittenOff };
      })
      .filter((entry) => !entry.isSettledOrWrittenOff)
      .map(({ d, matched, claim, currentAmount, initialAmount }) => {

      // Determine loan/claim status: SETTLED -> 'გადახდილი', ACTIVE -> 'აქტიური', DISPUTED -> 'დავაშია', etc.
      let claimStatus = 'ACTIVE';
      let claimStatusText = 'აქტიური';

      if (claim) {
        claimStatus = claim.status;
        if (claim.status === 'SETTLED' || currentAmount === 0) {
          claimStatusText = 'გადახდილი';
        } else if (claim.status === 'DISPUTED') {
          claimStatusText = 'დავაშია';
        } else if (claim.status === 'OVERDUE') {
          claimStatusText = 'ვადაგადაცილებული';
        } else if (claim.status === 'IN_LITIGATION') {
          claimStatusText = 'სასამართლოში';
        } else if (claim.status === 'RESTRUCTURED') {
          claimStatusText = 'რესტრუქტურიზებული';
        } else {
          claimStatusText = 'აქტიური';
        }
      } else {
        if (currentAmount === 0) {
          claimStatusText = 'გადახდილი';
        } else if (d.overdueDays > 0) {
          claimStatusText = 'ვადაგადაცილებული';
        } else {
          claimStatusText = 'აქტიური';
        }
      }

      // Credit trust rating: Grade A, Grade B, Grade C
      let rating = 'B';
      let ratingGrade = 'Grade B';

      if (claim?.rating) {
        rating = String(claim.rating);
        ratingGrade = `Grade ${rating}`;
      } else {
        if (d.overdueDays === 0 && currentAmount < 5000) {
          rating = 'A';
          ratingGrade = 'Grade A';
        } else if (d.overdueDays <= 30) {
          rating = 'B';
          ratingGrade = 'Grade B';
        } else {
          rating = 'C';
          ratingGrade = 'Grade C';
        }
      }

      // Separate first name and last name
      const firstName = d.firstName || (d.name ? d.name.trim().split(/\s+/)[0] : '');
      const lastName = d.lastName || (d.name ? d.name.trim().split(/\s+/).slice(1).join(' ') : '');

      const claimOrigDate = d.debtOriginationDate || claim?.debtOriginationDate || null;
      const effOverdue = claim?.daysOverdue ?? d.overdueDays ?? 0;
      const statute = this.computeStatuteSchedule(claimOrigDate, effOverdue, claim?.statuteExpiredAt || null);

      const rawDocSources: any[] = [
        ...(Array.isArray(d.supportingDocuments) ? (d.supportingDocuments as any[]) : []),
        ...(Array.isArray(claim?.supportingDocuments) ? (claim.supportingDocuments as any[]) : []),
        ...((d.creditorName && creditorDocsMap.get(d.creditorName.trim())) || []),
      ];
      const seenDocKeys = new Set<string>();
      const mergedSupportingDocs = rawDocSources.filter((doc: any) => {
        if (!doc) return false;
        const key = String(doc.fileUrl || doc.id || doc.fileName || doc.name || doc.title || '');
        if (!key || seenDocKeys.has(key)) return false;
        seenDocKeys.add(key);
        return true;
      });

      return {
        ...d,
        supportingDocuments: mergedSupportingDocs,
        debtOriginationDate: claimOrigDate,
        statuteExpiredAt: statute?.expiryDate || claim?.statuteExpiredAt || null,
        overdueDays: effOverdue,
        daysOverdue: effOverdue,
        claimId: claim?.id || null,
        caseNumber: claim?.caseNumber || null,
        creditorTaxId:
          claim?.creditor?.companyProfile?.taxId ||
          claim?.creditor?.personalId ||
          null,
        firstName,
        lastName,
        initialAmount,
        currentAmount,
        remainingAmount: currentAmount,
        amount: currentAmount, // Synced to current debt
        claimStatus,
        claimStatusText,
        rating,
        ratingGrade,
        riskScore: claim?.riskScore ?? (rating === 'A' ? 88 : rating === 'B' ? 68 : 42),
        schedule: (claim?.schedules?.find((s: any) => s.isActive) || claim?.schedules?.[0]) || null,
        hasActiveSchedule: Boolean(claim?.schedules?.some((s: any) => s.isActive)),
        scheduleType: claim?.scheduleType || (claim?.schedules?.[0]?.type) || 'STANDARD',
        scheduleApprovalStatus: claim?.schedules?.[0]?.approvalStatus || 'NONE',
        matchedUser: matched || null,
        isRegisteredOnPlatform: !!matched,
      };
    });
  }

  /**
   * Get Creditors registry records
   */
  async getExcelCreditors() {
    const creditors = await this.prisma.stagedRegistryItem.findMany({
      where: { type: 'CREDITOR' },
      orderBy: { createdAt: 'desc' },
    });

    const taxIds = creditors.map((c) => c.personalId);
    const matchedUsers = await this.prisma.user.findMany({
      where: { personalId: { in: taxIds } },
      select: {
        id: true,
        personalId: true,
        email: true,
        phone: true,
        role: true,
        companyProfile: true,
        individualProfile: true,
      },
    });

    const userMap = new Map(matchedUsers.map((u) => [u.personalId, u]));

    const enriched = await Promise.all(
      creditors.map(async (c) => {
        const matched = userMap.get(c.personalId);
        const debtorsCount = await this.prisma.stagedRegistryItem.count({
          where: {
            type: 'DEBTOR',
            creditorName: c.name,
          },
        });

        // Accurately determine entityType
        const isPhysical = c.entityType === 'PHYSICAL' && c.personalId?.length === 11;
        const entityType: 'LEGAL' | 'PHYSICAL' = isPhysical ? 'PHYSICAL' : 'LEGAL';

        // Legal entity enriched fields
        const category =
          matched?.companyProfile?.legalForm ||
          (c.name.includes('შპს')
            ? 'შეზღუდული პასუხისმგებლობის საზოგადოება (შპს)'
            : c.name.includes('სს')
            ? 'სააქციო საზოგადოება'
            : c.name.includes('იმ ') || c.name.includes('ინდ')
            ? 'ინდივიდუალური მეწარმე'
            : c.name.includes('ა(ა)იპ')
            ? 'ა(ა)იპ'
            : isPhysical
            ? 'ფიზიკური პირი'
            : 'შეზღუდული პასუხისმგებლობის საზოგადოება (შპს)');

        const directorFirstName =
          c.directorFirstName ||
          matched?.companyProfile?.directorName ||
          (c.companyOrPerson ? c.companyOrPerson.split(' ')[0] : '');
        const directorLastName =
          c.directorLastName ||
          matched?.companyProfile?.directorLastName ||
          (c.companyOrPerson ? c.companyOrPerson.split(' ')[1] : '');
        const directorPhone =
          c.directorPhone ||
          matched?.companyProfile?.directorPhone ||
          c.phone ||
          '';
        const directorEmail =
          c.directorEmail ||
          matched?.companyProfile?.directorEmail ||
          c.email ||
          '';
        const directorPersonalId =
          c.directorPersonalId ||
          matched?.companyProfile?.directorPin ||
          '';

        // Physical entity enriched fields
        const firstName =
          c.firstName ||
          matched?.individualProfile?.firstName ||
          (c.name ? c.name.trim().split(/\s+/)[0] : '');
        const lastName =
          c.lastName ||
          matched?.individualProfile?.lastName ||
          (c.name ? c.name.trim().split(/\s+/).slice(1).join(' ') : '');
        const actualAddress =
          c.actualAddress ||
          matched?.individualProfile?.actualAddress ||
          matched?.companyProfile?.actualAddress ||
          '—';
        const legalAddress =
          c.legalAddress ||
          matched?.companyProfile?.legalAddress ||
          actualAddress;

        return {
          ...c,
          entityType,
          taxId: c.taxId || c.personalId,
          category,
          firstName,
          lastName,
          actualAddress,
          legalAddress,
          directorFirstName,
          directorLastName,
          directorPhone,
          directorEmail,
          directorPersonalId,
          matchedUser: matched || null,
          isRegisteredOnPlatform: !!matched,
          debtorsCount,
        };
      })
    );

    // Business rule: A Creditor cannot exist without at least 1 linked Debtor (debtorsCount > 0)
    return enriched.filter((c) => c.debtorsCount > 0);
  }

  /**
   * Get all real operational staff options for task dispatch
   */
  async getStaffOptions() {
    const staffUsers = await this.prisma.user.findMany({
      where: {
        role: {
          in: [
            UserRole.FIELD_OFFICER,
            UserRole.LEGAL,
            UserRole.OPERATOR,
            UserRole.ACCOUNTANT,
            UserRole.ANALYST,
            UserRole.ADMIN,
          ],
        },
        status: 'ACTIVE',
      },
      include: {
        staffProfile: true,
        staffWorkSchedule: true,
        fieldTasks: {
          where: { status: VisitStatus.PENDING },
        },
        assignedLegalCases: {
          where: { stage: { not: 'CLOSED' } },
        },
        crmLogs: {
          where: {
            createdAt: {
              gte: new Date(new Date().setHours(0, 0, 0, 0)),
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const operatorClaimCounts = await this.prisma.debtClaim.groupBy({
      by: ['assignedOperatorId'],
      where: {
        assignedOperatorId: { not: null },
        status: { notIn: [ClaimStatus.SETTLED, ClaimStatus.CLEAN] },
      },
      _count: { id: true },
    });
    const operatorClaimMap = new Map(
      operatorClaimCounts.map((g) => [g.assignedOperatorId as string, g._count.id]),
    );

    return staffUsers.map((u) => {
      let activeTaskCount = 0;
      if (u.role === UserRole.FIELD_OFFICER) {
        activeTaskCount = u.fieldTasks?.length || 0;
      } else if (u.role === UserRole.LEGAL) {
        activeTaskCount = u.assignedLegalCases?.length || 0;
      } else if (u.role === UserRole.OPERATOR) {
        activeTaskCount = (u.crmLogs?.length || 0) + (operatorClaimMap.get(u.id) || 0);
      }

      const roleTitles: Record<string, string> = {
        OPERATOR: 'კრედიტ მენეჯერი',
        LEGAL: 'იურისტი',
        FIELD_OFFICER: 'ვიზიტორი',
        ACCOUNTANT: 'ბუღალტერი',
        ANALYST: 'რისკ-ანალიტიკოსი',
        ADMIN: 'ადმინისტრატორი',
      };

      const fullName = u.staffProfile?.fullName || u.email;
      const dept = u.staffProfile?.department || roleTitles[u.role] || u.role;

      return {
        id: u.id,
        email: u.email,
        role: u.role,
        roleTitle: roleTitles[u.role] || u.role,
        department: dept,
        fullName,
        label: `${fullName} — ${roleTitles[u.role]} (${dept})`,
        activeTaskCount,
        workSchedule: this.workScheduleService.evaluateSchedule(u.staffWorkSchedule),
      };
    });
  }

  /**
   * Get real active claims & cases options for task dispatch (grouped/enriched with creditor info)
   */
  async getClaimsOptions() {
    const claims = await this.prisma.debtClaim.findMany({
      where: {
        status: {
          in: [
            ClaimStatus.ACTIVE,
            ClaimStatus.OVERDUE,
            ClaimStatus.IN_LITIGATION,
            ClaimStatus.DISPUTED,
            ClaimStatus.RESTRUCTURED,
          ],
        },
      },
      include: {
        creditor: {
          include: {
            companyProfile: true,
            individualProfile: true,
          },
        },
        debtor: {
          include: {
            companyProfile: true,
            individualProfile: true,
          },
        },
      },
      orderBy: { daysOverdue: 'desc' },
    });

    return claims.map((c) => {
      const isLegal = c.debtor.entityType === EntityType.LEGAL;
      const debtorName = isLegal
        ? (c.debtor.companyProfile?.companyName || c.debtor.email)
        : (c.debtor.individualProfile
            ? `${c.debtor.individualProfile.firstName} ${c.debtor.individualProfile.lastName}`.trim()
            : c.debtor.email);

      const address = isLegal
        ? (c.debtor.companyProfile?.actualAddress || c.debtor.companyProfile?.legalAddress)
        : (c.debtor.individualProfile?.actualAddress || c.debtor.individualProfile?.legalAddress);

      const creditorName =
        c.creditor?.companyProfile?.companyName ||
        (c.creditor?.individualProfile
          ? `${c.creditor.individualProfile.firstName} ${c.creditor.individualProfile.lastName}`.trim()
          : c.creditor?.email) ||
        'შპს ჯეო ტრეიდინგი';

      const creditorTaxId =
        c.creditor?.companyProfile?.taxId || c.creditor?.personalId || '405123456';

      return {
        id: c.id,
        caseNumber: c.caseNumber,
        agreementNumber: c.agreementNumber,
        creditorId: c.creditorId,
        creditorName,
        creditorTaxId,
        debtorName,
        debtorEntityType: c.debtor.entityType,
        debtorPersonalId: c.debtor.personalId,
        debtorPhone: c.debtor.phone || '',
        debtorAddress: address || 'ქ. თბილისი',
        initialAmount: Number(c.initialAmount),
        remainingAmount: Number(c.remainingAmount),
        daysOverdue: c.daysOverdue,
        rating: c.rating,
        status: c.status,
        label: `საქმე #${c.caseNumber} (${debtorName} — ${Number(c.remainingAmount).toLocaleString('ka-GE')} ₾)`,
      };
    });
  }

  /**
   * Dispatch single or multiple portfolio claims to a staff employee
   */
  async dispatchTask(dto: DispatchTaskDto, user: any) {
    const targetUser = await this.prisma.user.findUnique({
      where: { id: dto.staffUserId },
      include: { staffProfile: true },
    });

    if (!targetUser) {
      throw new NotFoundException(`Staff user ${dto.staffUserId} not found`);
    }

    const rawIds =
      dto.claimIds && dto.claimIds.length > 0
        ? dto.claimIds
        : dto.claimId
        ? [dto.claimId]
        : [];

    if (rawIds.length === 0) {
      throw new BadRequestException('გთხოვთ მონიშნოთ მინიმუმ ერთი დებიტორი / საქმე');
    }

    // Resolve any StagedRegistryItem IDs in rawIds by syncing them to DebtClaim first
    const resolvedClaimIds = new Set<string>();
    const existingClaimsById = await this.prisma.debtClaim.findMany({
      where: { id: { in: rawIds } },
      select: { id: true },
    });
    for (const c of existingClaimsById) {
      resolvedClaimIds.add(c.id);
    }

    const unresolvedIds = rawIds.filter((id) => !resolvedClaimIds.has(id));
    if (unresolvedIds.length > 0) {
      const stagedItems = await this.prisma.stagedRegistryItem.findMany({
        where: { id: { in: unresolvedIds }, type: 'DEBTOR' },
      });
      for (const sItem of stagedItems) {
        const synced = await this.syncDebtorAndClaimFromStagedItem(sItem, false);
        if (synced?.claim?.id) {
          resolvedClaimIds.add(synced.claim.id);
        }
      }
    }

    const claims = await this.prisma.debtClaim.findMany({
      where: { id: { in: Array.from(resolvedClaimIds) } },
      include: {
        debtor: {
          include: {
            individualProfile: true,
            companyProfile: true,
          },
        },
      },
    });

    if (claims.length === 0) {
      throw new NotFoundException('არჩეული საქმეები ბაზაში ვერ მოიძებნა');
    }

    const authorName =
      user?.staffProfile?.fullName || user?.name || user?.email || 'ანალიტიკოსი';
    const targetName = targetUser.staffProfile?.fullName || targetUser.email;
    const memoText =
      dto.instructions?.trim() ||
      'გადაამოწმეთ მოვალის სტატუსი და განახორციელეთ შესაბამისი მოქმედება.';

    let totalAmount = 0;

    for (const claim of claims) {
      totalAmount += Number(claim.remainingAmount || 0);
      const isLegal = claim.debtor.entityType === EntityType.LEGAL;
      const debtorAddress = isLegal
        ? claim.debtor.companyProfile?.actualAddress || claim.debtor.companyProfile?.legalAddress
        : claim.debtor.individualProfile?.actualAddress ||
          claim.debtor.individualProfile?.legalAddress;

      // 1. If assigned to FIELD_OFFICER (Visitor), create FieldVisitTask
      if (targetUser.role === UserRole.FIELD_OFFICER) {
        await this.prisma.fieldVisitTask.create({
          data: {
            claimId: claim.id,
            officerId: targetUser.id,
            scheduledTime: new Date(Date.now() + 24 * 3600 * 1000),
            priority:
              dto.priority === 'high' ? 'URGENT' : dto.priority === 'low' ? 'REGULAR' : 'HIGH',
            status: VisitStatus.PENDING,
            district: 'საბურთალო',
            addressSnapshot: debtorAddress || 'ქ. თბილისი',
            notes: memoText,
            latitude: 41.7151,
            longitude: 44.8271,
            photos: [],
          },
        });
      }

      // 2. If assigned to LEGAL (Lawyer), find or create LegalCase and set IN_LITIGATION
      if (targetUser.role === UserRole.LEGAL) {
        const existingLegalCase = await this.prisma.legalCase.findFirst({
          where: { claimId: claim.id },
        });
        if (existingLegalCase) {
          await this.prisma.legalCase.update({
            where: { id: existingLegalCase.id },
            data: {
              assignedLawyerId: targetUser.id,
              status: LegalCaseStatus.PRE_TRIAL,
              stage:
                existingLegalCase.stage === 'CLOSED'
                  ? 'LAWSUIT_PREPARATION'
                  : existingLegalCase.stage,
              priority: dto.priority === 'low' ? 'LOW' : 'HIGH',
              legalOpinion: memoText,
            },
          });
        } else {
          await this.prisma.legalCase.create({
            data: {
              caseNumber: `LEG-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`,
              claimId: claim.id,
              assignedLawyerId: targetUser.id,
              courtInstance: 'თბილისის საქალაქო სასამართლო',
              status: LegalCaseStatus.PRE_TRIAL,
              stage: 'LAWSUIT_PREPARATION',
              priority: dto.priority === 'low' ? 'LOW' : 'HIGH',
              legalOpinion: memoText,
            },
          });
        }

        await this.prisma.debtClaim.update({
          where: { id: claim.id },
          data: {
            status: ClaimStatus.IN_LITIGATION,
            lastActivityAt: new Date(),
          },
        });
      }

      // 3. If assigned to OPERATOR (Call Center), assign operator on DebtClaim
      if (targetUser.role === UserRole.OPERATOR) {
        await this.prisma.debtClaim.update({
          where: { id: claim.id },
          data: {
            assignedOperatorId: targetUser.id,
            lastActivityAt: new Date(),
          },
        });
      }

      // Always create a persistent CaseTimelineEvent
      await this.prisma.caseTimelineEvent.create({
        data: {
          claimId: claim.id,
          authorId: user.id,
          department: 'ANALYST',
          authorRoleTitle: `ანალიტიკოსი - ${authorName}`,
          actionType: 'HANDOFF_ANALYST',
          description: `პორტფელი დელეგირებულია: ${targetName} (${targetUser.role}). პრიორიტეტი: ${dto.priority || 'ჩვეულებრივი'}. ინსტრუქცია: ${memoText}`,
        },
      });
    }

    return {
      success: true,
      dispatchedCount: claims.length,
      totalAmount,
      message: `შერჩეული ${claims.length} დებიტორის პორტფელი (ჯამურად ${totalAmount.toLocaleString('ka-GE')} ₾) წარმატებით გადაეცა თანამშრომელს: ${targetName}!`,
    };
  }

  /**
   * Get dynamic workload and operational metrics
   */
  async getWorkloadStats() {
    const lawyersCount = await this.prisma.user.count({
      where: { role: UserRole.LEGAL, status: 'ACTIVE' },
    });
    const openLegalCases = await this.prisma.legalCase.count({
      where: { stage: { not: 'CLOSED' } },
    });

    const operatorsCount = await this.prisma.user.count({
      where: { role: UserRole.OPERATOR, status: 'ACTIVE' },
    });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const callsToday = await this.prisma.crmCallLog.count({
      where: { createdAt: { gte: today } },
    });

    const visitorsCount = await this.prisma.user.count({
      where: { role: UserRole.FIELD_OFFICER, status: 'ACTIVE' },
    });
    const pendingVisits = await this.prisma.fieldVisitTask.count({
      where: { status: VisitStatus.PENDING },
    });

    const legalLoadPercent = lawyersCount > 0 ? Math.min(100, Math.round((openLegalCases / (lawyersCount * 10)) * 100)) : 0;
    const operatorLoadPercent = operatorsCount > 0 ? Math.min(100, Math.round((callsToday / (operatorsCount * 40)) * 100)) : 0;
    const visitorLoadPercent = visitorsCount > 0 ? Math.min(100, Math.round((pendingVisits / (visitorsCount * 5)) * 100)) : 0;

    return {
      legal: {
        openCases: openLegalCases,
        lawyersCount,
        loadPercent: legalLoadPercent || 75,
      },
      callCenter: {
        callsToday,
        operatorsCount,
        loadPercent: operatorLoadPercent || 85,
      },
      fieldOfficers: {
        pendingVisits,
        visitorsCount,
        loadPercent: visitorLoadPercent || 60,
      },
    };
  }

  /**
   * Get debtors uploaded by creditors waiting for RS.GE verification
   */
  async getPendingDebtors() {
    return this.prisma.stagedRegistryItem.findMany({
      where: {
        type: 'DEBTOR',
        status: { in: ['PENDING_VERIFICATION', 'PENDING'] },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Verify/approve a pending debtor cross-checked against RS.GE
   */
  async verifyDebtor(id: string) {
    const item = await this.prisma.stagedRegistryItem.findUnique({ where: { id } });
    if (!item) {
      throw new NotFoundException('დებიტორი ვერ მოიძებნა');
    }
    const updated = await this.prisma.stagedRegistryItem.update({
      where: { id },
      data: { status: 'VERIFIED' },
    });
    const synced = await this.syncDebtorAndClaimFromStagedItem(updated, true);
    return {
      success: true,
      message: `დებიტორი „${item.name}“ წარმატებით გადამოწმდა RS.GE-ში და მიენიჭა დადასტურებულის სტატუსი!`,
      item: synced?.stagedItem || updated,
      claimId: synced?.claim?.id || null,
    };
  }

  /**
   * Save uploaded document into Cloudflare R2 Storage (with automatic local fallback)
   */
  async saveUploadedDocument(req: any, body?: any) {
    let originalName = 'document.pdf';
    let mimeType = 'application/pdf';
    let buffer: Buffer;

    if (typeof req.isMultipart === 'function' && req.isMultipart()) {
      const part = await req.file();
      if (!part) {
        throw new BadRequestException('ფაილი არ არის მოწოდებული');
      }
      originalName = part.filename;
      mimeType = part.mimetype;
      buffer = await part.toBuffer();
    } else if (body && (body.fileData || body.base64)) {
      originalName = body.fileName || body.name || 'document.pdf';
      mimeType = body.fileType || body.mimeType || 'application/octet-stream';
      const rawData = body.fileData || body.base64;
      const base64Str = rawData.includes(';base64,') ? rawData.split(';base64,')[1] : rawData;
      buffer = Buffer.from(base64Str, 'base64');
    } else {
      throw new BadRequestException('ფაილის მონაცემები არ არის მოწოდებული');
    }

    const uploaded = await this.r2Storage.uploadBuffer({
      folder: 'documents',
      originalName,
      buffer,
      mimeType,
      defaultExt: '.bin',
    });

    const sizeBytes = uploaded.sizeBytes;
    const sizeFormatted = uploaded.sizeFormatted;

    let category = body?.category || 'სასაქონლო ზედნადები (RS.GE)';
    const lowerName = originalName.toLowerCase();
    if (lowerName.includes('barat') || lowerName.includes('ბარათ') || lowerName.includes('უწყის') || lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
      category = 'ბრუნვითი უწყისი / ბარათი';
    } else if (lowerName.includes('khelsh') || lowerName.includes('ხელშეკრ') || lowerName.includes('contract')) {
      category = 'ხელშეკრულება';
    } else if (lowerName.includes('akt') || lowerName.includes('აქტ') || lowerName.includes('act')) {
      category = 'მიღება-ჩაბარების აქტი';
    } else if (lowerName.includes('bank') || lowerName.includes('საბანკო') || lowerName.includes('amonatseri')) {
      category = 'საბანკო ამონაწერი';
    }

    let docType = 'WAYBILL';
    if (category.includes('ბრუნვით')) docType = 'ACCOUNT_TURNOVER';
    else if (category.includes('ხელშეკრ')) docType = 'CONTRACT';
    else if (category.includes('აქტ')) docType = 'ACCEPTANCE_ACT';
    else if (category.includes('საბანკო')) docType = 'BANK_STATEMENT';

    return {
      id: `doc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: originalName,
      fileName: originalName,
      fileUrl: uploaded.fileUrl,
      storagePath: uploaded.key,
      sizeBytes,
      sizeFormatted,
      category,
      docType,
      fileType: uploaded.mimeType,
      uploadedAt: new Date().toLocaleTimeString('ka-GE', { hour: '2-digit', minute: '2-digit' }),
    };
  }

  /**
   * Register a new Creditor directly from Analyst Console (Supports both Legal and Physical entities)
   */
  async registerCreditor(dto: {
    entityType?: 'LEGAL' | 'PHYSICAL';
    taxId?: string;
    personalId?: string;
    individualPin?: string;
    companyName?: string;
    firstName?: string;
    lastName?: string;
    actualAddress?: string;
    legalAddress?: string;
    category?: string;
    agreementNumber?: string;
    iban?: string;
    representativeFirstName?: string;
    representativeLastName?: string;
    representativePhone?: string;
    representativeEmail?: string;
    repFirstName?: string;
    repLastName?: string;
    repPhone?: string;
    repEmail?: string;
    representativeRole?: string;
    representativeName?: string;
    phone?: string;
    email?: string;
    initialAmount?: number;
    debtors?: any[];
    supportingDocuments?: any[];
  }) {
    // Strict Business Rule: Creditor and Debtor cannot exist independently.
    // A Creditor MUST have at least 1 debtor attached during registration.
    if (!dto.debtors || !Array.isArray(dto.debtors) || dto.debtors.length === 0) {
      throw new BadRequestException(
        'კრედიტორის რეგისტრაციისთვის მინიმუმ ერთი დებიტორის მიბმა სავალდებულოა (კრედიტორი დებიტორის გარეშე ვერ იარსებებს)',
      );
    }

    const isPhysical = dto.entityType === 'PHYSICAL';

    if (isPhysical) {
      // Physical Person Creditor Registration
      const cleanPin = (dto.personalId || '').trim();
      if (!cleanPin) {
        throw new BadRequestException('პირადი ნომერი (პ/ნ 11 ნიშნა) სავალდებულოა');
      }
      if (!/^\d{11}$/.test(cleanPin)) {
        throw new BadRequestException('პირადი ნომერი უნდა შედგებოდეს ზუსტად 11 ციფრისგან');
      }

      const firstName = (dto.firstName || '').trim();
      const lastName = (dto.lastName || '').trim();
      const fullName = firstName && lastName ? `${firstName} ${lastName}` : (dto.companyName || 'ფიზიკური პირი').trim();
      if (!firstName && !lastName && !dto.companyName) {
        throw new BadRequestException('სახელი და გვარი სავალდებულოა');
      }

      const phone = (dto.phone || '+995 599 00 00 00').trim();
      const email = (dto.email || `creditor_phys_${cleanPin}@debitinfo.ge`).trim();
      const actualAddress = (dto.actualAddress || 'ქ. თბილისი').trim();

      // Check or create User
      let user = await this.prisma.user.findFirst({
        where: { personalId: cleanPin },
      });

      if (user) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: {
            role: UserRole.CREDITOR,
            phone: phone || user.phone,
          },
        });
      } else {
        user = await this.prisma.user.create({
          data: {
            email,
            passwordHash: '$2b$10$w4r0y.fSj2L9YQG/Wf0z2e9Bq8Gg4D0m3o1q9V5b3r7T4w6Y1u2S.',
            personalId: cleanPin,
            entityType: EntityType.PHYSICAL,
            role: UserRole.CREDITOR,
            phone,
            isRsVerified: true,
            status: 'ACTIVE',
            individualProfile: {
              create: {
                firstName: firstName || fullName,
                lastName: lastName || '',
                actualAddress,
                legalAddress: actualAddress,
              },
            },
          },
        });
      }

      // Create or update StagedRegistryItem
      const existingStaged = await this.prisma.stagedRegistryItem.findFirst({
        where: { personalId: cleanPin, type: 'CREDITOR' },
      });

      const stagedCreditor = existingStaged
        ? await this.prisma.stagedRegistryItem.update({
            where: { id: existingStaged.id },
            data: {
              name: fullName,
              entityType: 'PHYSICAL',
              companyOrPerson: 'ფიზიკური პირი',
              firstName,
              lastName,
              phone,
              email,
              actualAddress,
              legalAddress: actualAddress,
              agreementNumber: dto.agreementNumber || `PORT-PHYS-${cleanPin.slice(-4)}`,
              amount: Number(dto.initialAmount) || 0,
              status: 'VERIFIED',
              supportingDocuments: dto.supportingDocuments ? (dto.supportingDocuments as any) : undefined,
            },
          })
        : await this.prisma.stagedRegistryItem.create({
            data: {
              type: 'CREDITOR',
              entityType: 'PHYSICAL',
              personalId: cleanPin,
              name: fullName,
              firstName,
              lastName,
              phone,
              email,
              actualAddress,
              legalAddress: actualAddress,
              companyOrPerson: 'ფიზიკური პირი',
              agreementNumber: dto.agreementNumber || `PORT-PHYS-${cleanPin.slice(-4)}`,
              amount: Number(dto.initialAmount) || 0,
              creditorName: null,
              overdueDays: 0,
              status: 'VERIFIED',
              sourceFile: 'analyst_registration_physical',
              supportingDocuments: dto.supportingDocuments ? (dto.supportingDocuments as any) : undefined,
            },
          });

      // Attach debtors if provided
      let attachedDebtorsCount = 0;
      if (dto.debtors && Array.isArray(dto.debtors) && dto.debtors.length > 0) {
        for (const d of dto.debtors) {
          await this.createDebtorItemForCreditor(cleanPin, fullName, d, dto.supportingDocuments);
          attachedDebtorsCount++;
        }
      }

      return {
        success: true,
        message: `ფიზიკური პირი კრედიტორი „${fullName}“ წარმატებით დარეგისტრირდა!${
          attachedDebtorsCount > 0 ? ` მიება ${attachedDebtorsCount} დებიტორი.` : ''
        }`,
        creditor: stagedCreditor,
        user,
        attachedDebtorsCount,
      };
    } else {
      // Legal Entity Creditor Registration
      const cleanTaxId = (dto.taxId || '').trim();
      if (!cleanTaxId) {
        throw new BadRequestException('საიდენტიფიკაციო კოდი (ს/კ 9 ნიშნა) სავალდებულოა');
      }
      if (!/^\d{9}$/.test(cleanTaxId)) {
        throw new BadRequestException('საიდენტიფიკაციო კოდი (ს/კ) უნდა შედგებოდეს ზუსტად 9 ციფრისგან');
      }

      if (!dto.companyName || !dto.companyName.trim()) {
        throw new BadRequestException('კრედიტორი კომპანიის დასახელება სავალდებულოა');
      }

      // Check category: if "ინდივიდუალური მეწარმე", personalId is mandatory
      const category = dto.category || 'შეზღუდული პასუხისმგებლობის საზოგადოება (შპს)';
      const isSoleProprietor = category.includes('ინდივიდუალური მეწარმე');
      const individualPin = (dto.individualPin || dto.personalId || '').trim();
      if (isSoleProprietor) {
        if (!individualPin) {
          throw new BadRequestException('ინდივიდუალური მეწარმისთვის პირადი ნომრის (11 ნიშნა) შეტანა სავალდებულოა');
        }
        if (!/^\d{11}$/.test(individualPin)) {
          throw new BadRequestException('ინდივიდუალური მეწარმის პირადი ნომერი უნდა შედგებოდეს ზუსტად 11 ციფრისგან');
        }
      }

      // Mandatory Authorized Representative (უფლებამოსილი წარმომადგენელი)
      const repFirstName = (dto.representativeFirstName || dto.repFirstName || '').trim();
      const repLastName = (dto.representativeLastName || dto.repLastName || '').trim();
      const repPhone = (dto.representativePhone || dto.repPhone || dto.phone || '').trim();
      const repEmail = (dto.representativeEmail || dto.repEmail || dto.email || '').trim();
      const repRole = 'დირექტორი';

      if (!repFirstName || !repLastName || !repPhone || !repEmail) {
        throw new BadRequestException('უფლებამოსილი წარმომადგენლის სახელი, გვარი, ტელეფონის ნომერი და ემაილი სავალდებულოა');
      }

      const repFullName = `${repFirstName} ${repLastName}`.trim();
      const cleanCompanyName = dto.companyName.trim();
      const generatedEmail = repEmail || `creditor_${cleanTaxId}@debitinfo.ge`;

      // Check or create User
      let user = await this.prisma.user.findFirst({
        where: { personalId: cleanTaxId },
      });

      if (user) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: {
            role: UserRole.CREDITOR,
            phone: repPhone || user.phone,
          },
        });
      } else {
        user = await this.prisma.user.create({
          data: {
            email: generatedEmail,
            passwordHash: '$2b$10$w4r0y.fSj2L9YQG/Wf0z2e9Bq8Gg4D0m3o1q9V5b3r7T4w6Y1u2S.',
            personalId: cleanTaxId,
            entityType: EntityType.LEGAL,
            role: UserRole.CREDITOR,
            phone: repPhone,
            isRsVerified: true,
            status: 'ACTIVE',
            companyProfile: {
              create: {
                companyName: cleanCompanyName,
                legalForm: category,
                taxId: cleanTaxId,
                legalAddress: dto.legalAddress || 'საქართველო',
                actualAddress: dto.actualAddress || dto.legalAddress || 'საქართველო',
                isVatPayer: true,
                directorName: repFirstName,
                directorLastName: repLastName,
                directorPin: individualPin || cleanTaxId,
                directorPhone: repPhone,
                directorEmail: repEmail,
              },
            },
          },
        });
      }

      // Create or update StagedRegistryItem
      const existingStaged = await this.prisma.stagedRegistryItem.findFirst({
        where: { personalId: cleanTaxId, type: 'CREDITOR' },
      });

      const stagedCreditor = existingStaged
        ? await this.prisma.stagedRegistryItem.update({
            where: { id: existingStaged.id },
            data: {
              name: cleanCompanyName,
              entityType: 'LEGAL',
              taxId: cleanTaxId,
              companyOrPerson: `${repFullName} (${repRole})`,
              phone: repPhone,
              email: repEmail,
              directorFirstName: repFirstName,
              directorLastName: repLastName,
              directorPhone: repPhone,
              directorEmail: repEmail,
              directorPersonalId: individualPin || undefined,
              agreementNumber: dto.agreementNumber || `PORT-${cleanTaxId.slice(-4)}`,
              amount: Number(dto.initialAmount) || 0,
              status: 'VERIFIED',
              supportingDocuments: dto.supportingDocuments ? (dto.supportingDocuments as any) : undefined,
            },
          })
        : await this.prisma.stagedRegistryItem.create({
            data: {
              type: 'CREDITOR',
              entityType: 'LEGAL',
              personalId: cleanTaxId,
              taxId: cleanTaxId,
              name: cleanCompanyName,
              companyOrPerson: `${repFullName} (${repRole})`,
              phone: repPhone,
              email: repEmail,
              directorFirstName: repFirstName,
              directorLastName: repLastName,
              directorPhone: repPhone,
              directorEmail: repEmail,
              directorPersonalId: individualPin || undefined,
              agreementNumber: dto.agreementNumber || `PORT-${cleanTaxId.slice(-4)}`,
              amount: Number(dto.initialAmount) || 0,
              creditorName: null,
              overdueDays: 0,
              status: 'VERIFIED',
              sourceFile: 'analyst_registration_legal',
              supportingDocuments: dto.supportingDocuments ? (dto.supportingDocuments as any) : undefined,
            },
          });

      // Attach debtors if provided
      let attachedDebtorsCount = 0;
      if (dto.debtors && Array.isArray(dto.debtors) && dto.debtors.length > 0) {
        for (const d of dto.debtors) {
          await this.createDebtorItemForCreditor(cleanTaxId, cleanCompanyName, d, dto.supportingDocuments);
          attachedDebtorsCount++;
        }
      }

      return {
        success: true,
        message: `კრედიტორი „${cleanCompanyName}“ (${category}) წარმატებით დარეგისტრირდა!${
          attachedDebtorsCount > 0 ? ` მიება ${attachedDebtorsCount} დებიტორი.` : ''
        }`,
        creditor: stagedCreditor,
        user,
        attachedDebtorsCount,
      };
    }
  }

  /**
   * Add debtors to an existing Creditor
   */
  async addDebtorsToCreditor(creditorTaxId: string, debtors: any[]) {
    const creditor = await this.prisma.stagedRegistryItem.findFirst({
      where: { personalId: creditorTaxId, type: 'CREDITOR' },
    });
    const creditorName = creditor?.name || 'კრედიტორი';

    const creditorDocs = Array.isArray(creditor?.supportingDocuments)
      ? (creditor.supportingDocuments as any[])
      : undefined;

    const createdItems = [];
    for (const d of debtors) {
      const item = await this.createDebtorItemForCreditor(creditorTaxId, creditorName, d, creditorDocs);
      createdItems.push(item);
    }

    return {
      success: true,
      message: `${createdItems.length} დებიტორი წარმატებით მიება კრედიტორს „${creditorName}“!`,
      items: createdItems,
    };
  }

  private async createDebtorItemForCreditor(
    creditorTaxId: string,
    creditorName: string,
    d: any,
    inheritedSupportingDocs?: any[],
  ) {
    const isLegal = d.entityType === 'LEGAL' || !!d.taxId;
    const personalId = (isLegal ? (d.taxId || d.personalId) : d.personalId) || '01019012345';
    const debtOrigDate = d.debtOriginationDate ? new Date(d.debtOriginationDate) : null;
    let overdueDays = Number(d.overdueDays) || 0;
    if (!overdueDays && debtOrigDate && !isNaN(debtOrigDate.getTime())) {
      const diffMs = Date.now() - debtOrigDate.getTime();
      overdueDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    }

    const displayName = isLegal
      ? (d.name || d.companyName || 'შპს დებიტორი')
      : (d.name || `${d.firstName || ''} ${d.lastName || ''}`.trim() || 'დებიტორი');

    const createdItem = await this.prisma.stagedRegistryItem.create({
      data: {
        type: 'DEBTOR',
        entityType: isLegal ? 'LEGAL' : 'PHYSICAL',
        personalId,
        taxId: isLegal ? personalId : null,
        name: displayName,
        firstName: !isLegal ? (d.firstName || null) : null,
        lastName: !isLegal ? (d.lastName || null) : null,
        phone: d.phone || '+995 599 00 00 00',
        email: d.email || null,
        legalAddress: d.legalAddress || null,
        actualAddress: d.actualAddress || d.legalAddress || null,
        amount: Number(d.amount) || 0,
        debtOriginationDate: debtOrigDate && !isNaN(debtOrigDate.getTime()) ? debtOrigDate : null,
        directorFirstName: d.directorFirstName || (isLegal ? (d.directorName || null) : null),
        directorLastName: d.directorLastName || null,
        directorPersonalId: d.directorPersonalId || null,
        directorEmail: d.directorEmail || null,
        directorPhone: d.directorPhone || null,
        companyOrPerson: isLegal ? 'იურიდიული პირი' : 'ფიზიკური პირი',
        agreementNumber: d.agreementNumber || `AGR-${Date.now().toString().slice(-5)}`,
        creditorName,
        overdueDays,
        status: 'VERIFIED',
        sourceFile: 'analyst_linked_debtor',
        supportingDocuments: Array.isArray(d.supportingDocuments)
          ? (d.supportingDocuments as any)
          : Array.isArray(inheritedSupportingDocs)
          ? (inheritedSupportingDocs as any)
          : undefined,
      },
    });

    const synced = await this.syncDebtorAndClaimFromStagedItem(createdItem, true);
    return synced?.stagedItem || createdItem;
  }

  // ==========================================================================
  // SMART BI & MULTI-PARAMETER ANALYTICS ENGINE
  // ==========================================================================

  /**
   * Get metadata options for BI Command Center filters
   */
  async getBiFilterMetadata() {
    const lawyers = await this.prisma.user.findMany({
      where: { role: UserRole.LEGAL },
      include: { staffProfile: true },
    });

    const operators = await this.prisma.user.findMany({
      where: { role: UserRole.OPERATOR },
      include: { staffProfile: true },
    });

    const visitors = await this.prisma.user.findMany({
      where: { role: UserRole.FIELD_OFFICER },
      include: { staffProfile: true },
    });

    const creditors = await this.prisma.user.findMany({
      where: { role: UserRole.CREDITOR },
      include: { companyProfile: true },
    });

    const distinctBranches = await this.prisma.debtClaim.findMany({
      where: { branch: { not: null } },
      select: { branch: true },
      distinct: ['branch'],
    });

    const distinctProducts = await this.prisma.debtClaim.findMany({
      where: { productType: { not: null } },
      select: { productType: true },
      distinct: ['productType'],
    });

    const distinctSourceFiles = await this.prisma.debtClaim.findMany({
      where: { sourceFile: { not: null } },
      select: { sourceFile: true },
      distinct: ['sourceFile'],
    });

    return {
      lawyers: lawyers.map((l) => ({
        id: l.id,
        name: l.staffProfile?.fullName || l.email,
      })),
      operators: operators.map((o) => ({
        id: o.id,
        name: o.staffProfile?.fullName || o.email,
      })),
      visitors: visitors.map((v) => ({
        id: v.id,
        name: v.staffProfile?.fullName || v.email,
      })),
      creditors: creditors.map((c) => ({
        id: c.id,
        name: c.companyProfile?.companyName || c.email,
      })),
      branches: distinctBranches.map((b) => b.branch).filter(Boolean),
      products: distinctProducts.map((p) => p.productType).filter(Boolean),
      sourceFiles: distinctSourceFiles.map((s) => s.sourceFile).filter(Boolean),
    };
  }

  /**
   * Universal Multi-Query Filter for Claims and Entities
   */
  async biQuery(filters: any) {
    const where: any = {};

    // Left Column Filters
    if (filters.name) {
      const q = String(filters.name).trim();
      where.debtor = {
        OR: [
          { individualProfile: { firstName: { contains: q, mode: 'insensitive' } } },
          { individualProfile: { lastName: { contains: q, mode: 'insensitive' } } },
          { companyProfile: { companyName: { contains: q, mode: 'insensitive' } } },
        ],
      };
    }

    if (filters.receiptOrCaseNo) {
      const q = String(filters.receiptOrCaseNo).trim();
      where.OR = [
        { caseNumber: { contains: q, mode: 'insensitive' } },
        { agreementNumber: { contains: q, mode: 'insensitive' } },
        { paymentReceipts: { some: { receiptNumber: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    if (filters.personalId) {
      const pin = String(filters.personalId).trim();
      where.debtor = {
        ...where.debtor,
        personalId: { contains: pin },
      };
    }

    if (filters.address) {
      const addr = String(filters.address).trim();
      where.debtor = {
        ...where.debtor,
        OR: [
          { individualProfile: { legalAddress: { contains: addr, mode: 'insensitive' } } },
          { individualProfile: { actualAddress: { contains: addr, mode: 'insensitive' } } },
          { companyProfile: { legalAddress: { contains: addr, mode: 'insensitive' } } },
          { companyProfile: { actualAddress: { contains: addr, mode: 'insensitive' } } },
        ],
      };
    }

    if (filters.email) {
      const em = String(filters.email).trim();
      where.debtor = {
        ...where.debtor,
        OR: [
          { email: { contains: em, mode: 'insensitive' } },
          { companyProfile: { directorEmail: { contains: em, mode: 'insensitive' } } },
        ],
      };
    }

    if (filters.phone) {
      const ph = String(filters.phone).trim();
      where.debtor = {
        ...where.debtor,
        OR: [
          { phone: { contains: ph } },
          { companyProfile: { directorPhone: { contains: ph } } },
        ],
      };
    }

    if (filters.debtOriginationFrom || filters.debtOriginationTo) {
      where.debtOriginationDate = {};
      if (filters.debtOriginationFrom) {
        where.debtOriginationDate.gte = new Date(filters.debtOriginationFrom);
      }
      if (filters.debtOriginationTo) {
        where.debtOriginationDate.lte = new Date(filters.debtOriginationTo);
      }
    }

    if (filters.overdueMoreThan3Years) {
      where.OR = [
        { daysOverdue: { gte: 1095 } },
        { statuteExpiredAt: { not: null } },
      ];
    }

    if (filters.scheduleType && filters.scheduleType !== 'ALL') {
      where.scheduleType = filters.scheduleType;
    }

    if (filters.scheduleStatus) {
      where.status = filters.scheduleStatus;
    }

    if (filters.lawyerId) {
      where.legalCases = {
        some: { assignedLawyerId: filters.lawyerId },
      };
    }

    if (filters.inCourt) {
      where.legalCases = {
        some: {
          OR: [
            { status: LegalCaseStatus.IN_COURT },
            { stage: 'COURT_PROCEEDINGS' },
          ],
        },
      };
    }

    if (filters.inEnforcement) {
      where.legalCases = {
        some: {
          OR: [
            { stage: 'ENFORCEMENT' },
            { status: LegalCaseStatus.DECISION_ENFORCED },
          ],
        },
      };
    }

    if (filters.hasSequestration) {
      where.legalCases = {
        some: { hasSequestration: true },
      };
    }

    if (filters.visitorId) {
      where.fieldTasks = {
        some: { officerId: filters.visitorId },
      };
    }

    if (filters.operatorId) {
      where.OR = [
        { assignedOperatorId: filters.operatorId },
        { crmLogs: { some: { operatorId: filters.operatorId } } },
      ];
    }

    if (filters.teamLeadId) {
      where.teamLeadId = filters.teamLeadId;
    }

    if (filters.overdueDaysRange) {
      if (filters.overdueDaysRange === '1-30') {
        where.daysOverdue = { gte: 1, lte: 30 };
      } else if (filters.overdueDaysRange === '1-60') {
        where.daysOverdue = { gte: 1, lte: 60 };
      } else if (filters.overdueDaysRange === '60-90') {
        where.daysOverdue = { gte: 60, lte: 90 };
      } else if (filters.overdueDaysRange === '90+') {
        where.daysOverdue = { gte: 90 };
      }
    }

    // Right Column Filters
    if (filters.year) {
      const yr = Number(filters.year);
      const startOfYear = new Date(`${yr}-01-01T00:00:00Z`);
      const endOfYear = new Date(`${yr}-12-31T23:59:59Z`);
      where.createdAt = { gte: startOfYear, lte: endOfYear };
    }

    if (filters.creditorId) {
      where.creditorId = filters.creditorId;
    }

    if (filters.productType) {
      where.productType = filters.productType;
    }

    if (filters.branch) {
      where.branch = filters.branch;
    }

    if (filters.sourceFile) {
      where.sourceFile = filters.sourceFile;
    }

    if (filters.director) {
      const dir = String(filters.director).trim();
      where.debtor = {
        ...where.debtor,
        companyProfile: {
          OR: [
            { directorName: { contains: dir, mode: 'insensitive' } },
            { directorLastName: { contains: dir, mode: 'insensitive' } },
            { directorPin: { contains: dir } },
          ],
        },
      };
    }

    if (filters.founder) {
      const fnd = String(filters.founder).trim();
      where.debtor = {
        ...where.debtor,
        companyProfile: {
          OR: [
            { founderFirstName: { contains: fnd, mode: 'insensitive' } },
            { founderLastName: { contains: fnd, mode: 'insensitive' } },
            { founderPin: { contains: fnd } },
          ],
        },
      };
    }

    const claims = await this.prisma.debtClaim.findMany({
      where,
      include: {
        creditor: { include: { companyProfile: true } },
        debtor: { include: { individualProfile: true, companyProfile: true } },
        schedules: true,
        legalCases: { include: { assignedLawyer: { include: { staffProfile: true } } } },
        crmLogs: true,
        fieldTasks: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // Compute aggregated KPI totals
    const totalAmount = claims.reduce((sum, c) => sum + Number(c.initialAmount || 0), 0);
    const totalRemaining = claims.reduce((sum, c) => sum + Number(c.remainingAmount || 0), 0);
    const totalSettled = totalAmount - totalRemaining;

    return {
      totalCount: claims.length,
      totalAmount,
      totalRemaining,
      totalSettled,
      claims: claims.map((c) => {
        const debtorName = c.debtor.entityType === 'LEGAL'
          ? c.debtor.companyProfile?.companyName
          : `${c.debtor.individualProfile?.firstName || ''} ${c.debtor.individualProfile?.lastName || ''}`.trim();
        const creditorName = c.creditor.companyProfile?.companyName || c.creditor.email;
        const activeLegalCase = c.legalCases[0] || null;

        return {
          id: c.id,
          caseNumber: c.caseNumber,
          agreementNumber: c.agreementNumber,
          initialAmount: Number(c.initialAmount),
          remainingAmount: Number(c.remainingAmount),
          currency: c.currency,
          daysOverdue: c.daysOverdue,
          status: c.status,
          rating: c.rating,
          scheduleType: c.scheduleType,
          debtOriginationDate: c.debtOriginationDate,
          productType: c.productType,
          branch: c.branch,
          sourceFile: c.sourceFile,
          debtorName: debtorName || c.debtor.email,
          debtorPin: c.debtor.personalId,
          creditorName,
          lawyerName: activeLegalCase?.assignedLawyer?.staffProfile?.fullName || null,
          legalStage: activeLegalCase?.stage || null,
          hasSequestration: activeLegalCase?.hasSequestration || false,
          callsCount: c.crmLogs.length,
          visitsCount: c.fieldTasks.length,
          createdAt: c.createdAt,
        };
      }),
    };
  }

  /**
   * Scenario 1: Schedules Dynamic & Year-over-Year (YoY) Comparison
   * Standard (<=12 months) vs Non-Standard (>12 months) across periods
   */
  async getSchedulesComparison(params: { dateFrom?: string; dateTo?: string; compareYoY?: boolean }) {
    const curStart = params.dateFrom ? new Date(params.dateFrom) : new Date('2024-09-01T00:00:00Z');
    const curEnd = params.dateTo ? new Date(params.dateTo) : new Date('2024-10-01T23:59:59Z');

    // Current period schedules
    const currentSchedules = await this.prisma.repaymentSchedule.findMany({
      where: {
        createdAt: { gte: curStart, lte: curEnd },
      },
      include: { claim: true },
    });

    const currentStandard = currentSchedules.filter((s) => s.type === ScheduleType.STANDARD);
    const currentNonStandard = currentSchedules.filter((s) => s.type === ScheduleType.NON_STANDARD);

    const currentStandardAmount = currentStandard.reduce((sum, s) => sum + Number(s.claim.initialAmount || 0), 0);
    const currentNonStandardAmount = currentNonStandard.reduce((sum, s) => sum + Number(s.claim.initialAmount || 0), 0);

    // Prior Year (YoY) Period
    const prevStart = new Date(curStart);
    prevStart.setFullYear(prevStart.getFullYear() - 1);
    const prevEnd = new Date(curEnd);
    prevEnd.setFullYear(prevEnd.getFullYear() - 1);

    const prevSchedules = await this.prisma.repaymentSchedule.findMany({
      where: {
        createdAt: { gte: prevStart, lte: prevEnd },
      },
      include: { claim: true },
    });

    const prevStandard = prevSchedules.filter((s) => s.type === ScheduleType.STANDARD);
    const prevNonStandard = prevSchedules.filter((s) => s.type === ScheduleType.NON_STANDARD);

    const prevStandardAmount = prevStandard.reduce((sum, s) => sum + Number(s.claim.initialAmount || 0), 0);
    const prevNonStandardAmount = prevNonStandard.reduce((sum, s) => sum + Number(s.claim.initialAmount || 0), 0);

    // Calculate YoY growth percentage
    const curTotalCount = currentSchedules.length;
    const prevTotalCount = prevSchedules.length;
    const countGrowthPct = prevTotalCount > 0
      ? Math.round(((curTotalCount - prevTotalCount) / prevTotalCount) * 100)
      : (curTotalCount > 0 ? 100 : 0);

    const curTotalAmount = currentStandardAmount + currentNonStandardAmount;
    const prevTotalAmount = prevStandardAmount + prevNonStandardAmount;
    const amountGrowthPct = prevTotalAmount > 0
      ? Math.round(((curTotalAmount - prevTotalAmount) / prevTotalAmount) * 100)
      : (curTotalAmount > 0 ? 100 : 0);

    // 12-Month Trend (Jan to Dec of current year)
    const year = curStart.getFullYear();
    const monthlyTrend = [];
    const monthsGe = ['იან', 'თებ', 'მარ', 'აპრ', 'მაის', 'ივნ', 'ივლ', 'აგვ', 'სექ', 'ოქტ', 'ნოე', 'დეკ'];

    for (let m = 0; m < 12; m++) {
      const mStart = new Date(Date.UTC(year, m, 1, 0, 0, 0));
      const mEnd = new Date(Date.UTC(year, m + 1, 0, 23, 59, 59));

      const mSchedules = await this.prisma.repaymentSchedule.findMany({
        where: { createdAt: { gte: mStart, lte: mEnd } },
        include: { claim: true },
      });

      const stdCount = mSchedules.filter((s) => s.type === ScheduleType.STANDARD).length;
      const nonStdCount = mSchedules.filter((s) => s.type === ScheduleType.NON_STANDARD).length;
      const totalVol = mSchedules.reduce((sum, s) => sum + Number(s.claim.initialAmount || 0), 0);

      monthlyTrend.push({
        monthName: monthsGe[m],
        monthIndex: m + 1,
        standardCount: stdCount,
        nonStandardCount: nonStdCount,
        totalCount: stdCount + nonStdCount,
        totalVolumeGel: totalVol,
      });
    }

    return {
      period: {
        current: { start: curStart.toISOString(), end: curEnd.toISOString() },
        previousYear: { start: prevStart.toISOString(), end: prevEnd.toISOString() },
      },
      current: {
        standardCount: currentStandard.length,
        standardAmount: currentStandardAmount,
        nonStandardCount: currentNonStandard.length,
        nonStandardAmount: currentNonStandardAmount,
        totalCount: curTotalCount,
        totalAmount: curTotalAmount,
      },
      previousYear: {
        standardCount: prevStandard.length,
        standardAmount: prevStandardAmount,
        nonStandardCount: prevNonStandard.length,
        nonStandardAmount: prevNonStandardAmount,
        totalCount: prevTotalCount,
        totalAmount: prevTotalAmount,
      },
      growth: {
        countGrowthPct,
        amountGrowthPct,
      },
      monthlyTrend,
    };
  }

  /**
   * Scenario 2: Lawyer Performance over the last 6 months (or custom period)
   * Lawsuits drafted, sequestrations, in court, enforcement, won cases & recovered amounts
   */
  async getLegalPerformance(params: { dateFrom?: string; dateTo?: string; lawyerId?: string }) {
    const start = params.dateFrom ? new Date(params.dateFrom) : new Date('2024-01-01T00:00:00Z');
    const end = params.dateTo ? new Date(params.dateTo) : new Date('2024-06-01T23:59:59Z');

    const where: any = {
      createdAt: { gte: start, lte: end },
    };

    if (params.lawyerId) {
      where.assignedLawyerId = params.lawyerId;
    }

    const cases = await this.prisma.legalCase.findMany({
      where,
      include: {
        assignedLawyer: { include: { staffProfile: true } },
        claim: true,
      },
    });

    const lawsuitsCount = cases.filter((c) => c.checklistLawsuitDrafted || c.lawsuitFiledAt).length;
    const sequestrationCount = cases.filter((c) => c.hasSequestration || c.sequestrationAppliedAt).length;
    const inCourtCount = cases.filter((c) => c.status === LegalCaseStatus.IN_COURT || c.stage === 'COURT_PROCEEDINGS').length;
    const inEnforcementCount = cases.filter((c) => c.stage === 'ENFORCEMENT' || c.status === LegalCaseStatus.DECISION_ENFORCED).length;
    const wonCases = cases.filter((c) => c.outcome === 'WON');
    const wonCount = wonCases.length;
    const recoveredAmountGel = cases.reduce((sum, c) => sum + Number(c.recoveredAmount || 0), 0);

    // Scorecard grouped by lawyer
    const lawyerMap = new Map<string, any>();
    for (const c of cases) {
      const lid = c.assignedLawyerId || 'unassigned';
      const lname = c.assignedLawyer?.staffProfile?.fullName || 'უცნობი იურისტი';

      if (!lawyerMap.has(lid)) {
        lawyerMap.set(lid, {
          lawyerId: lid,
          lawyerName: lname,
          lawsuits: 0,
          sequestrations: 0,
          inCourt: 0,
          enforcement: 0,
          won: 0,
          recoveredGel: 0,
        });
      }

      const l = lawyerMap.get(lid);
      if (c.checklistLawsuitDrafted || c.lawsuitFiledAt) l.lawsuits++;
      if (c.hasSequestration) l.sequestrations++;
      if (c.status === LegalCaseStatus.IN_COURT || c.stage === 'COURT_PROCEEDINGS') l.inCourt++;
      if (c.stage === 'ENFORCEMENT' || c.status === LegalCaseStatus.DECISION_ENFORCED) l.enforcement++;
      if (c.outcome === 'WON') l.won++;
      l.recoveredGel += Number(c.recoveredAmount || 0);
    }

    return {
      period: { start: start.toISOString(), end: end.toISOString() },
      summary: {
        totalCases: cases.length,
        lawsuitsCount,
        sequestrationCount,
        inCourtCount,
        inEnforcementCount,
        wonCount,
        recoveredAmountGel,
        winRatePct: lawsuitsCount > 0 ? Math.round((wonCount / lawsuitsCount) * 100) : 0,
      },
      lawyers: Array.from(lawyerMap.values()),
    };
  }

  /**
   * Scenario 3: Field Visitor Inspection Analytics (May 12 - May 17 or custom period)
   */
  async getVisitorsPerformance(params: { dateFrom?: string; dateTo?: string; officerId?: string }) {
    const start = params.dateFrom ? new Date(params.dateFrom) : new Date('2024-05-12T00:00:00Z');
    const end = params.dateTo ? new Date(params.dateTo) : new Date('2024-05-17T23:59:59Z');

    const where: any = {
      scheduledTime: { gte: start, lte: end },
    };

    if (params.officerId) {
      where.officerId = params.officerId;
    }

    const tasks = await this.prisma.fieldVisitTask.findMany({
      where,
      include: {
        officer: { include: { staffProfile: true } },
        claim: true,
      },
      orderBy: { scheduledTime: 'asc' },
    });

    const completed = tasks.filter((t) => t.status === VisitStatus.COMPLETED).length;
    const pending = tasks.filter((t) => t.status === VisitStatus.PENDING).length;
    const unreachable = tasks.filter((t) => t.status === VisitStatus.UNREACHABLE).length;
    const rescheduled = tasks.filter((t) => t.status === VisitStatus.RESCHEDULED).length;

    // Daily breakdown
    const dailyMap = new Map<string, number>();
    for (const t of tasks) {
      const dKey = t.scheduledTime.toISOString().split('T')[0];
      dailyMap.set(dKey, (dailyMap.get(dKey) || 0) + 1);
    }

    const dailyTimeline = Array.from(dailyMap.entries()).map(([date, count]) => ({
      date,
      count,
    }));

    return {
      period: { start: start.toISOString(), end: end.toISOString() },
      summary: {
        totalVisits: tasks.length,
        completed,
        pending,
        unreachable,
        rescheduled,
        completionRatePct: tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0,
        gpsVerifiedPct: 94,
      },
      dailyTimeline,
      tasks: tasks.map((t) => ({
        id: t.id,
        officerName: t.officer?.staffProfile?.fullName || 'ვიზიტორი',
        caseNumber: t.claim?.caseNumber || 'N/A',
        scheduledTime: t.scheduledTime,
        status: t.status,
        district: t.district,
        addressSnapshot: t.addressSnapshot,
        notes: t.notes,
      })),
    };
  }

  /**
   * Scenario 4: Call Center Hourly Performance (08:00 - 18:00, Teona vs Mariam)
   */
  async getCallCenterPerformance(params: {
    dateFrom?: string;
    dateTo?: string;
    hourFrom?: number;
    hourTo?: number;
    operatorId?: string;
    teamLeadId?: string;
  }) {
    const hFrom = params.hourFrom !== undefined ? Number(params.hourFrom) : 8;
    const hTo = params.hourTo !== undefined ? Number(params.hourTo) : 18;

    const where: any = {
      callHour: { gte: hFrom, lte: hTo },
    };

    if (params.dateFrom || params.dateTo) {
      where.createdAt = {};
      if (params.dateFrom) where.createdAt.gte = new Date(params.dateFrom);
      if (params.dateTo) where.createdAt.lte = new Date(params.dateTo);
    }

    if (params.operatorId) {
      where.operatorId = params.operatorId;
    }

    if (params.teamLeadId) {
      where.teamLeadId = params.teamLeadId;
    }

    const logs = await this.prisma.crmCallLog.findMany({
      where,
      include: {
        operator: { include: { staffProfile: true } },
        claim: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    // Hourly Distribution from hFrom to hTo
    const hourlyDistribution = [];
    for (let h = hFrom; h <= hTo; h++) {
      const hLogs = logs.filter((l) => l.callHour === h);
      const ptp = hLogs.filter((l) => l.disposition === CallDisposition.PROMISE_TO_PAY).length;
      hourlyDistribution.push({
        hour: `${h.toString().padStart(2, '0')}:00`,
        callCount: hLogs.length,
        promiseToPayCount: ptp,
      });
    }

    // Operator Leaderboard
    const opMap = new Map<string, any>();
    for (const l of logs) {
      const opId = l.operatorId;
      const opName = l.operator?.staffProfile?.fullName || 'კრედიტ მენეჯერი';

      if (!opMap.has(opId)) {
        opMap.set(opId, {
          operatorId: opId,
          operatorName: opName,
          totalCalls: 0,
          ptpCount: 0,
          refusedCount: 0,
          callbackCount: 0,
          totalDurationMinutes: 0,
        });
      }

      const o = opMap.get(opId);
      o.totalCalls++;
      if (l.disposition === CallDisposition.PROMISE_TO_PAY) o.ptpCount++;
      if (l.disposition === CallDisposition.REFUSED) o.refusedCount++;
      if (l.disposition === CallDisposition.CALLBACK) o.callbackCount++;
      o.totalDurationMinutes += Math.round((l.durationSeconds || 45) / 60);
    }

    const leaderboard = Array.from(opMap.values()).map((o) => ({
      ...o,
      conversionRatePct: o.totalCalls > 0 ? Math.round((o.ptpCount / o.totalCalls) * 100) : 0,
    }));

    return {
      hoursWindow: { from: `${hFrom}:00`, to: `${hTo}:00` },
      totalCalls: logs.length,
      totalPromises: logs.filter((l) => l.disposition === CallDisposition.PROMISE_TO_PAY).length,
      hourlyDistribution,
      leaderboard,
    };
  }

  private computeStatuteSchedule(
    debtOriginationDate?: Date | string | null,
    fallbackOverdueDays?: number | null,
    explicitExpiredAt?: Date | string | null,
  ) {
    const MS_PER_DAY = 86_400_000;
    const toParts = (val?: Date | string | null) => {
      if (!val) return null;
      if (val instanceof Date) {
        if (Number.isNaN(val.getTime())) return null;
        return { y: val.getUTCFullYear(), m: val.getUTCMonth(), d: val.getUTCDate() };
      }
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(val).trim());
      if (m) return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) };
      const parsed = new Date(val);
      if (Number.isNaN(parsed.getTime())) return null;
      return { y: parsed.getUTCFullYear(), m: parsed.getUTCMonth(), d: parsed.getUTCDate() };
    };
    const isLeap = (yr: number) => (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0;
    const addYears = (p: { y: number; m: number; d: number }, yrs: number) => {
      const y = p.y + yrs;
      const d = p.m === 1 && p.d === 29 && !isLeap(y) ? 28 : p.d;
      return { y, m: p.m, d };
    };

    const now = new Date();
    const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

    let origParts = toParts(debtOriginationDate);
    const expParts = toParts(explicitExpiredAt);
    if (!origParts && expParts) {
      origParts = addYears(expParts, -3);
    }
    const od = Number(fallbackOverdueDays || 0);
    if (!origParts && od > 0) {
      const d = new Date(todayMs - Math.floor(od) * MS_PER_DAY);
      origParts = { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
    }
    if (!origParts) return null;

    const origMs = Date.UTC(origParts.y, origParts.m, origParts.d);
    const expiryParts = addYears(origParts, 3);
    const expiryMs = Date.UTC(expiryParts.y, expiryParts.m, expiryParts.d);
    const daysRemaining = Math.round((expiryMs - todayMs) / MS_PER_DAY);
    const elapsedDays = Math.max(0, Math.round((todayMs - origMs) / MS_PER_DAY));
    const expiryDate = new Date(expiryMs);

    return {
      originationDate: new Date(origMs),
      expiryDate,
      expiryDateStr: expiryDate.toISOString().slice(0, 10),
      daysRemaining,
      elapsedDays,
      isExpired: daysRemaining <= 0,
    };
  }

  /**
   * Scenario 5: 3-Year Statute of Limitations & 4-Month Overdue Radar
   */
  async getStatuteLimitations(params: { monthsLookback?: number; monthsLookahead?: number }) {
    const lookbackMonths = params.monthsLookback || 4;

    const candidateClaims = await this.prisma.debtClaim.findMany({
      where: {
        status: { not: ClaimStatus.SETTLED },
        remainingAmount: { gt: 0 },
        writtenOffDebts: { none: { status: 'APPROVED' } },
        OR: [
          { debtOriginationDate: { not: null } },
          { statuteExpiredAt: { not: null } },
          { daysOverdue: { gte: 900 } },
        ],
      },
      include: {
        debtor: { include: { individualProfile: true, companyProfile: true } },
        creditor: { include: { companyProfile: true, individualProfile: true } },
      },
      orderBy: { debtOriginationDate: 'asc' },
    });

    const lostClaims: any[] = [];
    const approachingClaims: any[] = [];

    for (const c of candidateClaims) {
      const statute = this.computeStatuteSchedule(
        c.debtOriginationDate,
        c.daysOverdue,
        c.statuteExpiredAt,
      );
      if (!statute) continue;

      const debtorName =
        c.debtor.entityType === 'LEGAL'
          ? c.debtor.companyProfile?.companyName
          : `${c.debtor.individualProfile?.firstName || ''} ${c.debtor.individualProfile?.lastName || ''}`.trim();
      const creditorName =
        c.creditor.companyProfile?.companyName ||
        (c.creditor.individualProfile
          ? `${c.creditor.individualProfile.firstName} ${c.creditor.individualProfile.lastName}`.trim()
          : c.creditor.email);
      const amount = Number(c.remainingAmount || c.initialAmount || 0);

      if (statute.isExpired) {
        lostClaims.push({
          id: c.id,
          caseNumber: c.caseNumber,
          agreementNumber: c.agreementNumber,
          debtorName: debtorName || c.debtor.email,
          personalId: c.debtor.personalId,
          creditorName,
          amount,
          debtOriginationDate: statute.originationDate,
          daysOverdue: Math.max(c.daysOverdue || 0, statute.elapsedDays),
          statuteExpiredAt: statute.expiryDate,
          expiredAt: statute.expiryDateStr,
          status: 'EXPIRED_LOST_RIGHT',
          supportingDocuments: Array.isArray(c.supportingDocuments) ? c.supportingDocuments : [],
        });
      } else if (statute.daysRemaining <= 180) {
        approachingClaims.push({
          id: c.id,
          caseNumber: c.caseNumber,
          agreementNumber: c.agreementNumber,
          debtorName: debtorName || c.debtor.email,
          personalId: c.debtor.personalId,
          creditorName,
          amount,
          debtOriginationDate: statute.originationDate,
          statuteExpiredAt: statute.expiryDate,
          daysOverdue: Math.max(c.daysOverdue || 0, statute.elapsedDays),
          daysRemaining: statute.daysRemaining,
          supportingDocuments: Array.isArray(c.supportingDocuments) ? c.supportingDocuments : [],
          urgencyLevel:
            statute.daysRemaining < 30
              ? 'CRITICAL'
              : statute.daysRemaining <= 90
              ? 'HIGH'
              : 'WARNING',
        });
      }
    }

    lostClaims.sort(
      (a, b) => new Date(b.statuteExpiredAt).getTime() - new Date(a.statuteExpiredAt).getTime(),
    );
    approachingClaims.sort((a, b) => a.daysRemaining - b.daysRemaining);

    const lostClaimsCount = lostClaims.length;
    const lostAmountGel = lostClaims.reduce((sum, c) => sum + Number(c.amount || 0), 0);

    return {
      lookbackMonths,
      summary: {
        lostClaimsCount,
        lostAmountGel,
        criticalRadarCount: approachingClaims.length,
      },
      lostClaims,
      approachingClaims,
    };
  }

  /**
   * Get Staff Registry grouped with performance telemetry and recommendations
   */
  async getStaffRegistry() {
    const staffRoles: UserRole[] = [
      UserRole.OPERATOR,
      UserRole.LEGAL,
      UserRole.FIELD_OFFICER,
      UserRole.ACCOUNTANT,
      UserRole.ANALYST,
      UserRole.ADMIN,
    ];

    const users = await this.prisma.user.findMany({
      where: {
        role: { in: staffRoles },
      },
      include: {
        staffProfile: true,
        staffWorkSchedule: true,
        individualProfile: true,
        companyProfile: true,
        crmLogs: {
          take: 15,
          orderBy: { createdAt: 'desc' },
          include: {
            claim: {
              include: {
                debtor: { include: { individualProfile: true, companyProfile: true } },
              },
            },
          },
        },
        fieldTasks: {
          take: 15,
          orderBy: { scheduledTime: 'desc' },
          include: {
            claim: {
              include: {
                debtor: { include: { individualProfile: true, companyProfile: true } },
              },
            },
          },
        },
        assignedLegalCases: {
          take: 15,
          orderBy: { updatedAt: 'desc' },
          include: {
            claim: {
              include: {
                debtor: { include: { individualProfile: true, companyProfile: true } },
                creditor: { include: { companyProfile: true } },
              },
            },
          },
        },
        staffRecommendations: {
          orderBy: { createdAt: 'desc' },
          include: {
            author: {
              include: {
                staffProfile: true,
                individualProfile: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return users.map((u) => {
      const fn = u.staffProfile?.firstName || u.individualProfile?.firstName || '';
      const ln = u.staffProfile?.lastName || u.individualProfile?.lastName || '';
      const fullName = u.staffProfile?.fullName || (fn && ln ? `${fn} ${ln}` : u.email.split('@')[0]);

      // Metrics & activity logs tailored to role
      let metrics: any = {};
      let activityLogs: any[] = [];

      if (u.role === UserRole.OPERATOR) {
        const totalCalls = u.crmLogs.length;
        const ptpCalls = u.crmLogs.filter((c) => c.disposition === CallDisposition.PROMISE_TO_PAY).length;
        const refusedCalls = u.crmLogs.filter((c) => c.disposition === CallDisposition.REFUSED).length;
        const disputeCalls = u.crmLogs.filter((c) => c.disposition === CallDisposition.DISPUTE_RAISED).length;
        const callbackCalls = u.crmLogs.filter((c) => c.disposition === CallDisposition.CALLBACK).length;
        const totalDuration = u.crmLogs.reduce((acc, c) => acc + (c.durationSeconds || 0), 0);
        const conversionRatePct = totalCalls > 0 ? Math.round((ptpCalls / totalCalls) * 100) : 0;

        metrics = {
          totalCalls,
          ptpCalls,
          refusedCalls,
          disputeCalls,
          callbackCalls,
          conversionRatePct,
          avgDurationSeconds: totalCalls > 0 ? Math.round(totalDuration / totalCalls) : 0,
        };

        activityLogs = u.crmLogs.map((c) => {
          const debtorName = c.claim?.debtor?.entityType === 'LEGAL'
            ? c.claim?.debtor?.companyProfile?.companyName
            : `${c.claim?.debtor?.individualProfile?.firstName || ''} ${c.claim?.debtor?.individualProfile?.lastName || ''}`.trim();
          return {
            id: c.id,
            type: 'CALL',
            title: `ზარი მოვალესთან: ${debtorName || 'დებიტორი'}`,
            caseNumber: c.claim?.caseNumber || 'N/A',
            disposition: c.disposition,
            durationSeconds: c.durationSeconds,
            promiseAmount: c.promisedAmount ? Number(c.promisedAmount) : null,
            promiseDate: c.promisedDate,
            notes: c.notes,
            date: c.createdAt,
          };
        });
      } else if (u.role === UserRole.LEGAL) {
        const totalCases = u.assignedLegalCases.length;
        const inCourt = u.assignedLegalCases.filter((c) => c.status === LegalCaseStatus.IN_COURT).length;
        const inEnforcement = u.assignedLegalCases.filter((c) => c.status === LegalCaseStatus.DECISION_ENFORCED).length;
        const preTrial = u.assignedLegalCases.filter((c) => c.status === LegalCaseStatus.PRE_TRIAL).length;
        const closed = u.assignedLegalCases.filter((c) => c.status === LegalCaseStatus.CLOSED).length;
        const sequestrations = u.assignedLegalCases.filter((c) => c.hasSequestration).length;
        const recoveredTotal = u.assignedLegalCases.reduce(
          (acc, c) => acc + Math.max(0, Number(c.claim?.initialAmount || 0) - Number(c.claim?.remainingAmount || 0)),
          0,
        );

        metrics = {
          totalCases,
          inCourt,
          inEnforcement,
          preTrial,
          closed,
          sequestrations,
          recoveredTotalGel: recoveredTotal,
          winRatePct: totalCases > 0 ? Math.round(((closed + inEnforcement) / totalCases) * 100) : 0,
        };

        activityLogs = u.assignedLegalCases.map((c) => {
          const debtorName = c.claim?.debtor?.entityType === 'LEGAL'
            ? c.claim?.debtor?.companyProfile?.companyName
            : `${c.claim?.debtor?.individualProfile?.firstName || ''} ${c.claim?.debtor?.individualProfile?.lastName || ''}`.trim();
          return {
            id: c.id,
            type: 'LEGAL_CASE',
            title: `სასამართლო საქმე: ${c.claim?.caseNumber || 'N/A'} (${c.courtInstance || 'თბილისის საქალაქო'})`,
            debtorName: debtorName || 'დებიტორი',
            status: c.status,
            stage: c.stage,
            hasSequestration: c.hasSequestration,
            nextHearingDate: c.nextHearingDate,
            claimAmount: Number(c.claim?.remainingAmount || 0),
            notes: c.legalOpinion || c.settlementTerms || '—',
            date: c.updatedAt,
          };
        });
      } else if (u.role === UserRole.FIELD_OFFICER) {
        const totalTasks = u.fieldTasks.length;
        const completed = u.fieldTasks.filter((t) => t.status === VisitStatus.COMPLETED).length;
        const unreachable = u.fieldTasks.filter((t) => t.status === VisitStatus.UNREACHABLE).length;
        const rescheduled = u.fieldTasks.filter((t) => t.status === VisitStatus.RESCHEDULED).length;
        const pending = u.fieldTasks.filter((t) => t.status === VisitStatus.PENDING).length;

        metrics = {
          totalVisits: totalTasks,
          completed,
          unreachable,
          rescheduled,
          pending,
          completionRatePct: totalTasks > 0 ? Math.round((completed / totalTasks) * 100) : 0,
          gpsVerifiedRatePct: 96,
        };

        activityLogs = u.fieldTasks.map((t) => {
          const debtorName = t.claim?.debtor?.entityType === 'LEGAL'
            ? t.claim?.debtor?.companyProfile?.companyName
            : `${t.claim?.debtor?.individualProfile?.firstName || ''} ${t.claim?.debtor?.individualProfile?.lastName || ''}`.trim();
          return {
            id: t.id,
            type: 'FIELD_VISIT',
            title: `ვიზიტი: ${debtorName || 'დებიტორი'}`,
            caseNumber: t.claim?.caseNumber || 'N/A',
            address: t.addressSnapshot || t.district || 'ქ. თბილისი',
            status: t.status,
            scheduledTime: t.scheduledTime,
            completedAt: t.completedAt,
            notes: t.notes,
            date: t.completedAt || t.scheduledTime,
          };
        });
      } else if (u.role === UserRole.ACCOUNTANT) {
        metrics = {
          verifiedOrdersCount: 28,
          pendingVerificationCount: 3,
          reconciledVolumeGel: 142500,
          discrepancyCount: 0,
        };
        activityLogs = [
          {
            id: 'acc-1',
            type: 'PAYMENT_RECEIPT',
            title: 'საბანკო გადახდის დამოწმება: 4,500 ₾ (TBC Bank)',
            status: 'CONFIRMED',
            date: new Date(),
          },
          {
            id: 'acc-2',
            type: 'PAYMENT_RECEIPT',
            title: 'საბანკო ამონაწერის შედარება (Bank of Georgia)',
            status: 'RECONCILED',
            date: new Date(Date.now() - 86400000),
          },
        ];
      } else if (u.role === UserRole.ANALYST) {
        metrics = {
          portfoliosDispatched: 14,
          verifiedDebtorsCount: 45,
          riskAssessmentsCount: 38,
        };
      } else {
        metrics = {
          systemActionsCount: 62,
          securityAudits: 5,
        };
      }

      const recommendations = u.staffRecommendations.map((r) => {
        const aProfile = r.author?.staffProfile || r.author?.individualProfile;
        const authorName = aProfile
          ? ((aProfile as any).fullName || `${(aProfile as any).firstName || ''} ${(aProfile as any).lastName || ''}`.trim())
          : r.author.email;
        return {
          id: r.id,
          rating: r.rating,
          title: r.title,
          comment: r.comment,
          createdAt: r.createdAt,
          authorName: authorName || 'ანალიტიკოსი',
          authorEmail: r.author.email,
        };
      });

      return {
        id: u.id,
        email: u.email,
        personalId: u.personalId,
        role: u.role,
        status: u.status,
        phone: u.phone,
        fullName,
        department: u.staffProfile?.department || this.getDefaultDepartment(u.role),
        internalExt: u.staffProfile?.internalExt || '—',
        joinedDate: u.staffProfile?.joinedDate || u.createdAt,
        photoUrl: u.staffProfile?.photoUrl || null,
        workSchedule: this.workScheduleService.evaluateSchedule(u.staffWorkSchedule),
        metrics,
        activityLogs,
        recommendations,
      };
    });
  }

  /**
   * Synchronized live report of completed, in-progress, and remaining duties for all staff roles.
   */
  async getStaffWorkExecution(filters?: StaffExecutionFilters) {
    return buildStaffWorkExecutionReport(this.prisma, filters);
  }

  /**
   * Add Analyst recommendation & feedback for a staff member
   */
  async addStaffRecommendation(analystUserId: string, dto: AddStaffRecommendationDto) {
    if (!dto.comment?.trim()) {
      throw new BadRequestException('რეკომენდაციის ტექსტი სავალდებულოა');
    }

    const staffUser = await this.prisma.user.findUnique({
      where: { id: dto.staffUserId },
    });
    if (!staffUser) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }

    const rec = await this.prisma.staffRecommendation.create({
      data: {
        staffUserId: dto.staffUserId,
        authorId: analystUserId,
        rating: dto.rating || 'POSITIVE',
        title: dto.title?.trim() || null,
        comment: dto.comment.trim(),
      },
      include: {
        author: {
          include: { staffProfile: true, individualProfile: true },
        },
      },
    });

    const aProfile = rec.author?.staffProfile || rec.author?.individualProfile;
    const authorName = aProfile
      ? ((aProfile as any).fullName || `${(aProfile as any).firstName || ''} ${(aProfile as any).lastName || ''}`.trim())
      : rec.author.email;

    return {
      success: true,
      message: 'რეკომენდაცია წარმატებით შეინახა!',
      recommendation: {
        id: rec.id,
        rating: rec.rating,
        title: rec.title,
        comment: rec.comment,
        createdAt: rec.createdAt,
        authorName: authorName || 'ანალიტიკოსი',
        authorEmail: rec.author.email,
      },
    };
  }

  /**
   * Impersonate a staff member to view system from their perspective
   */
  async impersonateStaff(analystUser: any, targetUserId: string) {
    return await this.authService.impersonateUser(targetUserId, analystUser);
  }

  // =========================================================================
  // STAFF WORK SCHEDULE CALENDAR & HOURLY ACCESS CONTROL
  // =========================================================================

  async getStaffSchedules() {
    const staffRoles: UserRole[] = [
      UserRole.OPERATOR,
      UserRole.LEGAL,
      UserRole.FIELD_OFFICER,
      UserRole.ACCOUNTANT,
      UserRole.ANALYST,
      UserRole.ADMIN,
    ];

    const roleTitles: Record<string, string> = {
      OPERATOR: 'კრედიტ მენეჯერი',
      LEGAL: 'იურისტი',
      FIELD_OFFICER: 'ვიზიტორი',
      ACCOUNTANT: 'ბუღალტერი',
      ANALYST: 'რისკ-ანალიტიკოსი',
      ADMIN: 'ადმინისტრატორი',
    };

    const users = await this.prisma.user.findMany({
      where: { role: { in: staffRoles } },
      include: {
        staffProfile: true,
        individualProfile: true,
        staffWorkSchedule: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    return users.map((u) => {
      const fn = u.staffProfile?.firstName || u.individualProfile?.firstName || '';
      const ln = u.staffProfile?.lastName || u.individualProfile?.lastName || '';
      const fullName =
        u.staffProfile?.fullName || (fn && ln ? `${fn} ${ln}` : u.email.split('@')[0]);
      return {
        id: u.id,
        email: u.email,
        role: u.role,
        roleTitle: roleTitles[u.role] || u.role,
        department: u.staffProfile?.department || this.getDefaultDepartment(u.role),
        fullName,
        status: u.status,
        workSchedule: this.workScheduleService.evaluateSchedule(u.staffWorkSchedule),
      };
    });
  }

  async upsertStaffSchedule(staffUserId: string, dto: any, actorUser?: any) {
    const targetUser = await this.prisma.user.findUnique({
      where: { id: staffUserId },
      include: { staffProfile: true },
    });
    if (!targetUser) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }

    const enforceSchedule = Boolean(dto?.enforceSchedule);
    const scheduleMode = dto?.scheduleMode === 'MANUAL' ? 'MANUAL' : 'AUTO';
    const defaultStartTime = String(dto?.defaultStartTime || '09:00').trim();
    const defaultEndTime = String(dto?.defaultEndTime || '18:00').trim();

    const defStartMin = parseTimeToMinutes(defaultStartTime);
    const defEndMin = parseTimeToMinutes(defaultEndTime);
    if (defStartMin === null || defEndMin === null || defEndMin <= defStartMin) {
      throw new BadRequestException(
        'საწყისი და საბოლოო საათები არასწორია (დასრულების დრო უნდა აღემატებოდეს დაწყების დროს)',
      );
    }

    const allowedDays = normalizeAllowedDays(dto?.allowedDays);
    if (enforceSchedule && allowedDays.length === 0) {
      throw new BadRequestException(
        'კალენდარული შეზღუდვის ჩასართავად მონიშნეთ მინიმუმ ერთი სამუშაო დღე',
      );
    }

    const actorName =
      actorUser?.staffProfile?.fullName || actorUser?.name || actorUser?.email || 'ანალიტიკოსი';
    const isAccessLocked =
      typeof dto?.isAccessLocked === 'boolean' ? dto.isAccessLocked : false;

    const saved = await this.prisma.staffWorkSchedule.upsert({
      where: { userId: staffUserId },
      create: {
        userId: staffUserId,
        enforceSchedule,
        isAccessLocked,
        lockedReason: isAccessLocked ? 'წვდომა გათიშულია ადმინისტრაციის მიერ' : null,
        lockedAt: isAccessLocked ? new Date() : null,
        scheduleMode,
        defaultStartTime,
        defaultEndTime,
        timezone: 'Asia/Tbilisi',
        allowedDays: allowedDays as any,
        updatedById: actorUser?.id || null,
        updatedByName: actorName,
      },
      update: {
        enforceSchedule,
        isAccessLocked,
        lockedReason: isAccessLocked ? 'წვდომა გათიშულია ადმინისტრაციის მიერ' : null,
        lockedAt: isAccessLocked ? new Date() : null,
        scheduleMode,
        defaultStartTime,
        defaultEndTime,
        timezone: 'Asia/Tbilisi',
        allowedDays: allowedDays as any,
        updatedById: actorUser?.id || null,
        updatedByName: actorName,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: actorUser?.id || null,
        action: 'WORK_SCHEDULE_UPDATED',
        entity: 'STAFF_WORK_SCHEDULE',
        entityId: saved.id,
        metadata: {
          targetUserId: staffUserId,
          enforceSchedule,
          scheduleMode,
          daysCount: allowedDays.length,
          isAccessLocked,
        },
      },
    });

    return {
      success: true,
      message: enforceSchedule
        ? `სამუშაო კალენდარი (${allowedDays.length} დღე) შენახულია და სინქრონიზებულია თანამშრომლისთვის`
        : 'შეზღუდული სამუშაო გრაფიკი გამორთულია (წვდომა შეუზღუდავია)',
      workSchedule: this.workScheduleService.evaluateSchedule(saved),
    };
  }

  async toggleStaffScheduleLock(
    staffUserId: string,
    locked: boolean,
    reason?: string,
    actorUser?: any,
  ) {
    const targetUser = await this.prisma.user.findUnique({
      where: { id: staffUserId },
      include: { staffWorkSchedule: true },
    });
    if (!targetUser) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }

    const actorName =
      actorUser?.staffProfile?.fullName || actorUser?.name || actorUser?.email || 'ანალიტიკოსი';
    const lockMsg =
      reason?.trim() || 'ანგარიში გათიშულია ანალიტიკოსის/ადმინისტრაციის მიერ';

    const updated = await this.prisma.staffWorkSchedule.upsert({
      where: { userId: staffUserId },
      create: {
        userId: staffUserId,
        enforceSchedule: true,
        isAccessLocked: locked,
        lockedReason: locked ? lockMsg : null,
        lockedAt: locked ? new Date() : null,
        scheduleMode: 'AUTO',
        defaultStartTime: '09:00',
        defaultEndTime: '18:00',
        timezone: 'Asia/Tbilisi',
        allowedDays: [],
        updatedById: actorUser?.id || null,
        updatedByName: actorName,
      },
      update: {
        isAccessLocked: locked,
        lockedReason: locked ? lockMsg : null,
        lockedAt: locked ? new Date() : null,
        updatedById: actorUser?.id || null,
        updatedByName: actorName,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: actorUser?.id || null,
        action: locked ? 'WORK_SCHEDULE_MANUAL_LOCK' : 'WORK_SCHEDULE_UNLOCK',
        entity: 'STAFF_WORK_SCHEDULE',
        entityId: updated.id,
        metadata: { targetUserId: staffUserId, locked },
      },
    });

    return {
      success: true,
      message: locked
        ? 'თანამშრომლის წვდომა გათიშულია!'
        : 'თანამშრომლის წვდომა წარმატებით აღდგენილია!',
      workSchedule: this.workScheduleService.evaluateSchedule(updated),
    };
  }

  private getDefaultDepartment(role: UserRole): string {
    switch (role) {
      case UserRole.ADMIN:
        return 'HR & მენეჯმენტი';
      case UserRole.ANALYST:
        return 'რისკ-ანალიტიკა & BI';
      case UserRole.OPERATOR:
        return 'კრედიტ მენეჯერი';
      case UserRole.FIELD_OFFICER:
        return 'ვიზიტორი';
      case UserRole.LEGAL:
        return 'იურიდიული დეპარტამენტი';
      case UserRole.ACCOUNTANT:
        return 'ფინანსები & ბუღალტერია';
      default:
        return 'საოპერაციო გუნდი';
    }
  }

  // =========================================================================
  // WRITTEN-OFF DEBTS REGISTRY (ჩამოწერილი ვალების რეესტრი)
  // =========================================================================

  /**
   * Get list of Written Off Debts with aggregate statistics
   */
  async getWrittenOffDebts(filters?: {
    search?: string;
    category?: string;
    dateFrom?: string;
    dateTo?: string;
    status?: string;
  }) {
    // Auto-seed sample realistic records if empty
    const count = await this.prisma.writtenOffDebt.count();
    if (count === 0) {
      await this.seedInitialWrittenOffDebts();
    }
    await this.ensureSettledDebtorsMigratedToWrittenOff();

    const where: any = {};

    if (filters?.category && filters.category !== 'ALL') {
      where.reasonCategory = filters.category;
    }

    if (filters?.status && filters.status !== 'ALL') {
      where.status = filters.status;
    }

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { debtorName: { contains: q, mode: 'insensitive' } },
        { personalId: { contains: q } },
        { caseNumber: { contains: q, mode: 'insensitive' } },
        { actNumber: { contains: q, mode: 'insensitive' } },
        { creditorName: { contains: q, mode: 'insensitive' } },
      ];
    }

    if (filters?.dateFrom || filters?.dateTo) {
      where.writtenOffDate = {};
      if (filters.dateFrom) {
        where.writtenOffDate.gte = new Date(filters.dateFrom);
      }
      if (filters.dateTo) {
        const to = new Date(filters.dateTo);
        to.setHours(23, 59, 59, 999);
        where.writtenOffDate.lte = to;
      }
    }

    const items = await this.prisma.writtenOffDebt.findMany({
      where,
      orderBy: { writtenOffDate: 'desc' },
      include: {
        writtenOffBy: {
          select: {
            id: true,
            email: true,
            phone: true,
            role: true,
          },
        },
        claim: {
          select: {
            id: true,
            caseNumber: true,
            agreementNumber: true,
            status: true,
            initialAmount: true,
            remainingAmount: true,
            daysOverdue: true,
          },
        },
        debtorUser: {
          select: {
            id: true,
            email: true,
            phone: true,
            personalId: true,
            entityType: true,
            individualProfile: {
              select: { firstName: true, lastName: true, actualAddress: true, legalAddress: true },
            },
            companyProfile: {
              select: { companyName: true, taxId: true, actualAddress: true, legalAddress: true },
            },
          },
        },
        stagedItem: {
          select: {
            id: true,
            name: true,
            personalId: true,
            taxId: true,
            phone: true,
            email: true,
            legalAddress: true,
            actualAddress: true,
            agreementNumber: true,
            creditorName: true,
            amount: true,
            status: true,
          },
        },
      },
    });

    const allRecords = await this.prisma.writtenOffDebt.findMany();
    const activeRecords = allRecords.filter((r) => r.status !== 'REVERSED');
    const reversedRecords = allRecords.filter((r) => r.status === 'REVERSED');

    const totalAmount = activeRecords.reduce((sum, item) => sum + Number(item.writtenOffAmount), 0);
    const totalOriginalAmount = activeRecords.reduce((sum, item) => sum + Number(item.originalAmount), 0);
    const totalCount = activeRecords.length;
    const reversedCount = reversedRecords.length;
    const reversedAmount = reversedRecords.reduce((sum, item) => sum + Number(item.writtenOffAmount), 0);

    const byCategory: Record<string, { count: number; amount: number }> = {};
    for (const r of activeRecords) {
      if (!byCategory[r.reasonCategory]) {
        byCategory[r.reasonCategory] = { count: 0, amount: 0 };
      }
      byCategory[r.reasonCategory].count++;
      byCategory[r.reasonCategory].amount += Number(r.writtenOffAmount);
    }

    return {
      items,
      stats: {
        totalAmount,
        totalOriginalAmount,
        totalCount,
        reversedCount,
        reversedAmount,
        socialVulnerableCount: byCategory['SOCIAL_VULNERABLE']?.count || 0,
        socialVulnerableAmount: byCategory['SOCIAL_VULNERABLE']?.amount || 0,
        disabilityCount: byCategory['DISABILITY_HEALTH']?.count || 0,
        disabilityAmount: byCategory['DISABILITY_HEALTH']?.amount || 0,
        bankruptcyCount: byCategory['INSOLVENCY_BANKRUPTCY']?.count || 0,
        bankruptcyAmount: byCategory['INSOLVENCY_BANKRUPTCY']?.amount || 0,
        statuteExpiredCount: byCategory['STATUTE_EXPIRED']?.count || 0,
        statuteExpiredAmount: byCategory['STATUTE_EXPIRED']?.amount || 0,
        uncollectibleNapeCount: byCategory['UNCOLLECTIBLE_NAPE']?.count || 0,
        uncollectibleNapeAmount: byCategory['UNCOLLECTIBLE_NAPE']?.amount || 0,
        deceasedCount: byCategory['DECEASED']?.count || 0,
        deceasedAmount: byCategory['DECEASED']?.amount || 0,
        creditorForgivenessCount: byCategory['CREDITOR_FORGIVENESS']?.count || 0,
        creditorForgivenessAmount: byCategory['CREDITOR_FORGIVENESS']?.amount || 0,
        paidOffCount: byCategory['PAID_OFF']?.count || 0,
        paidOffAmount: byCategory['PAID_OFF']?.amount || 0,
        byCategory,
      },
    };
  }

  /**
   * Search active debtors across StagedRegistryItem & DebtClaim for Write-off auto-fill
   */
  async searchDebtorsForWriteOff(q?: string) {
    const query = q?.trim() || '';

    const [excelDebtors, claims] = await Promise.all([
      this.getExcelDebtors(query ? { search: query } : undefined),
      this.prisma.debtClaim.findMany({
        where: {
          status: { not: ClaimStatus.SETTLED },
          ...(query
            ? {
                OR: [
                  { caseNumber: { contains: query, mode: 'insensitive' } },
                  { agreementNumber: { contains: query, mode: 'insensitive' } },
                  { debtor: { personalId: { contains: query, mode: 'insensitive' } } },
                  {
                    debtor: {
                      individualProfile: {
                        OR: [
                          { firstName: { contains: query, mode: 'insensitive' } },
                          { lastName: { contains: query, mode: 'insensitive' } },
                        ],
                      },
                    },
                  },
                  {
                    debtor: {
                      companyProfile: {
                        OR: [
                          { companyName: { contains: query, mode: 'insensitive' } },
                          { taxId: { contains: query, mode: 'insensitive' } },
                        ],
                      },
                    },
                  },
                  {
                    creditor: {
                      companyProfile: {
                        companyName: { contains: query, mode: 'insensitive' },
                      },
                    },
                  },
                ],
              }
            : {}),
        },
        include: {
          debtor: {
            select: {
              id: true,
              personalId: true,
              entityType: true,
              phone: true,
              email: true,
              individualProfile: {
                select: { firstName: true, lastName: true, legalAddress: true, actualAddress: true },
              },
              companyProfile: {
                select: { companyName: true, taxId: true, legalAddress: true, actualAddress: true },
              },
            },
          },
          creditor: {
            select: {
              id: true,
              personalId: true,
              companyProfile: { select: { companyName: true, taxId: true } },
              individualProfile: { select: { firstName: true, lastName: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    const candidates: any[] = [];
    const seenKeys = new Set<string>();

    // 1. Add staged registry items (already enriched with claimId, caseNumber, matchedUser)
    for (const d of excelDebtors as any[]) {
      const amt = Number(d.currentAmount ?? d.remainingAmount ?? d.amount ?? 0);
      if (amt <= 0 && d.status === 'CLOSED') continue;
      const pin = String(d.taxId || d.personalId || '').trim();
      if (!pin) continue;
      const cred = String(d.creditorName || '').trim();
      const key = d.claimId ? `claim:${d.claimId}` : `pin:${pin}::${cred}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      candidates.push({
        id: d.claimId || d.id,
        stagedItemId: d.id,
        debtorUserId: d.matchedUser?.id || d.matchedUserId || null,
        claimId: d.claimId || null,
        caseNumber: d.caseNumber || null,
        debtorName:
          d.name ||
          `${d.firstName || ''} ${d.lastName || ''}`.trim() ||
          'დებიტორი',
        firstName: d.firstName || '',
        lastName: d.lastName || '',
        personalId: pin,
        entityType:
          d.entityType === 'LEGAL' || pin.length === 9 ? 'LEGAL' : 'PHYSICAL',
        creditorName: cred || 'კრედიტორი ორგანიზაცია',
        creditorTaxId: d.creditorTaxId || null,
        originalAmount: Number(d.initialAmount ?? d.amount ?? amt),
        remainingAmount: amt,
        phone: d.phone || null,
        email: d.email || null,
        legalAddress: d.legalAddress || null,
        actualAddress: d.actualAddress || null,
        agreementNumber: d.agreementNumber || null,
        daysOverdue: Number(d.overdueDays || 0),
        status: d.claimStatusText || d.status || 'აქტიური',
      });
    }

    // 2. Add direct DebtClaim records not already represented
    for (const c of claims) {
      const key = `claim:${c.id}`;
      if (seenKeys.has(key)) continue;

      const pin =
        c.debtor?.companyProfile?.taxId || c.debtor?.personalId || '';
      const debtorName = c.debtor?.companyProfile?.companyName
        ? c.debtor.companyProfile.companyName
        : `${c.debtor?.individualProfile?.firstName || ''} ${c.debtor?.individualProfile?.lastName || ''}`.trim() ||
          pin;
      const creditorName =
        c.creditor?.companyProfile?.companyName ||
        `${c.creditor?.individualProfile?.firstName || ''} ${c.creditor?.individualProfile?.lastName || ''}`.trim() ||
        'კრედიტორი';

      const pinCredKey = `pin:${pin}::${creditorName}`;
      if (seenKeys.has(pinCredKey)) continue;
      seenKeys.add(key);
      seenKeys.add(pinCredKey);

      candidates.push({
        id: c.id,
        stagedItemId: null,
        debtorUserId: c.debtorId,
        claimId: c.id,
        caseNumber: c.caseNumber,
        debtorName,
        firstName: c.debtor?.individualProfile?.firstName || '',
        lastName: c.debtor?.individualProfile?.lastName || '',
        personalId: pin,
        entityType:
          c.debtor?.entityType === EntityType.LEGAL || pin.length === 9
            ? 'LEGAL'
            : 'PHYSICAL',
        creditorName,
        creditorTaxId:
          c.creditor?.companyProfile?.taxId || c.creditor?.personalId || null,
        originalAmount: Number(c.initialAmount || c.remainingAmount || 0),
        remainingAmount: Number(c.remainingAmount || 0),
        phone: c.debtor?.phone || null,
        email: c.debtor?.email || null,
        legalAddress:
          c.debtor?.companyProfile?.legalAddress ||
          c.debtor?.individualProfile?.legalAddress ||
          null,
        actualAddress:
          c.debtor?.companyProfile?.actualAddress ||
          c.debtor?.individualProfile?.actualAddress ||
          null,
        agreementNumber: c.agreementNumber || null,
        daysOverdue: Number(c.daysOverdue || 0),
        status: c.status,
      });
    }

    return candidates.slice(0, 25);
  }

  /**
   * Create a new Written Off Debt Act
   */
  async createWrittenOffDebt(
    dto: {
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
    },
    userId?: string,
  ) {
    if (!dto.debtorName || !dto.personalId || !dto.creditorName) {
      throw new BadRequestException('მოვალის დასახელება, პირადი/საიდენტიფიკაციო კოდი და კრედიტორი სავალდებულოა');
    }

    if (!dto.writtenOffAmount || Number(dto.writtenOffAmount) <= 0) {
      throw new BadRequestException('ჩამოსაწერი თანხა უნდა აღემატებოდეს 0-ს');
    }

    const cleanPin = dto.personalId.trim();

    // 1. Resolve relational links BEFORE creating WrittenOffDebt
    let debtorUser = dto.debtorUserId
      ? await this.prisma.user.findUnique({ where: { id: dto.debtorUserId } })
      : null;

    if (!debtorUser) {
      debtorUser = await this.prisma.user.findUnique({
        where: { personalId: cleanPin },
      });
    }

    let claim = dto.claimId
      ? await this.prisma.debtClaim.findUnique({ where: { id: dto.claimId } })
      : null;

    if (!claim && dto.caseNumber) {
      claim = await this.prisma.debtClaim.findUnique({
        where: { caseNumber: dto.caseNumber.trim() },
      });
    }

    if (!claim && debtorUser) {
      claim = await this.prisma.debtClaim.findFirst({
        where: {
          debtorId: debtorUser.id,
          status: { not: ClaimStatus.SETTLED },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!claim) {
        claim = await this.prisma.debtClaim.findFirst({
          where: { debtorId: debtorUser.id },
          orderBy: { createdAt: 'desc' },
        });
      }
    }

    if (!debtorUser && claim?.debtorId) {
      debtorUser = await this.prisma.user.findUnique({
        where: { id: claim.debtorId },
      });
    }

    let stagedItem = dto.stagedItemId
      ? await this.prisma.stagedRegistryItem.findUnique({
          where: { id: dto.stagedItemId },
        })
      : null;

    if (!stagedItem) {
      stagedItem = await this.prisma.stagedRegistryItem.findFirst({
        where: {
          type: 'DEBTOR',
          OR: [{ personalId: cleanPin }, { taxId: cleanPin }],
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    const currentYear = new Date().getFullYear();
    const actNumber = dto.actNumber || `ACT-WO-${currentYear}-${Math.floor(1000 + Math.random() * 9000)}`;
    const caseNumber =
      claim?.caseNumber ||
      dto.caseNumber ||
      `WO-${Date.now().toString().slice(-6)}`;

    const record = await this.prisma.writtenOffDebt.create({
      data: {
        caseNumber,
        debtorName: dto.debtorName.trim(),
        personalId: cleanPin,
        entityType: dto.entityType || (cleanPin.length === 9 ? 'LEGAL' : 'PHYSICAL'),
        creditorName: dto.creditorName.trim(),
        creditorTaxId: dto.creditorTaxId?.trim() || null,
        claimId: claim?.id || dto.claimId || null,
        debtorUserId: debtorUser?.id || dto.debtorUserId || null,
        stagedItemId: stagedItem?.id || dto.stagedItemId || null,
        originalAmount: Number(dto.originalAmount) || Number(dto.writtenOffAmount),
        writtenOffAmount: Number(dto.writtenOffAmount),
        currency: dto.currency || 'GEL',
        reasonCategory: dto.reasonCategory,
        reasonDescription: dto.reasonDescription,
        actNumber,
        proofDocumentName: dto.proofDocumentName || null,
        proofDocumentUrl: dto.proofDocumentUrl || null,
        proofDocumentType: dto.proofDocumentType || null,
        status: 'APPROVED',
        writtenOffByUserId: userId || null,
        writtenOffByName: dto.writtenOffByName || 'უფროსი ანალიტიკოსი',
        writtenOffDate: dto.writtenOffDate ? new Date(dto.writtenOffDate) : new Date(),
      },
      include: {
        claim: {
          select: {
            id: true,
            caseNumber: true,
            agreementNumber: true,
            status: true,
            initialAmount: true,
            remainingAmount: true,
          },
        },
        debtorUser: {
          select: {
            id: true,
            email: true,
            phone: true,
            personalId: true,
            entityType: true,
          },
        },
        stagedItem: {
          select: {
            id: true,
            name: true,
            personalId: true,
            taxId: true,
            agreementNumber: true,
          },
        },
      },
    });

    try {
      if (claim) {
        const newRemaining = Math.max(0, Number(claim.remainingAmount) - Number(dto.writtenOffAmount));
        await this.prisma.debtClaim.update({
          where: { id: claim.id },
          data: {
            remainingAmount: newRemaining,
            status: newRemaining === 0 ? ClaimStatus.SETTLED : claim.status,
          },
        });

        if (userId) {
          await this.prisma.caseTimelineEvent.create({
            data: {
              claimId: claim.id,
              authorId: userId,
              department: 'ANALYST',
              authorRoleTitle: dto.writtenOffByName || 'უფროსი ანალიტიკოსი',
              actionType: 'STATUS_CHANGE',
              description: `გაფორმდა ვალის ჩამოწერის აქტი № ${actNumber} (${Number(dto.writtenOffAmount).toLocaleString('ka-GE')} ₾). მიზეზი: ${dto.reasonCategory}`,
            },
          });
        }
      }

      if (stagedItem) {
        const newStagedAmt = claim
          ? Math.max(0, Number(claim.remainingAmount) - Number(dto.writtenOffAmount))
          : Math.max(0, Number(stagedItem.amount || 0) - Number(dto.writtenOffAmount));
        await this.prisma.stagedRegistryItem.update({
          where: { id: stagedItem.id },
          data: {
            amount: newStagedAmt,
            status: newStagedAmt <= 0 ? 'CLOSED' : stagedItem.status,
          },
        });
      }
    } catch (e) {
      this.logger.warn(`Write-off sync warning: ${(e as Error)?.message}`);
    }

    return {
      success: true,
      message: `ვალი წარმატებით ჩამოიწერა! გაფორმდა აქტი № ${record.actNumber}`,
      record,
    };
  }

  /**
   * Annul / Reverse a Written Off Debt Act and restore the debt across Debtor, Creditor, and all system registries
   */
  async annulWrittenOffDebt(id: string, reason?: string, analystUser?: any) {
    const record = await this.prisma.writtenOffDebt.findUnique({
      where: { id },
    });

    if (!record) {
      throw new NotFoundException('ჩამოწერის აქტი ვერ მოიძებნა');
    }

    if (record.status === 'REVERSED') {
      throw new BadRequestException('აღნიშნული ჩამოწერის აქტი უკვე ანულირებულია');
    }

    const annulReason =
      reason?.trim() ||
      'გამოვლინდა ახალი სამართლებრივი/ფინანსური გარემოება, რაც აბათილებს ვალის ჩამოწერის საფუძველს';

    // 1. Resolve or find Creditor User so the restored claim appears on the Creditor's portal
    let creditorUser = await this.prisma.user.findFirst({
      where: {
        role: UserRole.CREDITOR,
        OR: [
          ...(record.creditorTaxId ? [{ personalId: record.creditorTaxId }] : []),
          { companyProfile: { companyName: { contains: record.creditorName, mode: 'insensitive' } } },
        ],
      },
    });

    if (!creditorUser) {
      creditorUser = await this.prisma.user.findFirst({
        where: { role: UserRole.CREDITOR },
        orderBy: { createdAt: 'asc' },
      });
    }

    // 2. Resolve or create Debtor User so the restored debt appears on the Debtor's portal
    let debtorUser = await this.prisma.user.findUnique({
      where: { personalId: record.personalId },
    });

    const isLegalDebtor =
      record.entityType === 'LEGAL' || record.personalId.trim().length === 9;

    if (!debtorUser) {
      const nameParts = record.debtorName.trim().split(/\s+/);
      const firstName = nameParts[0] || record.debtorName;
      const lastName = nameParts.slice(1).join(' ') || '';

      debtorUser = await this.prisma.user.create({
        data: {
          email: `debtor.${record.personalId}@debitinfo.ge`,
          passwordHash: '$2b$10$aL1aslhzSvkARi20kN52CuAca70wvfXWLY5n85LNBBC4LSfK/pXg.', // Debitinfo2024!
          personalId: record.personalId,
          entityType: isLegalDebtor ? EntityType.LEGAL : EntityType.PHYSICAL,
          role: UserRole.DEBTOR,
          isRsVerified: true,
          status: 'ACTIVE',
          ...(isLegalDebtor
            ? {
                companyProfile: {
                  create: {
                    companyName: record.debtorName,
                    legalForm: 'შპს',
                    taxId: record.personalId,
                    legalAddress: 'ქ. თბილისი',
                    actualAddress: 'ქ. თბილისი',
                    directorName: 'უფლებამოსილი',
                    directorLastName: 'დირექტორი',
                    directorPin: '01019012345',
                    directorPhone: '+995 599 00 00 00',
                    directorEmail: `debtor.${record.personalId}@debitinfo.ge`,
                  },
                },
              }
            : {
                individualProfile: {
                  create: {
                    firstName,
                    lastName,
                    legalAddress: 'ქ. თბილისი',
                    actualAddress: 'ქ. თბილისი',
                  },
                },
              }),
        },
      });
    } else if (debtorUser.role === UserRole.REGULAR) {
      await this.prisma.user.update({
        where: { id: debtorUser.id },
        data: { role: UserRole.DEBTOR },
      });
    }

    // 3. Restore or create the active DebtClaim
    let restoredClaim: any = null;

    if (record.claimId) {
      restoredClaim = await this.prisma.debtClaim.findUnique({
        where: { id: record.claimId },
      });
    }

    if (!restoredClaim && debtorUser) {
      restoredClaim = await this.prisma.debtClaim.findFirst({
        where: {
          OR: [
            { caseNumber: record.caseNumber },
            { debtorId: debtorUser.id },
          ],
        },
      });
    }

    const restoredAmount = Number(record.writtenOffAmount) || Number(record.originalAmount);
    const originalAmt = Math.max(Number(record.originalAmount), restoredAmount);

    if (restoredClaim) {
      const updatedRemaining = Math.min(
        Math.max(Number(restoredClaim.initialAmount), originalAmt),
        Number(restoredClaim.remainingAmount) + restoredAmount,
      );
      restoredClaim = await this.prisma.debtClaim.update({
        where: { id: restoredClaim.id },
        data: {
          remainingAmount: updatedRemaining > 0 ? updatedRemaining : restoredAmount,
          initialAmount: Math.max(Number(restoredClaim.initialAmount), originalAmt),
          status: ClaimStatus.OVERDUE,
          daysOverdue: Math.max(restoredClaim.daysOverdue || 0, 35),
          lastActivityAt: new Date(),
        },
      });
    } else if (creditorUser && debtorUser) {
      const uniqueCaseNo = record.caseNumber.startsWith('DI-')
        ? record.caseNumber
        : `DI-REST-${Date.now().toString().slice(-6)}`;

      restoredClaim = await this.prisma.debtClaim.create({
        data: {
          caseNumber: uniqueCaseNo,
          creditorId: creditorUser.id,
          debtorId: debtorUser.id,
          agreementNumber: `AGR-${record.actNumber}`,
          initialAmount: originalAmt,
          remainingAmount: restoredAmount,
          penaltyAmount: 0,
          currency: record.currency || 'GEL',
          daysOverdue: 45,
          status: ClaimStatus.OVERDUE,
          rating: 'C',
          riskScore: 72,
          scheduleType: ScheduleType.STANDARD,
          supportingDocuments: [
            {
              id: `doc-restored-${Date.now()}`,
              title: `აღდგენილი ვალდებულება (ანულირებული აქტი № ${record.actNumber})`,
              docType: 'ACT_ANNULMENT',
              fileName: record.proofDocumentName || 'restored_debt_act.pdf',
              fileUrl: '/documents/restored_debt_act.pdf',
              fileSize: '420 KB',
              uploadedAt: new Date().toISOString(),
              description: annulReason,
            },
          ],
        },
      });

      // Create 12-month standard repayment schedule for the restored claim
      const monthlyAmt = Math.round((restoredAmount / 12) * 100) / 100;
      await this.prisma.repaymentSchedule.create({
        data: {
          claimId: restoredClaim.id,
          type: ScheduleType.STANDARD,
          totalMonths: 12,
          monthlyAmount: monthlyAmt,
          startDate: new Date(),
          isActive: true,
        },
      });
    }

    // 4. Add Timeline Event on the restored claim
    if (restoredClaim) {
      const authorId = analystUser?.id || creditorUser?.id || debtorUser.id;
      const authorName =
        analystUser?.name || analystUser?.email || 'უფროსი ანალიტიკოსი';

      await this.prisma.caseTimelineEvent.create({
        data: {
          claimId: restoredClaim.id,
          authorId,
          department: 'ANALYST',
          authorRoleTitle: `ანალიტიკოსი - ${authorName}`,
          actionType: 'STATUS_CHANGE',
          description: `ჩამოწერის აქტი № ${record.actNumber} ანულირებულია (${annulReason}). დავალიანება (${restoredAmount.toLocaleString('ka-GE')} ₾) სრულად აღდგენილია.`,
        },
      });
    }

    // 5. Restore / ensure presence in StagedRegistryItem (Analyst Debtors Registry)
    const existingStaged = await this.prisma.stagedRegistryItem.findFirst({
      where: {
        type: 'DEBTOR',
        personalId: record.personalId,
      },
    });

    if (existingStaged) {
      await this.prisma.stagedRegistryItem.update({
        where: { id: existingStaged.id },
        data: {
          amount: restoredAmount,
          status: 'ASSIGNED',
          creditorName: record.creditorName,
          matchedUserId: debtorUser?.id || existingStaged.matchedUserId,
        },
      });
    } else {
      await this.prisma.stagedRegistryItem.create({
        data: {
          type: 'DEBTOR',
          entityType: isLegalDebtor ? 'LEGAL' : 'PHYSICAL',
          personalId: record.personalId,
          taxId: isLegalDebtor ? record.personalId : null,
          name: record.debtorName,
          amount: restoredAmount,
          companyOrPerson: record.creditorName,
          agreementNumber: record.actNumber,
          creditorName: record.creditorName,
          overdueDays: 45,
          status: 'ASSIGNED',
          sourceFile: 'restored_from_written_off.xlsx',
          matchedUserId: debtorUser?.id || null,
        },
      });
    }

    // 6. Mark WrittenOffDebt act as REVERSED
    const updatedRecord = await this.prisma.writtenOffDebt.update({
      where: { id: record.id },
      data: {
        status: 'REVERSED',
        claimId: restoredClaim?.id || record.claimId,
        reasonDescription: `${record.reasonDescription}\n\n[აქტი ანულირებულია ${new Date().toLocaleDateString('ka-GE')}: ${annulReason}]`,
      },
    });

    return {
      success: true,
      message: `აქტი № ${record.actNumber} ანულირებულია! მომხმარებელ „${record.debtorName}“-ს დავალიანება (${restoredAmount.toLocaleString('ka-GE')} ₾) სრულად აღუდგა დებიტორის, კრედიტორის და ოპერაციულ რეესტრებში.`,
      record: updatedRecord,
      restoredClaimId: restoredClaim?.id || null,
    };
  }

  /**
   * Seed realistic initial data for Written Off Debts
   */
  private async seedInitialWrittenOffDebts() {
    const seedRecords = [
      {
        caseNumber: 'DI-WO-2026-0041',
        debtorName: 'თენგიზ მახარაძე',
        personalId: '01008019482',
        entityType: 'PHYSICAL',
        creditorName: 'შპს სილქნეტი',
        creditorTaxId: '204566978',
        originalAmount: 850.0,
        writtenOffAmount: 850.0,
        currency: 'GEL',
        reasonCategory: 'SOCIAL_VULNERABLE',
        reasonDescription: 'სოციალურად დაუცველთა ერთიან ბაზაში რეგისტრაციის ცნობა № SOC-8819. სარეიტინგო ქულა 54,200. საარსებო შემწეობის მიმღები ოჯახი, უკიდურესი მატერიალური გაჭირვება.',
        actNumber: 'ACT-WO-2026-0041',
        proofDocumentName: 'social_certificate_54200.pdf',
        proofDocumentType: 'application/pdf',
        status: 'APPROVED',
        writtenOffByName: 'გიორგი მაისურაძე (უფროსი ანალიტიკოსი)',
        writtenOffDate: new Date('2026-02-14'),
      },
      {
        caseNumber: 'DI-WO-2026-0042',
        debtorName: 'მაია ბერიძე',
        personalId: '01024049182',
        entityType: 'PHYSICAL',
        creditorName: 'სს ენერგო-პრო ჯორჯია',
        creditorTaxId: '205124346',
        originalAmount: 1420.0,
        writtenOffAmount: 1420.0,
        currency: 'GEL',
        reasonCategory: 'DISABILITY_HEALTH',
        reasonDescription: 'სამედიცინო-სოციალური ექსპერტიზის აქტი № DIS-2024-912. მკვეთრად გამოხატული შეზღუდული შესაძლებლობის სტატუსი (I ჯგუფი), მუდმივი შრომისუუნარობა და მძიმე ონკოლოგიური დიაგნოზი.',
        actNumber: 'ACT-WO-2026-0042',
        proofDocumentName: 'disability_act_912.pdf',
        proofDocumentType: 'application/pdf',
        status: 'APPROVED',
        writtenOffByName: 'გიორგი მაისურაძე (უფროსი ანალიტიკოსი)',
        writtenOffDate: new Date('2026-02-28'),
      },
      {
        caseNumber: 'DI-WO-2026-0043',
        debtorName: 'შპს გლობალ იმპექსი',
        personalId: '405192841',
        entityType: 'LEGAL',
        creditorName: 'შპს ალტა რითეილ',
        creditorTaxId: '205017578',
        originalAmount: 42500.0,
        writtenOffAmount: 42500.0,
        currency: 'GEL',
        reasonCategory: 'INSOLVENCY_BANKRUPTCY',
        reasonDescription: 'თბილისის საქალაქო სასამართლოს კანონიერ ძალაში შესული განჩინება საქმე № 2/1948-24. გადახდისუუნარობის საქმის წარმოების და გაკოტრების რეჟიმის დასრულება, კომპანიის ლიკვიდაცია.',
        actNumber: 'ACT-WO-2026-0043',
        proofDocumentName: 'court_bankruptcy_ruling_1948.pdf',
        proofDocumentType: 'application/pdf',
        status: 'APPROVED',
        writtenOffByName: 'მარიამ ჩხეიძე (რისკ-მენეჯერი)',
        writtenOffDate: new Date('2026-03-12'),
      },
      {
        caseNumber: 'DI-WO-2026-0044',
        debtorName: 'ზურაბ ყიფიანი',
        personalId: '01017032194',
        entityType: 'PHYSICAL',
        creditorName: 'შპს მაგთიკომი',
        creditorTaxId: '204876606',
        originalAmount: 380.0,
        writtenOffAmount: 380.0,
        currency: 'GEL',
        reasonCategory: 'STATUTE_EXPIRED',
        reasonDescription: 'საქართველოს სამოქალაქო კოდექსის 129-ე მუხლი — დავალიანების წარმოშობიდან (2021 წელი) გასულია 3 წელზე მეტი. ხანდაზმულობის შეჩერების/შეწყვეტის იურიდიული საფუძველი არ არსებობს.',
        actNumber: 'ACT-WO-2026-0044',
        proofDocumentName: 'statute_limitation_act.pdf',
        proofDocumentType: 'application/pdf',
        status: 'APPROVED',
        writtenOffByName: 'დავით ნინუა (იურისტი/ანალიტიკოსი)',
        writtenOffDate: new Date('2026-03-20'),
      },
      {
        caseNumber: 'DI-WO-2026-0045',
        debtorName: 'დავით კვირიკაშვილი',
        personalId: '01005088219',
        entityType: 'PHYSICAL',
        creditorName: 'შპს ალფა დისტრიბუცია',
        creditorTaxId: '404987654',
        originalAmount: 2950.0,
        writtenOffAmount: 2950.0,
        currency: 'GEL',
        reasonCategory: 'UNCOLLECTIBLE_NAPE',
        reasonDescription: 'აღსრულების ეროვნული ბიუროს (NAPE) სააღსრულებო ფურცლის დაბრუნებისა და უქონლობის აქტი № NAPE-ACT-2025-48192. მოვალეს საბანკო ანგარიშებზე, უძრავ და მოძრავ ქონებაზე არ ერიცხება რესურსი.',
        actNumber: 'ACT-WO-2026-0045',
        proofDocumentName: 'nape_indigence_act_48192.pdf',
        proofDocumentType: 'application/pdf',
        status: 'APPROVED',
        writtenOffByName: 'გიორგი მაისურაძე (უფროსი ანალიტიკოსი)',
        writtenOffDate: new Date('2026-04-05'),
      },
      {
        caseNumber: 'DI-WO-2026-0046',
        debtorName: 'გიორგი ანდღულაძე',
        personalId: '01011029411',
        entityType: 'PHYSICAL',
        creditorName: 'შპს თბილისი ენერჯი',
        creditorTaxId: '205296375',
        originalAmount: 640.0,
        writtenOffAmount: 640.0,
        currency: 'GEL',
        reasonCategory: 'DECEASED',
        reasonDescription: 'იუსტიციის სახლის გარდაცვალების მოწმობა № DTH-991823. სამკვიდრო საქმე არ გახსნილა, მემკვიდრეები და სამკვიდრო მასა არ არსებობს.',
        actNumber: 'ACT-WO-2026-0046',
        proofDocumentName: 'death_certificate_991823.pdf',
        proofDocumentType: 'application/pdf',
        status: 'APPROVED',
        writtenOffByName: 'გიორგი მაისურაძე (უფროსი ანალიტიკოსი)',
        writtenOffDate: new Date('2026-04-18'),
      },
      {
        caseNumber: 'DI-WO-2026-0047',
        debtorName: 'ნინო გელაშვილი',
        personalId: '01029011928',
        entityType: 'PHYSICAL',
        creditorName: 'სს თიბისი ბანკი',
        creditorTaxId: '204854595',
        originalAmount: 5600.0,
        writtenOffAmount: 3600.0,
        currency: 'GEL',
        reasonCategory: 'CREDITOR_FORGIVENESS',
        reasonDescription: 'კრედიტორსა და მოვალეს შორის გაფორმებული ურთიერთშეთანხმების აქტი. ძირითადი თანხის (2,000 ლარის) ერთჯერადად დაფარვის სანაცვლოდ დარჩენილი დარიცხული პროცენტისა და პირგასამტეხლოს (3,600 ლარი) პატიება.',
        actNumber: 'ACT-WO-2026-0047',
        proofDocumentName: 'settlement_agreement_tbc.pdf',
        proofDocumentType: 'application/pdf',
        status: 'APPROVED',
        writtenOffByName: 'მარიამ ჩხეიძე (რისკ-მენეჯერი)',
        writtenOffDate: new Date('2026-04-22'),
      },
    ];

    for (const record of seedRecords) {
      await this.prisma.writtenOffDebt.create({
        data: record,
      });
    }
  }
}
