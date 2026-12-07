'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { analystBackendService } from '@/services';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';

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
  lockedAt: string | null;
  scheduleMode: 'AUTO' | 'MANUAL' | string;
  defaultStartTime: string;
  defaultEndTime: string;
  timezone: string;
  currentDate?: string;
  currentTime?: string;
  todaySlot: ScheduledDaySlot | null;
  nextSlot: ScheduledDaySlot | null;
  remainingMinutesToday: number | null;
  totalScheduledDays: number;
  totalScheduledHours: number;
  hasExpired: boolean;
  allowedDays: ScheduledDaySlot[];
}

export interface ScheduleStaffItem {
  id: string;
  email: string;
  role: string;
  roleTitle?: string;
  department?: string;
  fullName: string;
  status?: string;
  workSchedule?: EvaluatedWorkSchedule | null;
}

interface StaffWorkScheduleManagerProps {
  staffList?: ScheduleStaffItem[];
  fixedStaffId?: string;
  selectedStaffId?: string;
  onSelectStaffId?: (staffId: string) => void;
  onScheduleUpdated?: (userId: string, schedule: EvaluatedWorkSchedule) => void;
  title?: string;
  subtitle?: string;
}

const GEORGIAN_MONTHS = [
  'იანვარი',
  'თებერვალი',
  'მარტი',
  'აპრილი',
  'მაისი',
  'ივნისი',
  'ივლისი',
  'აგვისტო',
  'სექტემბერი',
  'ოქტომბერი',
  'ნოემბერი',
  'დეკემბერი',
];

const GEORGIAN_WEEKDAYS_SHORT = ['ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ', 'კვი'];
const GEORGIAN_WEEKDAYS_FULL = [
  'კვირა',
  'ორშაბათი',
  'სამშაბათი',
  'ოთხშაბათი',
  'ხუთშაბათი',
  'პარასკევი',
  'შაბათი',
];

function toYmd(year: number, monthIdx0: number, day: number): string {
  return `${year}-${String(monthIdx0 + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getTodayTbilisiYmd(): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tbilisi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(new Date());
  } catch {
    return new Date().toISOString().split('T')[0];
  }
}

function formatNumericDate(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function getWeekdayName(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d);
  return GEORGIAN_WEEKDAYS_FULL[dt.getDay()] || '';
}

function isWeekendYmd(ymd: string): boolean {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay();
  return dow === 0 || dow === 6;
}

function calcHoursBetween(startTime: string, endTime: string): number {
  const [sh, sm] = String(startTime || '00:00').split(':').map(Number);
  const [eh, em] = String(endTime || '00:00').split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  const diff = eh * 60 + em - (sh * 60 + sm);
  return diff > 0 ? Math.round((diff / 60) * 100) / 100 : 0;
}

function enumerateDateRange(startYmd: string, endYmd: string, skipWeekends: boolean): string[] {
  const a = startYmd <= endYmd ? startYmd : endYmd;
  const b = startYmd <= endYmd ? endYmd : startYmd;
  const [sy, sm, sd] = a.split('-').map(Number);
  const [ey, em, ed] = b.split('-').map(Number);
  const cur = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  const dates: string[] = [];
  let safety = 0;
  while (cur <= end && safety < 366) {
    const ymd = toYmd(cur.getFullYear(), cur.getMonth(), cur.getDate());
    if (!skipWeekends || (cur.getDay() !== 0 && cur.getDay() !== 6)) {
      dates.push(ymd);
    }
    cur.setDate(cur.getDate() + 1);
    safety++;
  }
  return dates;
}

export function getScheduleStatusBadge(ws?: EvaluatedWorkSchedule | null): {
  label: string;
  cls: string;
  dotCls: string;
} {
  if (!ws || (!ws.enforceSchedule && !ws.isAccessLocked)) {
    return {
      label: 'შეუზღუდავი წვდომა',
      cls: 'bg-slate-100 text-slate-700 border-slate-200',
      dotCls: 'bg-slate-400',
    };
  }
  if (ws.isAccessLocked) {
    return {
      label: 'გათიშულია (დაბლოკილი)',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      dotCls: 'bg-rose-500',
    };
  }
  if (ws.statusCode === 'ACTIVE_SHIFT') {
    const mins = ws.remainingMinutesToday ?? 0;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const leftText = h > 0 ? `${h} სთ ${m} წთ` : `${m} წთ`;
    return {
      label: `სამუშაო საათებში (დარჩა ${leftText})`,
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      dotCls: 'bg-emerald-500',
    };
  }
  if (ws.statusCode === 'EXPIRED') {
    return {
      label: 'დრო ამოიწურა (გაითიშება)',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      dotCls: 'bg-rose-500',
    };
  }
  return {
    label: 'არასამუშაო დრო (გრაფიკით)',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    dotCls: 'bg-amber-500',
  };
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function TimePicker24h({
  value,
  onChange,
  size = 'md',
}: {
  value: string;
  onChange: (next: string) => void;
  size?: 'md' | 'sm';
}) {
  const [rawH, rawM] = String(value || '09:00').split(':');
  const hh = HOURS_24.includes(rawH) ? rawH : '09';
  const mm = MINUTES_60.includes(rawM) ? rawM : '00';

  const containerCls =
    size === 'sm'
      ? 'h-8 px-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold'
      : 'w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold';

  return (
    <div
      className={`${containerCls} flex items-center justify-between gap-1 font-mono text-slate-900 focus-within:border-primary focus-within:bg-white transition`}
    >
      <div className="flex items-center gap-0.5">
        <select
          aria-label="საათი (24 სთ)"
          value={hh}
          onChange={(e) => onChange(`${e.target.value}:${mm}`)}
          className="bg-transparent outline-none cursor-pointer appearance-none px-1 py-0.5 rounded hover:bg-slate-200/70 text-center"
        >
          {HOURS_24.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span className="text-slate-400 font-bold select-none">:</span>
        <select
          aria-label="წუთი"
          value={mm}
          onChange={(e) => onChange(`${hh}:${e.target.value}`)}
          className="bg-transparent outline-none cursor-pointer appearance-none px-1 py-0.5 rounded hover:bg-slate-200/70 text-center"
        >
          {MINUTES_60.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>
      <span
        className={`material-symbols-outlined text-slate-400 select-none ${
          size === 'sm' ? 'text-[14px]' : 'text-[18px]'
        }`}
      >
        schedule
      </span>
    </div>
  );
}

export default function StaffWorkScheduleManager({
  staffList: externalStaffList,
  fixedStaffId,
  selectedStaffId: controlledStaffId,
  onSelectStaffId,
  onScheduleUpdated,
  title = 'თანამშრომლის სამუშაო კალენდარი და საათობრივი წვდომა',
  subtitle = 'Calendly-ს სტილის კალენდრით განსაზღვრეთ ზუსტი სამუშაო დღეები და საათები. არასამუშაო დროს ან დროის გასვლისას წვდომები ავტომატურად მოიხსნება.',
}: StaffWorkScheduleManagerProps) {
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [internalStaffList, setInternalStaffList] = useState<ScheduleStaffItem[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [localSelectedStaffId, setLocalSelectedStaffId] = useState<string>('');

  const activeStaffId = fixedStaffId || controlledStaffId || localSelectedStaffId;
  const staffItems = externalStaffList && externalStaffList.length > 0 ? externalStaffList : internalStaffList;

  const activeStaff = useMemo(
    () => staffItems.find((s) => s.id === activeStaffId) || null,
    [staffItems, activeStaffId],
  );

  // Schedule form state for activeStaff
  const [enforceSchedule, setEnforceSchedule] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [defaultStartTime, setDefaultStartTime] = useState('09:00');
  const [defaultEndTime, setDefaultEndTime] = useState('18:00');
  const [allowedDays, setAllowedDays] = useState<ScheduledDaySlot[]>([]);

  // Saving & locking states
  const [saving, setSaving] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Calendly-style Calendar Modal state
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const todayYmd = useMemo(() => getTodayTbilisiYmd(), []);
  const [calYear, setCalYear] = useState(() => Number(todayYmd.slice(0, 4)));
  const [calMonth0, setCalMonth0] = useState(() => Number(todayYmd.slice(5, 7)) - 1);
  const [calendarSelectionMode, setCalendarSelectionMode] = useState<'MULTI' | 'RANGE'>('MULTI');
  const [rangeAnchor, setRangeAnchor] = useState<string | null>(null);
  const [skipWeekendsInRange, setSkipWeekendsInRange] = useState(true);

  const loadSchedules = async () => {
    setLoadingSchedules(true);
    try {
      const data = await analystBackendService.getStaffSchedules();
      setInternalStaffList(data || []);
      if (!fixedStaffId && !controlledStaffId && !localSelectedStaffId && data?.length) {
        setLocalSelectedStaffId(data[0].id);
      }
    } catch (err) {
      console.warn('Could not load staff schedules:', err);
    } finally {
      setLoadingSchedules(false);
    }
  };

  useEffect(() => {
    if (!externalStaffList || externalStaffList.length === 0) {
      loadSchedules();
    }
  }, [externalStaffList?.length]);

  useEffect(() => {
    if (!fixedStaffId && !controlledStaffId && !localSelectedStaffId && staffItems.length > 0) {
      setLocalSelectedStaffId(staffItems[0].id);
    }
  }, [staffItems, fixedStaffId, controlledStaffId, localSelectedStaffId]);

  // Hydrate editor whenever activeStaff or their saved workSchedule changes
  useEffect(() => {
    const ws = activeStaff?.workSchedule;
    if (ws) {
      setEnforceSchedule(Boolean(ws.enforceSchedule));
      setScheduleMode(ws.scheduleMode === 'MANUAL' ? 'MANUAL' : 'AUTO');
      setDefaultStartTime(ws.defaultStartTime || '09:00');
      setDefaultEndTime(ws.defaultEndTime || '18:00');
      setAllowedDays(Array.isArray(ws.allowedDays) ? ws.allowedDays : []);
    } else {
      setEnforceSchedule(false);
      setScheduleMode('AUTO');
      setDefaultStartTime('09:00');
      setDefaultEndTime('18:00');
      setAllowedDays([]);
    }
    setFeedback(null);
    setRangeAnchor(null);
  }, [activeStaff?.id, activeStaff?.workSchedule?.allowedDays?.length, activeStaff?.workSchedule?.enforceSchedule, activeStaff?.workSchedule?.isAccessLocked]);

  const handleSelectStaff = (id: string) => {
    setLocalSelectedStaffId(id);
    onSelectStaffId?.(id);
  };

  const selectedDatesSet = useMemo(() => new Set(allowedDays.map((d) => d.date)), [allowedDays]);

  const totalScheduledHours = useMemo(
    () =>
      Math.round(
        allowedDays.reduce((sum, d) => sum + calcHoursBetween(d.startTime, d.endTime), 0) * 100,
      ) / 100,
    [allowedDays],
  );

  const dailyDefaultHours = useMemo(
    () => calcHoursBetween(defaultStartTime, defaultEndTime),
    [defaultStartTime, defaultEndTime],
  );

  const dateRangeLabel = useMemo(() => {
    if (allowedDays.length === 0) return 'დღეები არ არის მონიშნული';
    const sorted = [...allowedDays].sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length === 1) return formatNumericDate(sorted[0].date);
    return `${formatNumericDate(sorted[0].date)} — ${formatNumericDate(sorted[sorted.length - 1].date)}`;
  }, [allowedDays]);

  const upsertDatesIntoAllowed = (datesToAdd: string[], modeOverride?: 'replace' | 'merge') => {
    setAllowedDays((prev) => {
      const map = new Map<string, ScheduledDaySlot>();
      if (modeOverride !== 'replace') {
        prev.forEach((d) => map.set(d.date, d));
      }
      datesToAdd.forEach((date) => {
        if (!map.has(date)) {
          map.set(date, {
            date,
            startTime: defaultStartTime,
            endTime: defaultEndTime,
          });
        }
      });
      return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
    });
  };

  const handleCalendarDayClick = (ymd: string) => {
    if (calendarSelectionMode === 'MULTI') {
      if (selectedDatesSet.has(ymd)) {
        setAllowedDays((prev) => prev.filter((d) => d.date !== ymd));
      } else {
        upsertDatesIntoAllowed([ymd]);
      }
      return;
    }

    // RANGE mode
    if (!rangeAnchor) {
      setRangeAnchor(ymd);
    } else {
      const rangeDates = enumerateDateRange(rangeAnchor, ymd, skipWeekendsInRange);
      upsertDatesIntoAllowed(rangeDates);
      setRangeAnchor(null);
    }
  };

  const handleApplyAutoToAll = (newStart = defaultStartTime, newEnd = defaultEndTime) => {
    if (calcHoursBetween(newStart, newEnd) <= 0) {
      setFeedback({ type: 'error', text: 'დასრულების საათი უნდა აღემატებოდეს დაწყების საათს.' });
      return;
    }
    setAllowedDays((prev) =>
      prev.map((d) => ({
        ...d,
        startTime: newStart,
        endTime: newEnd,
      })),
    );
  };

  const handleModeSwitch = (mode: 'AUTO' | 'MANUAL') => {
    setScheduleMode(mode);
    if (mode === 'AUTO' && calcHoursBetween(defaultStartTime, defaultEndTime) > 0) {
      handleApplyAutoToAll(defaultStartTime, defaultEndTime);
    }
  };

  const handleUpdateDayTime = (date: string, field: 'startTime' | 'endTime', val: string) => {
    setAllowedDays((prev) =>
      prev.map((d) => (d.date === date ? { ...d, [field]: val } : d)),
    );
  };

  const handleQuickPreset = (preset: 'TODAY' | 'WORKWEEK' | 'NEXT_5_WORKDAYS' | 'MONTH_WORKDAYS' | 'CLEAR') => {
    if (preset === 'CLEAR') {
      setAllowedDays([]);
      setRangeAnchor(null);
      return;
    }
    const [ty, tm, td] = todayYmd.split('-').map(Number);
    const base = new Date(ty, tm - 1, td);

    if (preset === 'TODAY') {
      upsertDatesIntoAllowed([todayYmd]);
      return;
    }

    if (preset === 'WORKWEEK') {
      const dayOfWeek = (base.getDay() + 6) % 7; // Mon=0..Sun=6
      const monday = new Date(base);
      monday.setDate(base.getDate() - dayOfWeek);
      const dates: string[] = [];
      for (let i = 0; i < 5; i++) {
        const dt = new Date(monday);
        dt.setDate(monday.getDate() + i);
        dates.push(toYmd(dt.getFullYear(), dt.getMonth(), dt.getDate()));
      }
      upsertDatesIntoAllowed(dates);
      return;
    }

    if (preset === 'NEXT_5_WORKDAYS') {
      const dates: string[] = [];
      const cur = new Date(base);
      while (dates.length < 5) {
        if (cur.getDay() !== 0 && cur.getDay() !== 6) {
          dates.push(toYmd(cur.getFullYear(), cur.getMonth(), cur.getDate()));
        }
        cur.setDate(cur.getDate() + 1);
      }
      upsertDatesIntoAllowed(dates);
      return;
    }

    if (preset === 'MONTH_WORKDAYS') {
      const lastDay = new Date(calYear, calMonth0 + 1, 0).getDate();
      const dates: string[] = [];
      for (let d = 1; d <= lastDay; d++) {
        const dt = new Date(calYear, calMonth0, d);
        if (dt.getDay() !== 0 && dt.getDay() !== 6) {
          dates.push(toYmd(calYear, calMonth0, d));
        }
      }
      upsertDatesIntoAllowed(dates);
    }
  };

  const handleSave = async () => {
    if (!activeStaff) return;
    setFeedback(null);

    if (dailyDefaultHours <= 0) {
      setFeedback({ type: 'error', text: 'საწყისი და საბოლოო საათები არასწორია.' });
      return;
    }

    const finalDays =
      scheduleMode === 'AUTO'
        ? allowedDays.map((d) => ({
            date: d.date,
            startTime: defaultStartTime,
            endTime: defaultEndTime,
          }))
        : allowedDays;

    for (const slot of finalDays) {
      if (calcHoursBetween(slot.startTime, slot.endTime) <= 0) {
        setFeedback({
          type: 'error',
          text: `${formatNumericDate(slot.date)} თარიღზე დასრულების საათი უნდა იყოს დაწყების საათზე მეტი.`,
        });
        return;
      }
    }

    if (enforceSchedule && finalDays.length === 0) {
      setFeedback({
        type: 'error',
        text: 'სამუშაო რეჟიმის ჩასართავად ჯერ კალენდარში აირჩიეთ მინიმუმ ერთი სამუშაო დღე.',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await analystBackendService.upsertStaffSchedule(activeStaff.id, {
        enforceSchedule,
        scheduleMode,
        defaultStartTime,
        defaultEndTime,
        allowedDays: finalDays,
        isAccessLocked: false, // saving new schedule activates/unlocks access cleanly
      });
      setFeedback({
        type: 'success',
        text: res?.message || 'სამუშაო კალენდარი წარმატებით შეინახა!',
      });
      if (res?.workSchedule) {
        setInternalStaffList((prev) =>
          prev.map((s) => (s.id === activeStaff.id ? { ...s, workSchedule: res.workSchedule } : s)),
        );
        onScheduleUpdated?.(activeStaff.id, res.workSchedule);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'გრაფიკის შენახვა ვერ მოხერხდა.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLock = async (locked: boolean) => {
    if (!activeStaff) return;
    setFeedback(null);
    setTogglingLock(true);
    try {
      const res = await analystBackendService.toggleStaffScheduleLock(
        activeStaff.id,
        locked,
        locked ? 'ანგარიში ხელით გათიშულია ანალიტიკოსის/ადმინისტრატორის მიერ' : undefined,
      );
      setFeedback({
        type: 'success',
        text: res?.message || (locked ? 'ანგარიში გათიშულია.' : 'ანგარიში ჩართულია!'),
      });
      if (res?.workSchedule) {
        setInternalStaffList((prev) =>
          prev.map((s) => (s.id === activeStaff.id ? { ...s, workSchedule: res.workSchedule } : s)),
        );
        onScheduleUpdated?.(activeStaff.id, res.workSchedule);
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'წვდომის სტატუსის შეცვლა ვერ მოხერხდა.',
      });
    } finally {
      setTogglingLock(false);
    }
  };

  // Monthly Calendar Grid computation (Monday-first)
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(calYear, calMonth0, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(calYear, calMonth0 + 1, 0).getDate();
    const cells: Array<{ ymd: string | null; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ ymd: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ ymd: toYmd(calYear, calMonth0, d), day: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ ymd: null, day: null });
    }
    return cells;
  }, [calYear, calMonth0]);

  const savedWs = activeStaff?.workSchedule || null;
  const statusBadge = getScheduleStatusBadge(savedWs);

  return (
    <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-2xs space-y-5">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="size-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]">event_available</span>
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 flex flex-wrap items-center gap-2">
              <span>{title}</span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusBadge.cls}`}
              >
                <span className={`size-1.5 rounded-full ${statusBadge.dotCls}`} />
                {statusBadge.label}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
          </div>
        </div>

        {/* Immediate Lock / Unlock Action Button */}
        {activeStaff && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {savedWs?.isAccessLocked ? (
              <button
                type="button"
                onClick={() => handleToggleLock(false)}
                disabled={togglingLock || isMonitoringMode}
                title={disabledTitle}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-[17px]">lock_open</span>
                <span>{togglingLock ? 'აქტიურდება...' : 'წვდომის კვლავ ჩართვა'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleToggleLock(true)}
                disabled={togglingLock || isMonitoringMode}
                title={disabledTitle}
                className="h-9 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-[17px]">lock</span>
                <span>{togglingLock ? 'ითიშება...' : 'წვდომის გათიშვა'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 animate-fadeIn ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">
              {feedback.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Lock Notice Alert when employee was auto-locked or expired */}
      {savedWs?.isAccessLocked && (
        <div className="p-3.5 rounded-xl bg-rose-50/90 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-900">
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-rose-600 text-[20px] shrink-0">gpp_bad</span>
            <div>
              <strong className="block">თანამშრომლის ანგარიში გათიშულია — სისტემაში არაფრის გაკეთება შეუძლია</strong>
              <span className="text-[11px] text-rose-700">
                მიზეზი: {savedWs.lockedReason || 'არასამუშაო დრო / სამუშაო გრაფიკის ვადა ამოიწურა'}
                {savedWs.lockedAt ? ` • ${new Date(savedWs.lockedAt).toLocaleString('ka-GE')}` : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleToggleLock(false)}
            disabled={togglingLock || isMonitoringMode}
            title={disabledTitle}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            ჩართვა ახლავე
          </button>
        </div>
      )}

      {/* Employee Selector (shown when not locked to a single staff in Staff Registry) + Enforcement Toggle */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        {!fixedStaffId && (
          <div className="lg:col-span-6">
            <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
              აირჩიეთ თანამშრომელი სამუშაო გრაფიკისთვის:
            </label>
            <select
              value={activeStaffId}
              onChange={(e) => handleSelectStaff(e.target.value)}
              disabled={loadingSchedules}
              className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-primary cursor-pointer"
            >
              {staffItems.map((s) => {
                const b = getScheduleStatusBadge(s.workSchedule);
                return (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.roleTitle || s.role}) — [{b.label}]
                  </option>
                );
              })}
            </select>
          </div>
        )}

        <div className={fixedStaffId ? 'lg:col-span-12' : 'lg:col-span-6'}>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1.5">
            წვდომის რეჟიმის კონტროლი:
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEnforceSchedule(true)}
              className={`h-10 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                enforceSchedule
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">calendar_month</span>
              <span>მხოლოდ კალენდრით ({allowedDays.length} დღე)</span>
            </button>

            <button
              type="button"
              onClick={() => setEnforceSchedule(false)}
              className={`h-10 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                !enforceSchedule
                  ? 'bg-slate-800 text-white border-slate-800 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">all_inclusive</span>
              <span>შეუზღუდავი (24/7)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Two-Column Calendar + Hours Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-1">
        {/* Left 5 cols: Calendly-style Date Picker Summary & Trigger */}
        <div className="xl:col-span-5 rounded-2xl bg-slate-50/80 border border-slate-200 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                1. სამუშაო დღეების კალენდარი
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Calendly-ს სტილით აირჩიეთ ზუსტი თარიღები ან დიაპაზონი
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsCalendarOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]">calendar_add_on</span>
              <span>კალენდრის გახსნა</span>
            </button>
          </div>

          {/* Selected Range & Counts Stats */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">დღეების რაოდენობა</span>
              <span className="text-lg font-extrabold font-mono text-primary">{allowedDays.length} დღე</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">ჯამური საათები</span>
              <span className="text-lg font-extrabold font-mono text-indigo-700">{totalScheduledHours} სთ</span>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-slate-200">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">დიაპაზონი</span>
              <span className="text-[11px] font-bold font-mono text-slate-800 block mt-1 truncate" title={dateRangeLabel}>
                {dateRangeLabel}
              </span>
            </div>
          </div>

          {/* Quick Selection Chips inside Panel */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleQuickPreset('TODAY')}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-primary text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              + დღეს
            </button>
            <button
              type="button"
              onClick={() => handleQuickPreset('WORKWEEK')}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-primary text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              + სამუშაო კვირა
            </button>
            <button
              type="button"
              onClick={() => handleQuickPreset('NEXT_5_WORKDAYS')}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-primary text-[11px] font-semibold text-slate-700 cursor-pointer"
            >
              + მომდევნო 5 სამ. დღე
            </button>
            {allowedDays.length > 0 && (
              <button
                type="button"
                onClick={() => handleQuickPreset('CLEAR')}
                className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-[11px] font-semibold text-rose-700 cursor-pointer"
              >
                გასუფთავება
              </button>
            )}
          </div>

          {/* Selected Date Chips Preview */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 max-h-44 overflow-y-auto">
            {allowedDays.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-400">
                კალენდარში დღეები ჯერ არ არის მონიშნული. დააჭირეთ &quot;კალენდრის გახსნა&quot;-ს.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {allowedDays.map((slot) => {
                  const isToday = slot.date === todayYmd;
                  return (
                    <span
                      key={slot.date}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border ${
                        isToday
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-blue-50/70 text-primary border-blue-200'
                      }`}
                    >
                      <span>{formatNumericDate(slot.date)}</span>
                      <span className="text-[10px] opacity-80">
                        ({slot.startTime}–{slot.endTime})
                      </span>
                      <button
                        type="button"
                        onClick={() => setAllowedDays((prev) => prev.filter((d) => d.date !== slot.date))}
                        className="hover:text-rose-600 cursor-pointer ml-0.5"
                        title="ამოშლა"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right 7 cols: Working Hours Configuration (Auto vs Manual per day) */}
        <div className="xl:col-span-7 rounded-2xl bg-slate-50/80 border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                2. სამუშაო საათების განაწილება
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                ავტომატურად ყველა დღეზე ან ხელით კონკრეტულ დღეებზე
              </p>
            </div>

            {/* Auto vs Manual Mode Toggle */}
            <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 text-xs shrink-0">
              <button
                type="button"
                onClick={() => handleModeSwitch('AUTO')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  scheduleMode === 'AUTO'
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">bolt</span>
                <span>ავტომატური</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('MANUAL')}
                className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition cursor-pointer ${
                  scheduleMode === 'MANUAL'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">edit_calendar</span>
                <span>ხელით (დღეების მიხედვით)</span>
              </button>
            </div>
          </div>

          {scheduleMode === 'AUTO' ? (
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    სამუშაო საათი (აქედან • 24სთ)
                  </label>
                  <TimePicker24h
                    value={defaultStartTime}
                    onChange={(val) => {
                      setDefaultStartTime(val);
                      if (calcHoursBetween(val, defaultEndTime) > 0) {
                        handleApplyAutoToAll(val, defaultEndTime);
                      }
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    სამუშაო საათი (აქამდე • 24სთ)
                  </label>
                  <TimePicker24h
                    value={defaultEndTime}
                    onChange={(val) => {
                      setDefaultEndTime(val);
                      if (calcHoursBetween(defaultStartTime, val) > 0) {
                        handleApplyAutoToAll(defaultStartTime, val);
                      }
                    }}
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-blue-900">დღიური საათები:</span>
                  <span className="text-sm font-extrabold font-mono text-primary">
                    {dailyDefaultHours} სთ
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
                <span>
                  ავტომატურ რეჟიმში მითითებული ინტერვალი (<strong className="font-mono">{defaultStartTime} – {defaultEndTime}</strong>) გავრცელდება კალენდარში მონიშნულ ყველა (<strong>{allowedDays.length}</strong>) დღეზე.
                </span>
                <button
                  type="button"
                  onClick={() => handleApplyAutoToAll()}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] cursor-pointer"
                >
                  ყველაზე გამოყენება
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {allowedDays.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  ხელით საათების გასაწერად ჯერ კალენდარში აირჩიეთ სამუშაო დღეები.
                </div>
              ) : (
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {allowedDays.map((slot) => {
                    const hrs = calcHoursBetween(slot.startTime, slot.endTime);
                    return (
                      <div
                        key={slot.date}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                      >
                        <div className="min-w-[140px]">
                          <span className="font-mono font-bold text-xs text-slate-900 block">
                            {formatNumericDate(slot.date)}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {getWeekdayName(slot.date)}
                            {slot.date === todayYmd ? ' • დღეს' : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <TimePicker24h
                            size="sm"
                            value={slot.startTime}
                            onChange={(val) => handleUpdateDayTime(slot.date, 'startTime', val)}
                          />
                          <span className="text-slate-400 text-xs">—</span>
                          <TimePicker24h
                            size="sm"
                            value={slot.endTime}
                            onChange={(val) => handleUpdateDayTime(slot.date, 'endTime', val)}
                          />
                          <span
                            className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold ${
                              hrs > 0
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {hrs} სთ
                          </span>
                          <button
                            type="button"
                            onClick={() => handleApplyAutoToAll(slot.startTime, slot.endTime)}
                            title="ამ საათების ყველა დღეზე გავრცელება"
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-semibold text-slate-700 cursor-pointer"
                          >
                            ყველაზე
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAllowedDays((prev) => prev.filter((d) => d.date !== slot.date))
                            }
                            title="დღის წაშლა"
                            className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[16px]">delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Save Button Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-[11px] text-slate-500">
              {savedWs?.nextSlot ? (
                <span>
                  მომდევნო სამუშაო ფანჯარა:{' '}
                  <strong className="font-mono text-slate-800">
                    {formatNumericDate(savedWs.nextSlot.date)} ({savedWs.nextSlot.startTime}–{savedWs.nextSlot.endTime})
                  </strong>
                </span>
              ) : enforceSchedule && allowedDays.length > 0 ? (
                <span>არჩეული დღეები მზადაა შესანახად</span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !activeStaff || isMonitoringMode}
              title={disabledTitle}
              className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[18px]">save</span>
              <span>{saving ? 'ინახება...' : 'სამუშაო გრაფიკის შენახვა & სინქრონიზაცია'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* CALENDLY-STYLE INTERACTIVE CALENDAR MODAL */}
      {/* ========================================================================= */}
      {isCalendarOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setIsCalendarOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 bg-gradient-to-r from-indigo-700 to-blue-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-white/15 flex items-center justify-center">
                  <span className="material-symbols-outlined text-[22px]">calendar_month</span>
                </div>
                <div>
                  <h3 className="text-base font-bold">
                    სამუშაო დღეების კალენდარი — {activeStaff?.fullName}
                  </h3>
                  <p className="text-xs text-blue-100">
                    მონიშნეთ ზუსტი სამუშაო დღეები ან აირჩიეთ თარიღების დიაპაზონი (Calendly-ს სტილი)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCalendarOpen(false)}
                className="size-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-12 gap-6">
              {/* Left 7 cols: Calendly Monthly Grid */}
              <div className="md:col-span-7 space-y-4">
                {/* Mode Switch + Skip Weekends */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCalendarSelectionMode('MULTI');
                        setRangeAnchor(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        calendarSelectionMode === 'MULTI'
                          ? 'bg-primary text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      დღეების მონიშვნა
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCalendarSelectionMode('RANGE');
                        setRangeAnchor(null);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        calendarSelectionMode === 'RANGE'
                          ? 'bg-indigo-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      დიაპაზონი (-დან – -მდე)
                    </button>
                  </div>

                  {calendarSelectionMode === 'RANGE' && (
                    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer pr-1">
                      <input
                        type="checkbox"
                        checked={skipWeekendsInRange}
                        onChange={(e) => setSkipWeekendsInRange(e.target.checked)}
                        className="rounded border-slate-300 text-primary focus:ring-primary"
                      />
                      <span>შაბათ-კვირის გამოტოვება</span>
                    </label>
                  )}
                </div>

                {calendarSelectionMode === 'RANGE' && (
                  <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-800 font-medium">
                    {rangeAnchor
                      ? `საწყისი თარიღი არჩეულია: ${formatNumericDate(rangeAnchor)} — ახლა დააჭირეთ დასრულების თარიღს.`
                      : 'დიაპაზონისთვის ჯერ აირჩიეთ საწყისი თარიღი, შემდეგ საბოლოო თარიღი.'}
                  </div>
                )}

                {/* Month Navigation */}
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth0 === 0) {
                        setCalMonth0(11);
                        setCalYear((y) => y - 1);
                      } else {
                        setCalMonth0((m) => m - 1);
                      }
                    }}
                    className="size-9 rounded-full border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">chevron_left</span>
                  </button>

                  <h4 className="text-sm font-bold text-slate-900">
                    {GEORGIAN_MONTHS[calMonth0]} {calYear}
                  </h4>

                  <button
                    type="button"
                    onClick={() => {
                      if (calMonth0 === 11) {
                        setCalMonth0(0);
                        setCalYear((y) => y + 1);
                      } else {
                        setCalMonth0((m) => m + 1);
                      }
                    }}
                    className="size-9 rounded-full border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[20px]">chevron_right</span>
                  </button>
                </div>

                {/* Weekday Header */}
                <div className="grid grid-cols-7 gap-1.5 text-center">
                  {GEORGIAN_WEEKDAYS_SHORT.map((wd, idx) => (
                    <div
                      key={wd}
                      className={`text-[11px] font-bold uppercase py-1 ${
                        idx >= 5 ? 'text-rose-500' : 'text-slate-400'
                      }`}
                    >
                      {wd}
                    </div>
                  ))}

                  {/* Calendar Day Pills */}
                  {calendarCells.map((cell, i) => {
                    if (!cell.ymd || !cell.day) {
                      return <div key={`empty-${i}`} className="h-10" />;
                    }
                    const isSelected = selectedDatesSet.has(cell.ymd);
                    const isAnchor = rangeAnchor === cell.ymd;
                    const isToday = cell.ymd === todayYmd;
                    const weekend = isWeekendYmd(cell.ymd);

                    return (
                      <button
                        key={cell.ymd}
                        type="button"
                        onClick={() => handleCalendarDayClick(cell.ymd!)}
                        className={`h-10 w-full rounded-full text-xs font-bold font-mono flex items-center justify-center transition-all cursor-pointer relative ${
                          isAnchor
                            ? 'bg-indigo-600 text-white ring-4 ring-indigo-200 shadow-sm'
                            : isSelected
                              ? 'bg-primary text-white shadow-sm hover:bg-primary-hover'
                              : weekend
                                ? 'bg-slate-50 text-slate-400 hover:bg-blue-50 hover:text-primary'
                                : 'bg-blue-50/50 text-slate-800 hover:bg-blue-100 hover:text-primary'
                        }`}
                      >
                        <span>{cell.day}</span>
                        {isToday && (
                          <span
                            className={`absolute bottom-1 size-1 rounded-full ${
                              isSelected || isAnchor ? 'bg-white' : 'bg-primary'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right 5 cols: Presets & Selected List */}
              <div className="md:col-span-5 flex flex-col justify-between gap-4 bg-slate-50 rounded-2xl border border-slate-200 p-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      არჩეული დღეები ({allowedDays.length})
                    </span>
                    {allowedDays.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleQuickPreset('CLEAR')}
                        className="text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        გასუფთავება
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickPreset('MONTH_WORKDAYS')}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-primary text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      თვის სამუშაო დღეები
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickPreset('WORKWEEK')}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-primary text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      მიმდინარე კვირა
                    </button>
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-2.5 max-h-56 overflow-y-auto space-y-1">
                    {allowedDays.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-8">
                        აირჩიეთ დღეები კალენდარში
                      </p>
                    ) : (
                      allowedDays.map((slot) => (
                        <div
                          key={slot.date}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 text-xs"
                        >
                          <div>
                            <span className="font-mono font-bold text-slate-800">
                              {formatNumericDate(slot.date)}
                            </span>
                            <span className="text-[10px] text-slate-500 ml-1.5">
                              {getWeekdayName(slot.date)}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setAllowedDays((prev) => prev.filter((d) => d.date !== slot.date))
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">close</span>
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsCalendarOpen(false)}
                  className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[17px]">check</span>
                  <span>დადასტურება ({allowedDays.length} დღე)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
