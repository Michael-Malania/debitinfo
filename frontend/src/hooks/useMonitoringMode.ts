'use client';

import { useEffect, useState } from 'react';
import { isMonitoringModeClient } from '@/services/apiClient';

export const MONITORING_READONLY_MESSAGE =
  'მონიტორინგის რეჟიმში მონაცემების ჩასწორება შეუძლებელია';

export const MONITORING_DISABLED_TITLE =
  'მონიტორინგის რეჟიმში ეს ქმედება შეუძლებელია (მხოლოდ ნახვის რეჟიმი)';

/** Tracks whether the current browser session is an Analyst monitoring (impersonated) session. */
export function useMonitoringMode() {
  const [isMonitoringMode, setIsMonitoringMode] = useState<boolean>(false);

  useEffect(() => {
    const sync = () => setIsMonitoringMode(isMonitoringModeClient());
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('impersonation-changed', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('impersonation-changed', sync);
    };
  }, []);

  return {
    isMonitoringMode,
    monitorNotice: MONITORING_READONLY_MESSAGE,
    disabledTitle: isMonitoringMode ? MONITORING_DISABLED_TITLE : undefined,
  };
}
