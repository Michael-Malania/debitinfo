import { Injectable, ForbiddenException, Logger } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';

export interface ScheduledDaySlot {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export interface EvaluatedWorkSchedule {
  enforceSchedule: boolean;
  isAccessLocked: boolean;
  allowed: boolean;
  statusCode: 'UNRESTRICTED' | 'ACTIVE_SHIFT' | 'OUTSIDE_HOURS' | 'LOCKED' | 'EXPIRED';
  reason: string | null;
  lockedReason: string | null;
  lockedAt: Date | null;
  scheduleMode: string;
  defaultStartTime: string;
  defaultEndTime: string;
  timezone: string;
  currentDate: string;
  currentTime: string;
  todaySlot: ScheduledDaySlot | null;
  nextSlot: ScheduledDaySlot | null;
  remainingMinutesToday: number | null;
  totalScheduledDays: number;
  totalScheduledHours: number;
  hasExpired: boolean;
  allowedDays: ScheduledDaySlot[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeToMinutes(hhmm: string): number | null {
  const m = TIME_RE.exec(String(hhmm || '').trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function normalizeAllowedDays(raw: unknown): ScheduledDaySlot[] {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, ScheduledDaySlot>();

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const date = String((entry as any).date || '').trim();
    const startTime = String((entry as any).startTime || '').trim();
    const endTime = String((entry as any).endTime || '').trim();
    if (!DATE_RE.test(date)) continue;

    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);
    if (startMin === null || endMin === null || endMin <= startMin) continue;

    byDate.set(date, { date, startTime, endTime });
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function getWallClockInTimezone(
  timezone: string = 'Asia/Tbilisi',
  now: Date = new Date(),
): { dateStr: string; timeHHMM: string; timeMinutes: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Asia/Tbilisi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    parts = fmt.formatToParts(now);
  } catch {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tbilisi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    parts = fmt.formatToParts(now);
  }

  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const hourNum = Number(map.hour === '24' ? '0' : map.hour || '0');
  const minuteNum = Number(map.minute || '0');
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeHHMM = `${String(hourNum).padStart(2, '0')}:${String(minuteNum).padStart(2, '0')}`;
  return {
    dateStr,
    timeHHMM,
    timeMinutes: hourNum * 60 + minuteNum,
  };
}

@Injectable()
export class WorkScheduleService {
  private readonly logger = new Logger(WorkScheduleService.name);

  constructor(private readonly prisma: PrismaService) {}

  evaluateSchedule(schedule: any | null | undefined, now: Date = new Date()): EvaluatedWorkSchedule {
    const tz = schedule?.timezone || 'Asia/Tbilisi';
    const { dateStr, timeHHMM, timeMinutes } = getWallClockInTimezone(tz, now);
    const allowedDays = normalizeAllowedDays(schedule?.allowedDays);

    let totalMinutes = 0;
    for (const slot of allowedDays) {
      const s = parseTimeToMinutes(slot.startTime) || 0;
      const e = parseTimeToMinutes(slot.endTime) || 0;
      if (e > s) totalMinutes += e - s;
    }
    const totalScheduledHours = Math.round((totalMinutes / 60) * 100) / 100;

    const todaySlot = allowedDays.find((s) => s.date === dateStr) || null;
    const nextSlot =
      allowedDays.find((s) => {
        if (s.date > dateStr) return true;
        if (s.date === dateStr) {
          const endMin = parseTimeToMinutes(s.endTime) || 0;
          return timeMinutes < endMin;
        }
        return false;
      }) || null;

    if (!schedule || !schedule.enforceSchedule) {
      if (schedule?.isAccessLocked) {
        return {
          enforceSchedule: false,
          isAccessLocked: true,
          allowed: false,
          statusCode: 'LOCKED',
          reason:
            schedule.lockedReason ||
            'თქვენი ანგარიში გათიშულია ადმინისტრაციის მიერ. წვდომის აღსადგენად მიმართეთ ანალიტიკოსს ან ადმინისტრატორს.',
          lockedReason: schedule.lockedReason || null,
          lockedAt: schedule.lockedAt || null,
          scheduleMode: schedule.scheduleMode || 'AUTO',
          defaultStartTime: schedule.defaultStartTime || '09:00',
          defaultEndTime: schedule.defaultEndTime || '18:00',
          timezone: tz,
          currentDate: dateStr,
          currentTime: timeHHMM,
          todaySlot,
          nextSlot,
          remainingMinutesToday: null,
          totalScheduledDays: allowedDays.length,
          totalScheduledHours,
          hasExpired: false,
          allowedDays,
        };
      }

      return {
        enforceSchedule: false,
        isAccessLocked: false,
        allowed: true,
        statusCode: 'UNRESTRICTED',
        reason: null,
        lockedReason: null,
        lockedAt: null,
        scheduleMode: schedule?.scheduleMode || 'AUTO',
        defaultStartTime: schedule?.defaultStartTime || '09:00',
        defaultEndTime: schedule?.defaultEndTime || '18:00',
        timezone: tz,
        currentDate: dateStr,
        currentTime: timeHHMM,
        todaySlot,
        nextSlot,
        remainingMinutesToday: null,
        totalScheduledDays: allowedDays.length,
        totalScheduledHours,
        hasExpired: false,
        allowedDays,
      };
    }

    if (schedule.isAccessLocked) {
      return {
        enforceSchedule: true,
        isAccessLocked: true,
        allowed: false,
        statusCode: 'LOCKED',
        reason:
          schedule.lockedReason ||
          'თქვენი ანგარიში გათიშულია (არასამუშაო დრო ან ვადის ამოწურვა). მუშაობის გასაგრძელებლად საჭიროა წვდომის ხელახლა ჩართვა.',
        lockedReason: schedule.lockedReason || null,
        lockedAt: schedule.lockedAt || null,
        scheduleMode: schedule.scheduleMode || 'AUTO',
        defaultStartTime: schedule.defaultStartTime || '09:00',
        defaultEndTime: schedule.defaultEndTime || '18:00',
        timezone: tz,
        currentDate: dateStr,
        currentTime: timeHHMM,
        todaySlot,
        nextSlot,
        remainingMinutesToday: null,
        totalScheduledDays: allowedDays.length,
        totalScheduledHours,
        hasExpired: !nextSlot,
        allowedDays,
      };
    }

    if (todaySlot) {
      const startMin = parseTimeToMinutes(todaySlot.startTime) || 0;
      const endMin = parseTimeToMinutes(todaySlot.endTime) || 0;
      const withinEnd =
        todaySlot.endTime === '23:59' ? timeMinutes <= endMin : timeMinutes < endMin;

      if (timeMinutes >= startMin && withinEnd) {
        return {
          enforceSchedule: true,
          isAccessLocked: false,
          allowed: true,
          statusCode: 'ACTIVE_SHIFT',
          reason: null,
          lockedReason: null,
          lockedAt: null,
          scheduleMode: schedule.scheduleMode || 'AUTO',
          defaultStartTime: schedule.defaultStartTime || '09:00',
          defaultEndTime: schedule.defaultEndTime || '18:00',
          timezone: tz,
          currentDate: dateStr,
          currentTime: timeHHMM,
          todaySlot,
          nextSlot,
          remainingMinutesToday: Math.max(0, endMin - timeMinutes),
          totalScheduledDays: allowedDays.length,
          totalScheduledHours,
          hasExpired: false,
          allowedDays,
        };
      }
    }

    const hasExpired = !nextSlot;
    const reason = hasExpired
      ? 'სამუშაო კალენდრის დრო ამოიწურა — წვდომა ავტომატურად გაითიშა. სისტემაში სამუშაოდ საჭიროა ახალი დღეების გაწერა და წვდომის ჩართვა.'
      : `არასამუშაო დღე ან საათები (მიმდინარე დრო: ${dateStr} ${timeHHMM}). თქვენი ანგარიში გათიშულია წვდომის ხელახლა ჩართვამდე.`;

    return {
      enforceSchedule: true,
      isAccessLocked: false,
      allowed: false,
      statusCode: hasExpired ? 'EXPIRED' : 'OUTSIDE_HOURS',
      reason,
      lockedReason: reason,
      lockedAt: null,
      scheduleMode: schedule.scheduleMode || 'AUTO',
      defaultStartTime: schedule.defaultStartTime || '09:00',
      defaultEndTime: schedule.defaultEndTime || '18:00',
      timezone: tz,
      currentDate: dateStr,
      currentTime: timeHHMM,
      todaySlot,
      nextSlot,
      remainingMinutesToday: 0,
      totalScheduledDays: allowedDays.length,
      totalScheduledHours,
      hasExpired,
      allowedDays,
    };
  }

  /**
   * Evaluates schedule and automatically locks account in PostgreSQL if access occurs
   * outside allowed dates/hours or after working time has expired.
   */
  async enforceAndAutoLockIfNeeded(
    user: any,
    context: 'LOGIN' | 'REQUEST' | 'POLL',
  ): Promise<{ allowed: boolean; evalResult: EvaluatedWorkSchedule }> {
    const schedule = user?.staffWorkSchedule;
    const evalResult = this.evaluateSchedule(schedule);

    if (evalResult.allowed) {
      return { allowed: true, evalResult };
    }

    if (schedule && !schedule.isAccessLocked) {
      const autoReason =
        evalResult.reason ||
        'არასამუშაო დღე/საათები — წვდომა ავტომატურად მოიხსნა';
      try {
        await this.prisma.staffWorkSchedule.update({
          where: { userId: user.id },
          data: {
            isAccessLocked: true,
            lockedReason: autoReason,
            lockedAt: new Date(),
          },
        });
        await this.prisma.auditLog.create({
          data: {
            userId: user.id,
            action: 'WORK_SCHEDULE_AUTO_LOCK',
            entity: 'STAFF_WORK_SCHEDULE',
            entityId: schedule.id,
            metadata: {
              context,
              statusCode: evalResult.statusCode,
              currentDate: evalResult.currentDate,
              currentTime: evalResult.currentTime,
            },
          },
        });
        evalResult.isAccessLocked = true;
        evalResult.lockedReason = autoReason;
        evalResult.lockedAt = new Date();
      } catch (err: any) {
        this.logger.warn(`Failed to persist auto-lock for user ${user?.id}: ${err?.message}`);
      }
    }

    return { allowed: false, evalResult };
  }

  buildLockedException(evalResult: EvaluatedWorkSchedule): ForbiddenException {
    return new ForbiddenException({
      error: 'WORK_SCHEDULE_LOCKED',
      statusCode: 403,
      message:
        evalResult.reason ||
        'თქვენი ანგარიში გათიშულია. არასამუშაო დღეებში/საათებში სისტემით სარგებლობა შეზღუდულია ანალიტიკოსის მიერ წვდომის ხელახლა ჩართვამდე.',
      schedule: evalResult,
    });
  }
}
