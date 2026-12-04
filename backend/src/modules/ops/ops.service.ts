import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UserRole, EntityType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { MailService } from './mail.service';
import {
  SYSTEM_PAGES,
  getDefaultPagesForRole,
  sanitizeAllowedPages,
} from '../../common/constants/system-pages';

export interface ContactPersonDto {
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  address?: string;
  relationType?: string;
}

export type EmployeeAssignableRole =
  | 'ANALYST'
  | 'OPERATOR'
  | 'FIELD_OFFICER'
  | 'LEGAL'
  | 'ACCOUNTANT'
  | 'CONTENT_MANAGER';

const EMPLOYEE_ROLES: UserRole[] = [
  UserRole.ANALYST,
  UserRole.OPERATOR,
  UserRole.FIELD_OFFICER,
  UserRole.LEGAL,
  UserRole.ACCOUNTANT,
  UserRole.CONTENT_MANAGER,
];

export interface CreateHrDto {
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
  password?: string;
}

export interface HrEmployeeDocumentDto {
  id: string;
  docType: string;
  docLabel: string;
  fileName: string;
  fileUrl: string;
  mimeType?: string;
  fileSize?: string;
  uploadedAt?: string;
  uploadedByName?: string;
}

export interface CreateHrEmployeeDto {
  email: string;
  personalId: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  gender?: 'MALE' | 'FEMALE' | string;
  photoUrl?: string;
  legalAddress?: string;
  actualAddress?: string;
  role: EmployeeAssignableRole;
  department?: string;
  phone?: string;
  internalExt?: string;
  contactPerson?: ContactPersonDto;
  documents?: HrEmployeeDocumentDto[];
}

export interface UpdateStaffDto {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  legalAddress?: string;
  actualAddress?: string;
  role?: 'HR' | EmployeeAssignableRole;
  department?: string;
  phone?: string;
  status?: string;
  internalExt?: string;
  contactPerson?: ContactPersonDto;
}

export interface UpdateHrEmployeeDossierDto {
  firstName?: string;
  lastName?: string;
  gender?: 'MALE' | 'FEMALE' | string;
  photoUrl?: string | null;
  phone?: string;
  legalAddress?: string;
  actualAddress?: string;
  department?: string;
  role?: EmployeeAssignableRole;
  contactPerson?: ContactPersonDto;
  documents?: HrEmployeeDocumentDto[];
}

export interface ApproveEmployeeAccessDto {
  allowedPages?: string[];
  role?: 'HR' | EmployeeAssignableRole;
  sendEmail?: boolean;
}

export interface UpdatePageAccessDto {
  allowedPages: string[];
  userStatus?: 'ACTIVE' | 'SUSPENDED';
  note?: string;
}

export interface UpdateHrEmploymentStatusDto {
  status: 'ACTIVE' | 'ON_LEAVE' | 'MATERNITY_LEAVE' | 'SICK_LEAVE' | 'TERMINATED';
  reason?: string;
}

@Injectable()
export class OpsService {
  private readonly logger = new Logger(OpsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  getSystemPages() {
    return SYSTEM_PAGES;
  }

  private sanitizeDocuments(docs?: HrEmployeeDocumentDto[] | null, actorName?: string) {
    if (!Array.isArray(docs)) return [];
    const cleaned: HrEmployeeDocumentDto[] = [];
    for (const item of docs) {
      if (!item || !item.fileUrl || !item.fileName) continue;
      cleaned.push({
        id: String(item.id || crypto.randomUUID()),
        docType: String(item.docType || 'OTHER').trim(),
        docLabel: String(item.docLabel || item.docType || 'დოკუმენტი').trim(),
        fileName: String(item.fileName).trim(),
        fileUrl: String(item.fileUrl).trim(),
        mimeType: item.mimeType ? String(item.mimeType) : 'application/octet-stream',
        fileSize: item.fileSize ? String(item.fileSize) : '',
        uploadedAt: item.uploadedAt ? String(item.uploadedAt) : new Date().toISOString(),
        uploadedByName: item.uploadedByName || actorName || 'HR მენეჯერი',
      });
    }
    return cleaned;
  }

  private sanitizePhotoUrl(raw?: string | null): string | null | undefined {
    if (raw === undefined) return undefined;
    if (raw === null) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    if (
      trimmed.startsWith('/uploads/') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('http://')
    ) {
      return trimmed;
    }
    throw new BadRequestException('არავალიდური პროფილის ფოტოს მისამართი');
  }

  private async saveUploadedMultipartFile(
    req: any,
    opts: {
      subdir: 'documents' | 'avatars';
      prefix: string;
      defaultName: string;
      missingFileMessage: string;
      imageOnly?: boolean;
      maxBytes?: number;
    },
  ) {
    if (typeof req.isMultipart !== 'function' || !req.isMultipart()) {
      throw new BadRequestException('მოთხოვნა უნდა იყოს multipart/form-data ფორმატში');
    }

    let originalName = opts.defaultName;
    let mimeType = 'application/octet-stream';
    let buffer: Buffer | null = null;

    for await (const part of req.parts()) {
      if (part.type === 'file') {
        originalName = part.filename || opts.defaultName;
        mimeType = part.mimetype || 'application/octet-stream';
        buffer = await part.toBuffer();
        break;
      }
    }

    if (!buffer || buffer.length === 0) {
      throw new BadRequestException(opts.missingFileMessage);
    }

    const ext = path.extname(originalName) || (opts.imageOnly ? '.jpg' : '.pdf');
    if (opts.imageOnly) {
      const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
      const isImageMime = mimeType.toLowerCase().startsWith('image/');
      const isImageExt = allowedExts.includes(ext.toLowerCase());
      if (!isImageMime && !isImageExt) {
        throw new BadRequestException('დაშვებულია მხოლოდ სურათის ფაილები (JPG, PNG, WEBP, GIF)');
      }
    }

    if (opts.maxBytes && buffer.length > opts.maxBytes) {
      throw new BadRequestException('ფაილის ზომა აღემატება დაშვებულ ლიმიტს');
    }

    const uploadsDir = path.resolve(process.cwd(), 'backend', 'uploads', opts.subdir);
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const safeBase = path
      .basename(originalName, ext)
      .replace(/[^a-zA-Z0-9_\u10A0-\u10FF-]/g, '_');
    const uniqueFileName = `${opts.prefix}_${Date.now()}_${safeBase}${ext}`;
    const filePath = path.join(uploadsDir, uniqueFileName);

    await fs.promises.writeFile(filePath, buffer);

    const sizeBytes = buffer.length;
    const fileSize =
      sizeBytes >= 1024 * 1024
        ? `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`
        : sizeBytes >= 1024
        ? `${(sizeBytes / 1024).toFixed(1)} KB`
        : `${sizeBytes} B`;

    return {
      fileUrl: `/uploads/${opts.subdir}/${uniqueFileName}`,
      fileName: originalName,
      mimeType,
      fileSize,
    };
  }

  async saveUploadedHrDocument(req: any) {
    return this.saveUploadedMultipartFile(req, {
      subdir: 'documents',
      prefix: 'hrdoc',
      defaultName: 'hr_document.pdf',
      missingFileMessage: 'დოკუმენტის ფაილი არ არის არჩეული',
    });
  }

  async saveUploadedHrPhoto(req: any) {
    return this.saveUploadedMultipartFile(req, {
      subdir: 'avatars',
      prefix: 'hrphoto',
      defaultName: 'profile_photo.jpg',
      missingFileMessage: 'პროფილის ფოტოს ფაილი არ არის არჩეული',
      imageOnly: true,
      maxBytes: 10 * 1024 * 1024,
    });
  }

  private generateOneTimePassword(): string {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnpqrstuvwxyz';
    const digits = '23456789';
    const symbols = '!@#$%';
    const all = upper + lower + digits + symbols;
    const pick = (pool: string) => pool[crypto.randomInt(0, pool.length)];
    const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
    for (let i = 0; i < 6; i++) {
      chars.push(pick(all));
    }
    for (let i = chars.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return `Db!${chars.join('').slice(0, 7)}`;
  }

  private resolveActorName(actor: any, fallback = 'სისტემის ადმინისტრატორი'): string {
    return (
      actor?.staffProfile?.fullName ||
      (actor?.individualProfile
        ? `${actor.individualProfile.firstName || ''} ${actor.individualProfile.lastName || ''}`.trim()
        : '') ||
      actor?.name ||
      actor?.email ||
      fallback
    );
  }

  private async upsertContactPerson(
    userId: string,
    staffProfileId: string | undefined,
    cp?: ContactPersonDto,
  ) {
    if (!cp || !cp.firstName?.trim() || !cp.lastName?.trim() || !cp.phone?.trim() || !staffProfileId) {
      return null;
    }

    const existingCP = await this.prisma.contactPerson.findFirst({
      where: { staffProfileId },
    });

    if (existingCP) {
      return this.prisma.contactPerson.update({
        where: { id: existingCP.id },
        data: {
          firstName: cp.firstName.trim(),
          lastName: cp.lastName.trim(),
          phone: cp.phone.trim(),
          email: cp.email?.trim() || null,
          address: cp.address?.trim() || null,
          relationType: cp.relationType?.trim() || 'EMERGENCY',
        },
      });
    }

    return this.prisma.contactPerson.create({
      data: {
        firstName: cp.firstName.trim(),
        lastName: cp.lastName.trim(),
        phone: cp.phone.trim(),
        email: cp.email?.trim() || null,
        address: cp.address?.trim() || null,
        relationType: cp.relationType?.trim() || 'EMERGENCY',
        staffProfileId,
        userId,
      },
    });
  }

  private formatStaffMember(u: any) {
    const fn = u.staffProfile?.firstName || u.individualProfile?.firstName || '';
    const ln = u.staffProfile?.lastName || u.individualProfile?.lastName || '';
    const fullName =
      u.staffProfile?.fullName || (fn && ln ? `${fn} ${ln}` : u.email.split('@')[0]);
    const cp = u.staffProfile?.contactPersons?.[0] || null;
    const employmentStatus = u.staffProfile?.status || (u.status === 'PENDING_ADMIN_APPROVAL' ? 'PENDING_APPROVAL' : 'ACTIVE');

    const recommendations = ((u as any).staffRecommendations || []).map((r: any) => {
      const a = r.author?.staffProfile || r.author?.individualProfile;
      const authorName = a
        ? `${a.firstName || ''} ${a.lastName || ''}`.trim()
        : r.author?.email;
      return {
        id: r.id,
        rating: r.rating,
        title: r.title,
        notes: r.notes || r.comment,
        comment: r.comment,
        recommendedAction: r.recommendedAction,
        actionRequired: r.actionRequired,
        createdAt: r.createdAt,
        authorName: authorName || 'ანალიტიკოსი',
        authorEmail: r.author?.email,
      };
    });

    const allowedPages = Array.isArray(u.allowedPages) ? u.allowedPages : [];
    const needsAccessRevocation =
      employmentStatus === 'TERMINATED' &&
      (allowedPages.length > 0 || u.status === 'ACTIVE');

    return {
      id: u.id,
      email: u.email,
      personalId: u.personalId,
      role: u.role,
      status: u.status,
      employmentStatus,
      allowedPages,
      mustChangePassword: Boolean(u.mustChangePassword),
      needsAccessRevocation,
      phone: u.phone,
      isRsVerified: u.isRsVerified,
      createdAt: u.createdAt,
      fullName,
      firstName: fn,
      lastName: ln,
      gender: u.staffProfile?.gender || null,
      photoUrl: u.staffProfile?.photoUrl || null,
      legalAddress: u.staffProfile?.legalAddress || u.individualProfile?.legalAddress || '',
      actualAddress: u.staffProfile?.actualAddress || u.individualProfile?.actualAddress || '',
      department: this.normalizeDepartmentLabel(u.staffProfile?.department, u.role),
      internalExt: u.staffProfile?.internalExt || '—',
      documents: Array.isArray(u.staffProfile?.documents) ? u.staffProfile.documents : [],
      joinedDate: u.staffProfile?.joinedDate || u.createdAt,
      registeredByHrId: u.staffProfile?.registeredByHrId || null,
      registeredByHrName: u.staffProfile?.registeredByHrName || null,
      approvedByAdminId: u.staffProfile?.approvedByAdminId || null,
      approvedByAdminName: u.staffProfile?.approvedByAdminName || null,
      approvedAt: u.staffProfile?.approvedAt || null,
      credentialsSentAt: u.staffProfile?.credentialsSentAt || null,
      terminatedByHrId: u.staffProfile?.terminatedByHrId || null,
      terminatedByHrName: u.staffProfile?.terminatedByHrName || null,
      terminatedAt: u.staffProfile?.terminatedAt || null,
      terminationReason: u.staffProfile?.terminationReason || null,
      accessRevokedAt: u.staffProfile?.accessRevokedAt || null,
      accessRevokedByName: u.staffProfile?.accessRevokedByName || null,
      staffProfile: u.staffProfile
        ? {
            ...u.staffProfile,
            fullName,
          }
        : null,
      recommendations,
      contactPerson: cp
        ? {
            id: cp.id,
            firstName: cp.firstName,
            lastName: cp.lastName,
            phone: cp.phone,
            email: cp.email,
            address: cp.address,
            relationType: cp.relationType,
          }
        : null,
    };
  }

  /**
   * List staff members with hierarchical visibility filtering.
   */
  async getStaffMembers(options: { includeAdmins?: boolean; includeHr?: boolean } = {}) {
    const roles: UserRole[] = [...EMPLOYEE_ROLES];
    if (options.includeHr !== false) roles.push(UserRole.HR);
    if (options.includeAdmins) roles.push(UserRole.ADMIN);

    const users = await this.prisma.user.findMany({
      where: { role: { in: roles } },
      include: {
        staffProfile: {
          include: { contactPersons: true },
        },
        individualProfile: true,
        staffRecommendations: {
          orderBy: { createdAt: 'desc' },
          include: {
            author: {
              include: { staffProfile: true, individualProfile: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return users.map((u) => this.formatStaffMember(u));
  }

  /**
   * Level 1 -> Level 2: Admin creates an HR manager account.
   */
  async createHrManager(dto: CreateHrDto, adminUser: any) {
    const cleanEmail = dto.email?.trim().toLowerCase();
    const cleanPin = dto.personalId?.trim();
    if (!cleanEmail || !cleanPin || !dto.firstName?.trim() || !dto.lastName?.trim()) {
      throw new BadRequestException('სახელი, გვარი, ელფოსტა და პირადი ნომერი სავალდებულოა');
    }
    if (!/^\d{11}$/.test(cleanPin)) {
      throw new BadRequestException('პირადი ნომერი უნდა შედგებოდეს ზუსტად 11 ციფრისგან');
    }

    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email: cleanEmail }, { personalId: cleanPin }] },
    });
    if (existing) {
      throw new BadRequestException('მითითებული ელფოსტით ან პირადი ნომრით მომხმარებელი უკვე არსებობს');
    }

    const adminName = this.resolveActorName(adminUser);
    const fullName = `${dto.firstName.trim()} ${dto.lastName.trim()}`;
    const allowedPages =
      dto.allowedPages && dto.allowedPages.length > 0
        ? sanitizeAllowedPages(dto.allowedPages)
        : getDefaultPagesForRole(UserRole.HR);

    const rawOneTimePassword = dto.password?.trim() || this.generateOneTimePassword();
    const passwordHash = await bcrypt.hash(rawOneTimePassword, 10);
    const actualAddr = dto.actualAddress?.trim() || dto.legalAddress?.trim() || 'თბილისი';

    const created = await this.prisma.user.create({
      data: {
        email: cleanEmail,
        passwordHash,
        personalId: cleanPin,
        entityType: EntityType.PHYSICAL,
        role: UserRole.HR,
        phone: dto.phone?.trim() || null,
        status: 'ACTIVE',
        isRsVerified: true,
        allowedPages,
        mustChangePassword: true,
        individualProfile: {
          create: {
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            legalAddress: dto.legalAddress?.trim() || 'თბილისი',
            actualAddress: actualAddr,
          },
        },
        staffProfile: {
          create: {
            fullName,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            legalAddress: dto.legalAddress?.trim() || null,
            actualAddress: actualAddr,
            department: dto.department?.trim() || this.getDefaultDepartment(UserRole.HR),
            internalExt: `${Math.floor(100 + Math.random() * 899)}`,
            status: 'ACTIVE',
            approvedByAdminId: adminUser?.id || null,
            approvedByAdminName: adminName,
            approvedAt: new Date(),
            credentialsSentAt: new Date(),
          },
        },
      },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    const emailDelivery =
      dto.sendEmail !== false
        ? await this.mailService.sendOneTimeCredentialsEmail({
            toEmail: created.email,
            recipientName: fullName,
            personalId: created.personalId,
            roleTitle: 'HR მენეჯერი',
            oneTimePassword: rawOneTimePassword,
            allowedPages,
            sentByUserId: adminUser?.id,
            sentByName: adminName,
          })
        : null;

    await this.prisma.auditLog.create({
      data: {
        userId: adminUser?.id || created.id,
        action: 'ADMIN_CREATE_HR',
        entity: 'USER',
        entityId: created.id,
        metadata: { email: created.email, allowedPages, createdBy: adminName },
      },
    });

    return {
      success: true,
      message: `HR მენეჯერი ${fullName} დარეგისტრირდა და ერთჯერადი მონაცემები გაიგზავნა!`,
      user: this.formatStaffMember(created),
      tempPassword: rawOneTimePassword,
      emailDelivery,
    };
  }

  /**
   * Level 2 -> Level 3: HR registers a regular operational employee WITHOUT login access.
   * Admin must later approve, assign allowedPages, and dispatch one-time credentials via email.
   */
  async createEmployeeByHr(dto: CreateHrEmployeeDto, hrUser: any) {
    const cleanEmail = dto.email?.trim().toLowerCase();
    const cleanPin = dto.personalId?.trim();
    if (!cleanEmail || !cleanPin) {
      throw new BadRequestException('ელფოსტა და პირადი ნომერი სავალდებულოა');
    }
    if (!/^\d{11}$/.test(cleanPin)) {
      throw new BadRequestException('პირადი ნომერი უნდა შედგებოდეს ზუსტად 11 ციფრისგან');
    }

    if ((dto.role as string) === 'ADMIN' || (dto.role as string) === 'HR') {
      throw new ForbiddenException(
        'HR-ს არ აქვს ADMIN ან HR როლის რეგისტრაციის უფლება — იერარქიით HR არეგისტრირებს მხოლოდ თანამშრომლებს',
      );
    }

    const targetRole = UserRole[dto.role];
    if (!targetRole || !EMPLOYEE_ROLES.includes(targetRole)) {
      throw new BadRequestException('არავალიდური თანამშრომლის როლი');
    }

    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email: cleanEmail }, { personalId: cleanPin }] },
    });
    if (existing) {
      throw new BadRequestException('მითითებული ელფოსტით ან პირადი ნომრით მომხმარებელი უკვე არსებობს');
    }

    const rawFirst = dto.firstName?.trim() || '';
    const rawLast = dto.lastName?.trim() || '';
    const fullName =
      rawFirst && rawLast
        ? `${rawFirst} ${rawLast}`
        : dto.fullName?.trim() || cleanEmail.split('@')[0];
    const firstName = rawFirst || fullName.split(' ')[0] || '';
    const lastName = rawLast || fullName.split(' ').slice(1).join(' ') || '';
    const legalAddr = dto.legalAddress?.trim() || null;
    const actualAddr = dto.actualAddress?.trim() || legalAddr || 'თბილისი';
    const hrName = this.resolveActorName(hrUser, 'HR მენეჯერი');
    const cleanGender =
      dto.gender === 'MALE' || dto.gender === 'FEMALE' ? dto.gender : null;
    const cleanPhotoUrl = this.sanitizePhotoUrl(dto.photoUrl) ?? null;
    const cleanDocs = this.sanitizeDocuments(dto.documents, hrName);
    const idCardDoc = cleanDocs.find((d) => d.docType === 'ID_CARD');

    const newUser = await this.prisma.user.create({
      data: {
        email: cleanEmail,
        passwordHash: null, // Activated only when Admin approves and generates one-time password
        personalId: cleanPin,
        entityType: EntityType.PHYSICAL,
        role: targetRole,
        phone: dto.phone?.trim() || null,
        status: 'PENDING_ADMIN_APPROVAL',
        isRsVerified: true,
        allowedPages: [],
        mustChangePassword: false,
        individualProfile: {
          create: {
            firstName,
            lastName,
            legalAddress: legalAddr,
            actualAddress: actualAddr,
          },
        },
        staffProfile: {
          create: {
            fullName,
            firstName,
            lastName,
            gender: cleanGender,
            photoUrl: cleanPhotoUrl,
            legalAddress: legalAddr,
            actualAddress: actualAddr,
            department: dto.department?.trim() || this.getDefaultDepartment(targetRole),
            internalExt: dto.internalExt || `${Math.floor(100 + Math.random() * 899)}`,
            idCardCopyUrl: idCardDoc?.fileUrl || null,
            documents: cleanDocs as any,
            status: 'PENDING_APPROVAL',
            registeredByHrId: hrUser?.id || null,
            registeredByHrName: hrName,
          },
        },
      },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    await this.upsertContactPerson(newUser.id, newUser.staffProfile?.id, dto.contactPerson);

    await this.prisma.auditLog.create({
      data: {
        userId: hrUser?.id || newUser.id,
        action: 'HR_REGISTER_EMPLOYEE',
        entity: 'USER',
        entityId: newUser.id,
        metadata: {
          email: newUser.email,
          role: targetRole,
          registeredByHr: hrName,
        },
      },
    });

    const refreshed = await this.prisma.user.findUnique({
      where: { id: newUser.id },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    return {
      success: true,
      message: `თანამშრომელი ${fullName} დარეგისტრირდა HR-ის მიერ და გადაეცა ადმინისტრატორს დასადასტურებლად!`,
      user: this.formatStaffMember(refreshed),
    };
  }

  /**
   * Admin approves HR-registered employee (or re-issues credentials),
   * assigns specific allowedPages, generates a one-time password, and sends it via email.
   */
  async approveAndIssueCredentials(
    id: string,
    dto: ApproveEmployeeAccessDto,
    adminUser: any,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    if (!user) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException(
        'ადმინისტრატორების მართვა ხდება მხოლოდ სუპერადმინის კოდის დონეზე (CLI manage-admins)',
      );
    }

    const nextRole = dto.role && UserRole[dto.role] ? UserRole[dto.role] : user.role;
    const requestedPages = sanitizeAllowedPages(dto.allowedPages);
    const finalPages =
      requestedPages.length > 0 ? requestedPages : getDefaultPagesForRole(nextRole);

    const oneTimePassword = this.generateOneTimePassword();
    const passwordHash = await bcrypt.hash(oneTimePassword, 10);
    const adminName = this.resolveActorName(adminUser);

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        role: nextRole,
        passwordHash,
        status: 'ACTIVE',
        allowedPages: finalPages,
        mustChangePassword: true,
        staffProfile: {
          upsert: {
            create: {
              fullName:
                user.staffProfile?.fullName ||
                `${user.individualProfile?.firstName || ''} ${user.individualProfile?.lastName || ''}`.trim() ||
                user.email,
              department: this.getDefaultDepartment(nextRole),
              status: 'ACTIVE',
              approvedByAdminId: adminUser?.id || null,
              approvedByAdminName: adminName,
              approvedAt: new Date(),
              credentialsSentAt: new Date(),
            },
            update: {
              department:
                dto.role && dto.role !== user.role
                  ? this.getDefaultDepartment(nextRole)
                  : undefined,
              status: user.staffProfile?.status === 'TERMINATED' ? 'TERMINATED' : 'ACTIVE',
              approvedByAdminId: adminUser?.id || null,
              approvedByAdminName: adminName,
              approvedAt: new Date(),
              credentialsSentAt: new Date(),
              accessRevokedAt: null,
              accessRevokedByName: null,
            },
          },
        },
      },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    const fullName = updated.staffProfile?.fullName || updated.email;
    const emailDelivery =
      dto.sendEmail !== false
        ? await this.mailService.sendOneTimeCredentialsEmail({
            toEmail: updated.email,
            recipientName: fullName,
            personalId: updated.personalId,
            roleTitle: this.getRoleTitleKa(updated.role),
            oneTimePassword,
            allowedPages: finalPages,
            sentByUserId: adminUser?.id,
            sentByName: adminName,
          })
        : null;

    await this.prisma.auditLog.create({
      data: {
        userId: adminUser?.id || id,
        action: 'ADMIN_APPROVE_AND_SEND_CREDENTIALS',
        entity: 'USER',
        entityId: id,
        metadata: {
          email: updated.email,
          role: updated.role,
          allowedPages: finalPages,
          deliveryStatus: emailDelivery?.deliveryStatus || 'SKIPPED',
          approvedBy: adminName,
        },
      },
    });

    return {
      success: true,
      message: `${fullName} დადასტურდა! ერთჯერადი ლოგინი და პაროლი გაეგზავნა მისამართზე ${updated.email}.`,
      user: this.formatStaffMember(updated),
      tempPassword: oneTimePassword,
      emailDelivery,
    };
  }

  /**
   * Admin grants/revokes access to specific pages (and can suspend or restore login access).
   */
  async updatePageAccessByAdmin(id: string, dto: UpdatePageAccessDto, adminUser: any) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { staffProfile: true },
    });
    if (!user) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }
    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException(
        'ადმინისტრატორის უფლებების შეცვლა ვებ-პანელიდან დაუშვებელია — გამოიყენეთ სუპერადმინის CLI',
      );
    }

    const cleanedPages = sanitizeAllowedPages(dto.allowedPages);
    const adminName = this.resolveActorName(adminUser);
    const nextUserStatus = dto.userStatus || (cleanedPages.length === 0 ? 'SUSPENDED' : user.status === 'SUSPENDED' ? 'ACTIVE' : user.status);
    const isRevokedAll = cleanedPages.length === 0 || nextUserStatus === 'SUSPENDED';

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        allowedPages: cleanedPages,
        status: nextUserStatus,
        staffProfile: user.staffProfile
          ? {
              update: {
                accessRevokedAt: isRevokedAll ? new Date() : null,
                accessRevokedByName: isRevokedAll ? adminName : null,
              },
            }
          : undefined,
      },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: adminUser?.id || id,
        action: 'ADMIN_UPDATE_PAGE_ACCESS',
        entity: 'USER',
        entityId: id,
        metadata: {
          allowedPages: cleanedPages,
          userStatus: nextUserStatus,
          note: dto.note || null,
          updatedBy: adminName,
        },
      },
    });

    return {
      success: true,
      message: isRevokedAll
        ? 'თანამშრომლის წვდომები შეწყვეტილია ადმინისტრატორის მიერ.'
        : `გვერდებზე წვდომა განახლდა (${cleanedPages.length} გვერდი).`,
      user: this.formatStaffMember(updated),
    };
  }

  /**
   * HR updates employment status ONLY (e.g., ACTIVE -> TERMINATED „გაშვებული“).
   * Does NOT alter User.allowedPages or User.status directly; Admin handles actual page revocation.
   */
  async updateEmploymentStatusByHr(
    id: string,
    dto: UpdateHrEmploymentStatusDto,
    hrUser: any,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { staffProfile: true, individualProfile: true },
    });
    if (!user) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }
    if (user.role === UserRole.ADMIN || user.role === UserRole.HR) {
      throw new ForbiddenException('HR-ს არ შეუძლია ადმინისტრატორის ან HR-ის სტატუსის შეცვლა');
    }

    const allowedStatuses = [
      'ACTIVE',
      'ON_LEAVE',
      'MATERNITY_LEAVE',
      'SICK_LEAVE',
      'TERMINATED',
    ];
    if (!allowedStatuses.includes(dto.status)) {
      throw new BadRequestException(
        'დასაშვები სტატუსები: ACTIVE, ON_LEAVE, MATERNITY_LEAVE, SICK_LEAVE, TERMINATED',
      );
    }

    const hrName = this.resolveActorName(hrUser, 'HR მენეჯერი');
    const isTerminated = dto.status === 'TERMINATED';

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        staffProfile: {
          upsert: {
            create: {
              fullName:
                `${user.individualProfile?.firstName || ''} ${user.individualProfile?.lastName || ''}`.trim() ||
                user.email,
              department: this.getDefaultDepartment(user.role),
              status: dto.status,
              terminatedByHrId: isTerminated ? hrUser?.id || null : null,
              terminatedByHrName: isTerminated ? hrName : null,
              terminatedAt: isTerminated ? new Date() : null,
              terminationReason: isTerminated ? dto.reason?.trim() || null : null,
            },
            update: {
              status: dto.status,
              terminatedByHrId: isTerminated ? hrUser?.id || null : null,
              terminatedByHrName: isTerminated ? hrName : null,
              terminatedAt: isTerminated ? new Date() : null,
              terminationReason: isTerminated ? dto.reason?.trim() || null : null,
            },
          },
        },
      },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: hrUser?.id || id,
        action: 'HR_UPDATE_EMPLOYMENT_STATUS',
        entity: 'STAFF_PROFILE',
        entityId: id,
        metadata: {
          employmentStatus: dto.status,
          reason: dto.reason || null,
          updatedByHr: hrName,
        },
      },
    });

    const statusMessageMap: Record<string, string> = {
      TERMINATED:
        'თანამშრომლის HR სტატუსი შეიცვალა „გაშვებულზე“. გვერდებზე წვდომის შეწყვეტას განახორციელებს ადმინისტრატორი.',
      ON_LEAVE: 'თანამშრომლის HR სტატუსი შეიცვალა „შვებულებაში“.',
      MATERNITY_LEAVE: 'თანამშრომლის HR სტატუსი შეიცვალა „დეკრეტში (დეკრეტი)“.',
      SICK_LEAVE: 'თანამშრომლის HR სტატუსი შეიცვალა „ბიულეტენზე (ბიულეტინი)“.',
      ACTIVE: 'თანამშრომლის HR სტატუსი განახლდა „აქტიურზე (მომუშავე)“.',
    };

    return {
      success: true,
      message: statusMessageMap[dto.status] || 'თანამშრომლის HR სტატუსი განახლდა.',
      user: this.formatStaffMember(updated),
    };
  }

  /**
   * HR edits employee dossier details (addresses, phone, department, contact person) — never touches role/access.
   */
  async updateHrEmployeeDossier(
    id: string,
    dto: UpdateHrEmployeeDossierDto,
    hrUser: any,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { staffProfile: true, individualProfile: true },
    });
    if (!user) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }
    if (user.role === UserRole.ADMIN || user.role === UserRole.HR) {
      throw new ForbiddenException('HR-ს არ შეუძლია ADMIN ან HR პროფილის რედაქტირება');
    }

    const firstName = dto.firstName !== undefined ? dto.firstName.trim() : user.staffProfile?.firstName;
    const lastName = dto.lastName !== undefined ? dto.lastName.trim() : user.staffProfile?.lastName;
    const fullName =
      firstName && lastName ? `${firstName} ${lastName}` : user.staffProfile?.fullName || user.email;
    const hrName = this.resolveActorName(hrUser, 'HR მენეჯერი');
    const nextGender =
      dto.gender === 'MALE' || dto.gender === 'FEMALE'
        ? dto.gender
        : undefined;
    const nextPhotoUrl = this.sanitizePhotoUrl(dto.photoUrl);
    const hasDocsUpdate = Array.isArray(dto.documents);
    const cleanDocs = hasDocsUpdate ? this.sanitizeDocuments(dto.documents, hrName) : undefined;
    const idCardDoc = cleanDocs?.find((d) => d.docType === 'ID_CARD');

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: {
        role: dto.role && EMPLOYEE_ROLES.includes(UserRole[dto.role]) ? UserRole[dto.role] : undefined,
        phone: dto.phone !== undefined ? dto.phone.trim() : undefined,
        staffProfile: {
          upsert: {
            create: {
              fullName,
              firstName: firstName || null,
              lastName: lastName || null,
              gender: nextGender || null,
              photoUrl: nextPhotoUrl ?? null,
              legalAddress: dto.legalAddress?.trim() || null,
              actualAddress: dto.actualAddress?.trim() || null,
              department: dto.department?.trim() || this.getDefaultDepartment(user.role),
              idCardCopyUrl: idCardDoc?.fileUrl || null,
              documents: (cleanDocs || []) as any,
            },
            update: {
              fullName,
              firstName: firstName !== undefined ? firstName : undefined,
              lastName: lastName !== undefined ? lastName : undefined,
              gender: nextGender,
              photoUrl: nextPhotoUrl !== undefined ? nextPhotoUrl : undefined,
              legalAddress: dto.legalAddress !== undefined ? dto.legalAddress.trim() : undefined,
              actualAddress: dto.actualAddress !== undefined ? dto.actualAddress.trim() : undefined,
              department: dto.department !== undefined ? dto.department.trim() : undefined,
              idCardCopyUrl: idCardDoc ? idCardDoc.fileUrl : undefined,
              documents: hasDocsUpdate ? (cleanDocs as any) : undefined,
            },
          },
        },
      },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    await this.upsertContactPerson(updatedUser.id, updatedUser.staffProfile?.id, dto.contactPerson);

    await this.prisma.auditLog.create({
      data: {
        userId: hrUser?.id || id,
        action: 'HR_UPDATE_EMPLOYEE_DOSSIER',
        entity: 'STAFF_PROFILE',
        entityId: id,
      },
    });

    return {
      success: true,
      message: 'თანამშრომლის დოსიე განახლდა',
      user: this.formatStaffMember(updatedUser),
    };
  }

  /**
   * Admin updates non-ADMIN staff metadata/status.
   */
  async updateStaffMember(id: string, dto: UpdateStaffDto, adminUser?: any) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { staffProfile: true, individualProfile: true },
    });

    if (!user) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }
    if (user.role === UserRole.ADMIN || (dto.role as string) === 'ADMIN') {
      throw new BadRequestException(
        'ადმინისტრატორების რედაქტირება ან როლის მინიჭება ხორციელდება მხოლოდ სუპერადმინის კოდის დონეზე (CLI manage-admins)',
      );
    }

    const firstName = dto.firstName !== undefined ? dto.firstName.trim() : user.staffProfile?.firstName;
    const lastName = dto.lastName !== undefined ? dto.lastName.trim() : user.staffProfile?.lastName;
    const fullName =
      dto.fullName !== undefined
        ? dto.fullName.trim()
        : firstName && lastName
          ? `${firstName} ${lastName}`
          : undefined;

    const updatedUser = await this.prisma.user.update({
      where: { id },
      data: {
        role: dto.role ? UserRole[dto.role] : undefined,
        phone: dto.phone !== undefined ? dto.phone : undefined,
        status: dto.status !== undefined ? dto.status : undefined,
        staffProfile: {
          upsert: {
            create: {
              fullName: fullName || user.email,
              firstName: firstName || null,
              lastName: lastName || null,
              legalAddress: dto.legalAddress !== undefined ? dto.legalAddress : null,
              actualAddress: dto.actualAddress !== undefined ? dto.actualAddress : null,
              department: dto.department || this.getDefaultDepartment(dto.role || user.role),
              internalExt: dto.internalExt || '100',
              status: dto.status || 'ACTIVE',
            },
            update: {
              fullName: fullName !== undefined ? fullName : undefined,
              firstName: firstName !== undefined ? firstName : undefined,
              lastName: lastName !== undefined ? lastName : undefined,
              legalAddress: dto.legalAddress !== undefined ? dto.legalAddress : undefined,
              actualAddress: dto.actualAddress !== undefined ? dto.actualAddress : undefined,
              department: dto.department !== undefined ? dto.department : undefined,
              internalExt: dto.internalExt !== undefined ? dto.internalExt : undefined,
            },
          },
        },
      },
      include: {
        staffProfile: { include: { contactPersons: true } },
        individualProfile: true,
      },
    });

    await this.upsertContactPerson(updatedUser.id, updatedUser.staffProfile?.id, dto.contactPerson);

    if (adminUser?.id) {
      await this.prisma.auditLog.create({
        data: {
          userId: adminUser.id,
          action: 'ADMIN_UPDATE_STAFF',
          entity: 'USER',
          entityId: id,
        },
      });
    }

    return {
      success: true,
      message: 'თანამშრომლის მონაცემები წარმატებით განახლდა',
      user: this.formatStaffMember(updatedUser),
    };
  }

  /**
   * Delete non-ADMIN staff member (Admins are deleted strictly via Superadmin CLI).
   */
  async deleteStaffMember(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }

    if (user.role === UserRole.ADMIN) {
      throw new BadRequestException(
        'ადმინისტრატორის წაშლა ვებ-პანელიდან დაუშვებელია — გამოიყენეთ სუპერადმინის კოდის CLI (npm run admin:delete)',
      );
    }

    await this.prisma.user.delete({ where: { id } });

    return {
      success: true,
      message: 'თანამშრომელი წარმატებით წაიშალა სისტემიდან',
    };
  }

  async getEmailLogs() {
    return this.prisma.emailOutbox.findMany({
      orderBy: { createdAt: 'desc' },
      take: 60,
    });
  }

  async getOpsStats() {
    const [staffCount, pendingApprovalCount, terminatedCount, usersCount, claimsCount] =
      await Promise.all([
        this.prisma.user.count({
          where: { role: { in: [UserRole.HR, ...EMPLOYEE_ROLES, UserRole.ADMIN] } },
        }),
        this.prisma.user.count({
          where: { status: 'PENDING_ADMIN_APPROVAL' },
        }),
        this.prisma.staffProfile.count({
          where: { status: 'TERMINATED' },
        }),
        this.prisma.user.count(),
        this.prisma.debtClaim.count(),
      ]);

    return {
      staffCount,
      pendingApprovalCount,
      terminatedCount,
      usersCount,
      activeClaimsCount: claimsCount,
      serverTime: new Date().toISOString(),
    };
  }

  private getRoleTitleKa(role: UserRole | string): string {
    switch (role) {
      case UserRole.HR:
      case 'HR':
        return 'HR მენეჯერი';
      case UserRole.ANALYST:
      case 'ANALYST':
        return 'ანალიტიკოსი';
      case UserRole.OPERATOR:
      case 'OPERATOR':
        return 'კრედიტ მენეჯერი';
      case UserRole.FIELD_OFFICER:
      case 'FIELD_OFFICER':
        return 'ვიზიტორი';
      case UserRole.LEGAL:
      case 'LEGAL':
        return 'იურისტი';
      case UserRole.ACCOUNTANT:
      case 'ACCOUNTANT':
        return 'მთავარი ბუღალტერი';
      case UserRole.CONTENT_MANAGER:
      case 'CONTENT_MANAGER':
        return 'კონტენტ მენეჯერი';
      default:
        return String(role);
    }
  }

  private normalizeDepartmentLabel(rawDept: string | null | undefined, role: UserRole | string): string {
    const cleaned = (rawDept || '').trim();
    if (!cleaned) return this.getDefaultDepartment(role);
    const map: Record<string, string> = {
      'it & security': 'სისტემური ადმინისტრატორი',
      'მენეჯმენტი & it ადმინისტრირება': 'სისტემური ადმინისტრატორი',
      'მენეჯმენტი და ადმინისტრირება': 'სისტემური ადმინისტრატორი',
      'ადამიანური რესურსები (hr)': 'HR მენეჯერი',
      'ადამიანური რესურსების მართვა (hr)': 'HR მენეჯერი',
      'ადამიანური რესურსები': 'HR მენეჯერი',
      'risk analysis & underwriting': 'ანალიტიკოსი',
      'რისკების ანალიტიკა & რეესტრი': 'ანალიტიკოსი',
      'ანალიტიკა და რეესტრი': 'ანალიტიკოსი',
      'call center': 'კრედიტ მენეჯერი',
      'call center & crm': 'კრედიტ მენეჯერი',
      'call center supervisor': 'კრედიტ მენეჯერი',
      'ქოლ-ცენტრი & მოლაპარაკებები (crm)': 'კრედიტ მენეჯერი',
      'ქოლ-ცენტრი და მოლაპარაკებები': 'კრედიტ მენეჯერი',
      'legal & court enforcement': 'იურისტი',
      'litigation & court representation': 'იურისტი',
      'იურიდიული დეპარტამენტი & სააღსრულებო': 'იურისტი',
      'იურიდიული და სააღსრულებო': 'იურისტი',
      'field visits & inspection': 'ვიზიტორი',
      'საველე მონიტორინგი & ინსპექცია': 'ვიზიტორი',
      'მონიტორინგი და ინსპექცია': 'ვიზიტორი',
      'financial & accounting': 'მთავარი ბუღალტერი',
      'ფინანსური აღრიცხვა & ბუღალტერია': 'მთავარი ბუღალტერი',
      'ფინანსები და ბუღალტერია': 'მთავარი ბუღალტერი',
      'საიტის კონტენტი & მედია მართვა (cms)': 'კონტენტ მენეჯერი',
      'კონტენტი და მედია': 'კონტენტ მენეჯერი',
    };
    return map[cleaned.toLowerCase()] || cleaned;
  }

  private getDefaultDepartment(role: UserRole | string): string {
    switch (role) {
      case UserRole.ADMIN:
      case 'ADMIN':
        return 'სისტემური ადმინისტრატორი';
      case UserRole.HR:
      case 'HR':
        return 'HR მენეჯერი';
      case UserRole.ANALYST:
      case 'ANALYST':
        return 'ანალიტიკოსი';
      case UserRole.OPERATOR:
      case 'OPERATOR':
        return 'კრედიტ მენეჯერი';
      case UserRole.FIELD_OFFICER:
      case 'FIELD_OFFICER':
        return 'ვიზიტორი';
      case UserRole.LEGAL:
      case 'LEGAL':
        return 'იურისტი';
      case UserRole.ACCOUNTANT:
      case 'ACCOUNTANT':
        return 'მთავარი ბუღალტერი';
      case UserRole.CONTENT_MANAGER:
      case 'CONTENT_MANAGER':
        return 'კონტენტ მენეჯერი';
      default:
        return String(role);
    }
  }
}
