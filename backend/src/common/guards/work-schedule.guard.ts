import { ExecutionContext, Injectable, CanActivate } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ALLOW_OUTSIDE_SCHEDULE_KEY } from '../decorators/allow-outside-schedule.decorator';
import { WorkScheduleService } from '../../modules/auth/work-schedule.service';

@Injectable()
export class WorkScheduleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly workScheduleService: WorkScheduleService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const allowOutside = this.reflector.getAllAndOverride<boolean>(ALLOW_OUTSIDE_SCHEDULE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowOutside) return true;

    const req = context.switchToHttp().getRequest();
    const user = req?.user;
    if (!user) return true;

    // Analyst/Admin viewing a portal via impersonation should not be blocked or lock the employee
    if (user.isImpersonated) return true;

    const schedule = user.staffWorkSchedule;
    if (!schedule || (!schedule.enforceSchedule && !schedule.isAccessLocked)) {
      return true;
    }

    const { allowed, evalResult } = await this.workScheduleService.enforceAndAutoLockIfNeeded(
      user,
      'REQUEST',
    );
    if (!allowed) {
      throw this.workScheduleService.buildLockedException(evalResult);
    }

    return true;
  }
}
