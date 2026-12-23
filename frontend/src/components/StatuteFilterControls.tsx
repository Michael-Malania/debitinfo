'use client';

import React from 'react';
import { StatuteFilterOption, StatuteToneCounts } from '@/utils/statute';

interface StatuteFilterProps {
  value: StatuteFilterOption;
  counts: StatuteToneCounts;
  onChange: (next: StatuteFilterOption) => void;
}

/** Dropdown control inside multi-parameter filter grids for 3-year statute filtering. */
export function StatuteFilterSelect({ value, counts, onChange }: StatuteFilterProps) {
  const attentionCount = counts.warning + counts.expired;
  return (
    <div>
      <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">
        ხანდაზმულობის კონტროლი
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as StatuteFilterOption)}
        className="w-full h-9 px-2.5 rounded-lg bg-white border border-border-subtle text-xs font-medium outline-none focus:border-primary cursor-pointer"
      >
        <option value="ALL">ყველა სესხი ({counts.total})</option>
        <option value="WARNING">მიახლოებული ≤ 90 დღე ({counts.warning})</option>
        <option value="EXPIRED">ხანდაზმული სესხები ({counts.expired})</option>
        <option value="ATTENTION">ყველა საკონტროლო ({attentionCount})</option>
        <option value="NORMAL">ჩვეულებრივი ({counts.normal})</option>
      </select>
    </div>
  );
}
