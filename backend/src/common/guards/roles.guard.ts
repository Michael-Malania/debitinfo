import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';

const STAFF_ROLES: UserRole[] = [
  UserRole.HR,
  UserRole.ANALYST,
  UserRole.LEGAL,
  UserRole.OPERATOR,
  UserRole.FIELD_OFFICER,
  UserRole.ACCOUNTANT,
  UserRole.CONTENT_MANAGER,
];

function getRequiredPagesForRequest(urlPath: string): string[] | null {
  const path = urlPath.split('?')[0] || '';

  if (path.startsWith('/api/v1/ops/hr') || path === '/api/v1/ops/system-pages') {
    return ['/hr'];
  }
  if (path.startsWith('/api/v1/legal/bonuses') || path.startsWith('/api/v1/legal/bonus-config')) {
    return ['/legal/bonuses', '/legal'];
  }
  if (path.startsWith('/api/v1/legal')) {
    return ['/legal'];
  }
  if (path.startsWith('/api/v1/crm')) {
    return ['/crm'];
  }
  if (path.startsWith('/api/v1/visits')) {
    return ['/field-officer'];
  }
  if (
    path.startsWith('/api/v1/payments/accountant') ||
    (path.startsWith('/api/v1/payments/') &&
      (path.endsWith('/confirm-accountant') || path.endsWith('/reject-accountant')))
  ) {
    return ['/accountant'];
  }
  if (path.startsWith('/api/v1/cms/admin') || path.startsWith('/api/v1/cms/sections/') || path.startsWith('/api/v1/cms/posts') || path.startsWith('/api/v1/cms/media')) {
    return ['/content-manager'];
  }
  if (
    path.startsWith('/api/v1/payments/submit-staff-document') ||
    path.startsWith('/api/v1/payments/upload-document') ||
    path.startsWith('/api/v1/payments/my-submissions')
  ) {
    return [
      '/analyst',
      '/crm',
      '/legal',
      '/field-officer',
      '/accountant',
    ];
  }
  if (path.startsWith('/api/v1/bonuses/overview') || path.startsWith('/api/v1/bonuses/config')) {
    return ['/analyst/bonuses'];
  }
  if (path.startsWith('/api/v1/bonuses/my-summary')) {
    return [
      '/legal/bonuses',
      '/legal',
      '/crm/bonuses',
      '/crm',
      '/field-officer/bonuses',
      '/field-officer',
      '/accountant/bonuses',
      '/accountant',
      '/analyst/bonuses',
    ];
  }
  if (path.startsWith('/api/v1/analyst/written-off-debts')) {
    return ['/analyst/written-off'];
  }
  if (
    path.startsWith('/api/v1/analyst/staff-registry') ||
    path.startsWith('/api/v1/analyst/staff-recommendation') ||
    path.startsWith('/api/v1/analyst/impersonate')
  ) {
    return ['/analyst/staff'];
  }
  if (path.startsWith('/api/v1/analyst/staff-schedules')) {
    return ['/analyst/staff', '/analyst/portfolio'];
  }
  if (path.startsWith('/api/v1/analyst/dispatch-task')) {
    return ['/analyst/portfolio'];
  }
  if (path.startsWith('/api/v1/analyst')) {
    return [
      '/analyst',
      '/analyst/portfolio',
      '/analyst/staff',
      '/analyst/bonuses',
      '/analyst/analytics',
      '/analyst/written-off',
    ];
  }
  return null;
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const { user } = request;
    if (!user) {
      throw new ForbiddenException('მომხმარებელი არ არის ავტორიზებული');
    }

    // ADMIN has full access across endpoints
    if (user.role === UserRole.ADMIN) {
      return true;
    }

    const urlPath = request.url || request.raw?.url || '';
    const isStaff = STAFF_ROLES.includes(user.role);

    if (isStaff && user.mustChangePassword && !urlPath.startsWith('/api/v1/auth')) {
      throw new ForbiddenException(
        'პირველ შესვლაზე აუცილებელია ერთჯერადი დროებითი პაროლის შეცვლა',
      );
    }

    // Strict Ops Admin endpoints (/api/v1/ops/* except /ops/hr* and /ops/system-pages) require ADMIN role only
    if (
      urlPath.startsWith('/api/v1/ops') &&
      !urlPath.startsWith('/api/v1/ops/hr') &&
      urlPath.split('?')[0] !== '/api/v1/ops/system-pages'
    ) {
      throw new ForbiddenException('ამ მოდულზე წვდომა აქვს მხოლოდ სისტემის ადმინისტრატორს');
    }

    const mappedPages = getRequiredPagesForRequest(urlPath);
    const userAllowedPages: string[] = Array.isArray(user.allowedPages) ? user.allowedPages : [];

    // If staff member has zero allowed pages remaining, block all staff endpoints
    if (isStaff && !urlPath.startsWith('/api/v1/auth') && userAllowedPages.length === 0) {
      throw new ForbiddenException(
        'თქვენს ანგარიშზე ყველა გვერდზე წვდომა შეწყვეტილია ადმინისტრატორის მიერ',
      );
    }

    // Enforce per-page permissions configured by Admin
    if (isStaff && mappedPages && mappedPages.length > 0) {
      const hasAnyMappedPage = mappedPages.some((p) => userAllowedPages.includes(p));
      if (!hasAnyMappedPage) {
        throw new ForbiddenException(
          'ამ გვერდზე / ფუნქციონალზე წვდომა შეწყვეტილია ან არ გაქვთ მინიჭებული ადმინისტრატორის მიერ',
        );
      }
      // If Admin explicitly granted this page to a staff user on a staff endpoint, allow it
      const hasStaffRoleRequired = requiredRoles.some((r) => STAFF_ROLES.includes(r));
      if (hasStaffRoleRequired) {
        return true;
      }
    }

    const hasRole = requiredRoles.includes(user.role);
    if (!hasRole) {
      throw new ForbiddenException(
        `წვდომა შეზღუდულია: თქვენი როლი (${user.role}) არ შეესაბამება მოთხოვნილ უფლებებს (${requiredRoles.join(', ')})`,
      );
    }

    return true;
  }
}
