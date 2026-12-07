import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';

const SAFE_MONITORING_WRITE_PREFIXES = [
  '/api/v1/auth/observation-heartbeat',
  '/api/v1/auth/observation-stop',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
  '/api/v1/analyst/bi/query',
];

/**
 * Blocks any state-mutating HTTP request when authenticated via an impersonation monitoring JWT.
 */
@Injectable()
export class MonitoringReadOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const user = req?.user;
    if (!user || !user.isImpersonated) {
      return true;
    }

    const method = String(req.method || 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      return true;
    }

    const rawUrl = String(req.url || req.originalUrl || '');
    const pathOnly = rawUrl.split('?')[0] || '';
    if (SAFE_MONITORING_WRITE_PREFIXES.some((prefix) => pathOnly.startsWith(prefix))) {
      return true;
    }

    throw new ForbiddenException(
      'მონიტორინგის რეჟიმში მონაცემების ჩასწორება, შენახვა ან წაშლა შეუძლებელია.',
    );
  }
}
