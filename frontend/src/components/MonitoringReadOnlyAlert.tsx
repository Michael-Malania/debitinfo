'use client';

import React from 'react';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';

interface MonitoringReadOnlyAlertProps {
  compact?: boolean;
  className?: string;
}

/** Shows a clear read-only lock banner inside forms/modals during monitoring mode. */
export default function MonitoringReadOnlyAlert({
  compact = false,
  className = '',
}: MonitoringReadOnlyAlertProps) {
  const { isMonitoringMode } = useMonitoringMode();
  if (!isMonitoringMode) return null;

  if (compact) {
    return (
      <div
        role="status"
        className={`flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold ${className}`}
      >
        <span className="material-symbols-outlined text-[16px] text-amber-700 shrink-0">lock</span>
        <span>მონიტორინგის რეჟიმში ჩასწორება და შენახვა შეუძლებელია</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold shadow-2xs ${className}`}
    >
      <span className="material-symbols-outlined text-[18px] text-amber-700 shrink-0">lock</span>
      <span>
        მონიტორინგის რეჟიმი (მხოლოდ ნახვა): თანამშრომლის გვერდზე მონაცემების ჩასწორება, გაგზავნა ან წაშლა შეუძლებელია.
      </span>
    </div>
  );
}
