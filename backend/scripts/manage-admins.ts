/**
 * ============================================================================
 * Debitinfo.GE Superadmin CLI / Code-Level Administrator Management Tool
 * ============================================================================
 * System Administrators (UserRole.ADMIN) are strictly provisioned, updated,
 * and removed by Superadmins at code/infrastructure level via this module.
 *
 * Usage:
 *   npm run admin:list
 *   npm run admin:create -- --email=admin2@debitinfo.ge --personalId=01001011224 --firstName=გიორგი --lastName=მალანია --password=StrongPass123!
 *   npm run admin:update -- --email=admin2@debitinfo.ge --status=ACTIVE --phone="+995 599 11 22 33"
 *   npm run admin:delete -- --email=admin2@debitinfo.ge
 * ============================================================================
 */

import { PrismaClient, UserRole, EntityType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { getDefaultPagesForRole } from '../src/common/constants/system-pages';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const prisma = new PrismaClient();

export interface CreateAdminInput {
  email: string;
  personalId: string;
  firstName: string;
  lastName: string;
  password: string;
  phone?: string;
  department?: string;
}

export interface UpdateAdminInput {
  email: string;
  newEmail?: string;
  personalId?: string;
  firstName?: string;
  lastName?: string;
  password?: string;
  phone?: string;
  department?: string;
  status?: 'ACTIVE' | 'SUSPENDED';
}

export async function listAdminAccounts() {
  return prisma.user.findMany({
    where: { role: UserRole.ADMIN },
    include: { staffProfile: true },
    orderBy: { createdAt: 'asc' },
  });
}

export async function createAdminAccount(input: CreateAdminInput) {
  const email = input.email.trim().toLowerCase();
  const personalId = input.personalId.trim();
  if (!email || !personalId || !input.password?.trim()) {
    throw new Error('email, personalId და password სავალდებულოა');
  }
  if (!/^\d{11}$/.test(personalId)) {
    throw new Error('personalId უნდა შედგებოდეს ზუსტად 11 ციფრისგან');
  }

  const existing = await prisma.user.findFirst({
    where: { OR: [{ email }, { personalId }] },
  });
  if (existing) {
    throw new Error(`მომხმარებელი უკვე არსებობს (${existing.email} / ${existing.personalId})`);
  }

  const passwordHash = await bcrypt.hash(input.password.trim(), 10);
  const fullName = `${input.firstName.trim()} ${input.lastName.trim()}`.trim();
  const allowedPages = getDefaultPagesForRole(UserRole.ADMIN);

  return prisma.user.create({
    data: {
      email,
      passwordHash,
      personalId,
      entityType: EntityType.PHYSICAL,
      role: UserRole.ADMIN,
      phone: input.phone?.trim() || null,
      status: 'ACTIVE',
      isRsVerified: true,
      allowedPages,
      mustChangePassword: false,
      individualProfile: {
        create: {
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          legalAddress: 'ქ. თბილისი',
          actualAddress: 'ქ. თბილისი',
        },
      },
      staffProfile: {
        create: {
          fullName: fullName || email,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          department: input.department?.trim() || 'მენეჯმენტი & IT ადმინისტრირება',
          internalExt: `${Math.floor(100 + Math.random() * 899)}`,
          status: 'ACTIVE',
          approvedByAdminName: 'Superadmin CLI',
          approvedAt: new Date(),
        },
      },
    },
    include: { staffProfile: true },
  });
}

export async function updateAdminAccount(input: UpdateAdminInput) {
  const email = input.email.trim().toLowerCase();
  const admin = await prisma.user.findFirst({
    where: { email, role: UserRole.ADMIN },
    include: { staffProfile: true, individualProfile: true },
  });
  if (!admin) {
    throw new Error(`ადმინისტრატორი (${email}) ვერ მოიძებნა`);
  }

  const passwordHash = input.password?.trim()
    ? await bcrypt.hash(input.password.trim(), 10)
    : undefined;

  const nextFirst = input.firstName?.trim() || admin.staffProfile?.firstName || admin.individualProfile?.firstName || '';
  const nextLast = input.lastName?.trim() || admin.staffProfile?.lastName || admin.individualProfile?.lastName || '';
  const nextFull = `${nextFirst} ${nextLast}`.trim() || admin.staffProfile?.fullName || admin.email;

  return prisma.user.update({
    where: { id: admin.id },
    data: {
      email: input.newEmail?.trim().toLowerCase() || undefined,
      personalId: input.personalId?.trim() || undefined,
      phone: input.phone !== undefined ? input.phone.trim() : undefined,
      status: input.status || undefined,
      passwordHash,
      allowedPages: getDefaultPagesForRole(UserRole.ADMIN),
      staffProfile: {
        upsert: {
          create: {
            fullName: nextFull,
            firstName: nextFirst || null,
            lastName: nextLast || null,
            department: input.department?.trim() || 'მენეჯმენტი & IT ადმინისტრირება',
            status: input.status || 'ACTIVE',
          },
          update: {
            fullName: nextFull,
            firstName: nextFirst || undefined,
            lastName: nextLast || undefined,
            department: input.department?.trim() || undefined,
            status: input.status || undefined,
          },
        },
      },
    },
    include: { staffProfile: true },
  });
}

export async function deleteAdminAccount(email: string, force = false) {
  const cleanEmail = email.trim().toLowerCase();
  const admin = await prisma.user.findFirst({
    where: { email: cleanEmail, role: UserRole.ADMIN },
  });
  if (!admin) {
    throw new Error(`ადმინისტრატორი (${cleanEmail}) ვერ მოიძებნა`);
  }
  const activeAdminsCount = await prisma.user.count({
    where: { role: UserRole.ADMIN, status: 'ACTIVE' },
  });
  if (!force && admin.status === 'ACTIVE' && activeAdminsCount <= 1) {
    throw new Error('ბოლო აქტიური ადმინისტრატორის წაშლა დაუშვებელია (--force გამოიყენეთ მხოლოდ აუცილებლობისას)');
  }
  await prisma.user.delete({ where: { id: admin.id } });
  return { deletedEmail: cleanEmail, id: admin.id };
}

function parseFlags(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const arg of args) {
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq === -1) {
      out[arg.slice(2)] = 'true';
    } else {
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
    }
  }
  return out;
}

async function runCli() {
  const [command = 'list', ...rest] = process.argv.slice(2);
  const flags = parseFlags(rest);

  try {
    switch (command) {
      case 'list': {
        const admins = await listAdminAccounts();
        console.table(
          admins.map((a) => ({
            id: a.id,
            email: a.email,
            personalId: a.personalId,
            fullName: a.staffProfile?.fullName || '—',
            status: a.status,
            createdAt: a.createdAt.toISOString(),
          })),
        );
        break;
      }
      case 'create': {
        const created = await createAdminAccount({
          email: flags.email || '',
          personalId: flags.personalId || '',
          firstName: flags.firstName || 'სისტემური',
          lastName: flags.lastName || 'ადმინისტრატორი',
          password: flags.password || '',
          phone: flags.phone,
          department: flags.department,
        });
        console.log('✅ Admin created:', {
          id: created.id,
          email: created.email,
          personalId: created.personalId,
          fullName: created.staffProfile?.fullName,
        });
        break;
      }
      case 'update': {
        if (!flags.email) throw new Error('--email=... სავალდებულოა');
        const updated = await updateAdminAccount({
          email: flags.email,
          newEmail: flags.newEmail,
          personalId: flags.personalId,
          firstName: flags.firstName,
          lastName: flags.lastName,
          password: flags.password,
          phone: flags.phone,
          department: flags.department,
          status: flags.status as any,
        });
        console.log('✅ Admin updated:', {
          id: updated.id,
          email: updated.email,
          status: updated.status,
          fullName: updated.staffProfile?.fullName,
        });
        break;
      }
      case 'delete': {
        if (!flags.email) throw new Error('--email=... სავალდებულოა');
        const res = await deleteAdminAccount(flags.email, flags.force === 'true');
        console.log('✅ Admin deleted:', res);
        break;
      }
      default:
        console.log('Commands: list | create | update | delete');
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error('❌ Error:', err.message || err);
    process.exit(1);
  });
}
