'use client';

import React, { useMemo, useState } from 'react';
import { crmBackendService, resolveMediaUrl } from '@/services';
import { formatDateDdMmYyyy } from '@/utils/statute';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';

export type DisputeStatusValue =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'RESOLVED_ACCEPTED'
  | 'RESOLVED_REJECTED';

const DISPUTE_STATUS_OPTIONS: Array<{
  value: DisputeStatusValue;
  label: string;
  chipCls: string;
  badgeCls: string;
}> = [
  {
    value: 'OPEN',
    label: 'მიმდინარე',
    chipCls: 'bg-rose-600 text-white border-rose-600',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  {
    value: 'UNDER_REVIEW',
    label: 'დაზუსტებაში',
    chipCls: 'bg-amber-600 text-white border-amber-600',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    value: 'RESOLVED_ACCEPTED',
    label: 'გადაწყვეტილი',
    chipCls: 'bg-emerald-600 text-white border-emerald-600',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    value: 'RESOLVED_REJECTED',
    label: 'უარყოფილი',
    chipCls: 'bg-slate-700 text-white border-slate-700',
    badgeCls: 'bg-slate-100 text-slate-700 border-slate-200',
  },
];

interface CrmDisputesViewProps {
  disputes: any[];
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onOpenCase: (dispute: any) => void;
}

/** Dedicated tab view on /crm displaying opened disputes, reasons, and uploaded documents. */
export default function CrmDisputesView({
  disputes,
  loading,
  onRefresh,
  onOpenCase,
}: CrmDisputesViewProps) {
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [statusFilter, setStatusFilter] = useState<'ALL' | DisputeStatusValue>('ALL');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map = {
      ALL: disputes.length,
      OPEN: 0,
      UNDER_REVIEW: 0,
      RESOLVED_ACCEPTED: 0,
      RESOLVED_REJECTED: 0,
    };
    for (const d of disputes) {
      if (d.status in map) {
        map[d.status as DisputeStatusValue]++;
      }
    }
    return map;
  }, [disputes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return disputes.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (!q) return true;
      const hay = [
        d.caseNumber,
        d.debtorName,
        d.debtorPersonalId,
        d.creditorName,
        d.reason,
        d.resolutionNotes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [disputes, statusFilter, search]);

  const handleStatusChange = async (dispute: any, nextStatus: DisputeStatusValue) => {
    setUpdatingId(dispute.id);
    try {
      await crmBackendService.updateDisputeStatus(dispute.id, { status: nextStatus });
      await onRefresh();
    } catch (err: any) {
      alert(err?.message || 'დავის სტატუსის განახლება ვერ მოხერხდა');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleUploadDoc = async (dispute: any, file: File) => {
    setUploadingId(dispute.id);
    try {
      await crmBackendService.uploadDisputeDocument(file, {
        disputeId: dispute.id,
        claimId: dispute.claimId,
      });
      await onRefresh();
    } catch (err: any) {
      alert(err?.message || 'დოკუმენტის ატვირთვა ვერ მოხერხდა');
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <main className="flex-1 w-full max-w-[1680px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <section className="bg-surface-card rounded-xl border border-border-subtle p-6 shadow-sm space-y-5">
        {/* Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-primary text-white border-primary shadow-2xs'
                  : 'bg-slate-50 border-border-subtle text-text-secondary hover:bg-slate-100'
              }`}
            >
              ყველა დავა ({counts.ALL})
            </button>
            {DISPUTE_STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                  statusFilter === opt.value
                    ? `${opt.chipCls} shadow-2xs`
                    : 'bg-slate-50 border-border-subtle text-text-secondary hover:bg-slate-100'
                }`}
              >
                {opt.label} ({counts[opt.value]})
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-72">
              <span className="material-symbols-outlined text-[17px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2">
                search
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ძებნა საქმით, დებიტორით, მიზეზით..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-border-subtle bg-white text-xs outline-none focus:border-primary"
              />
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="h-9 px-3.5 rounded-xl bg-white border border-border-subtle text-text-secondary hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <span className={`material-symbols-outlined text-[17px] ${loading ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>განახლება</span>
            </button>
          </div>
        </div>

        {/* Disputes Table */}
        <div className="overflow-x-auto rounded-xl border border-border-subtle shadow-2xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-border-subtle text-label-md font-label-md text-text-muted uppercase tracking-wider whitespace-nowrap">
                <th className="py-3 px-4">საქმე / პ/ნ ან ს/კ</th>
                <th className="py-3 px-4">დებიტორი</th>
                <th className="py-3 px-4">კრედიტორი &amp; თანხა</th>
                <th className="py-3 px-4">რაზე გაიხსნა დავა</th>
                <th className="py-3 px-4">გახსნის თარიღი</th>
                <th className="py-3 px-4">დავის დოკუმენტები</th>
                <th className="py-3 px-4">დავის სტატუსი</th>
                <th className="py-3 px-4 text-right">ბარათი</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle bg-white text-text-primary">
              {loading && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-text-muted">
                    <span className="material-symbols-outlined text-2xl animate-spin text-primary block mx-auto mb-2">
                      sync
                    </span>
                    დავების რეესტრი იტვირთება...
                  </td>
                </tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-text-muted">
                    <span className="material-symbols-outlined text-3xl text-slate-300 block mx-auto mb-2">
                      gavel
                    </span>
                    გახსნილი დავები არ მოიძებნა. კომუნიკაციისას „დავის გახსნა“-ს მონიშვნის შემდეგ საქმეები აქ გამოჩნდება.
                  </td>
                </tr>
              )}
              {!loading &&
                filtered.map((d) => {
                  const st =
                    DISPUTE_STATUS_OPTIONS.find((o) => o.value === d.status) ||
                    DISPUTE_STATUS_OPTIONS[0];
                  const docs = Array.isArray(d.documents) ? d.documents : [];
                  return (
                    <tr key={d.id} className="hover:bg-slate-50/80 transition-colors align-top">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono font-bold text-primary">#{d.caseNumber}</p>
                        <p className="font-mono text-[11px] text-text-muted">{d.debtorPersonalId}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-text-primary">{d.debtorName}</p>
                        <p className="text-[11px] text-text-muted font-mono">
                          {d.debtorPhone || '—'}
                          {d.debtorEmail ? ` • ${d.debtorEmail}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-medium text-slate-800">{d.creditorName}</p>
                        <p className="font-mono font-bold text-slate-900">
                          {Number(d.remainingAmount || 0).toLocaleString('ka-GE')} ₾
                        </p>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="font-semibold text-purple-950">{d.reason}</p>
                        {d.resolutionNotes && (
                          <p className="text-[11px] text-text-muted mt-0.5 line-clamp-2">
                            {d.resolutionNotes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        {formatDateDdMmYyyy(d.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1.5 items-start">
                          {docs.length > 0 ? (
                            docs.map((doc: any, i: number) => (
                              <a
                                key={doc.id || i}
                                href={resolveMediaUrl(doc.fileUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 text-[11px] font-semibold hover:bg-purple-100 max-w-[200px]"
                                title={doc.title || doc.fileName}
                              >
                                <span className="material-symbols-outlined text-[13px] shrink-0">
                                  description
                                </span>
                                <span className="truncate">{doc.title || doc.fileName}</span>
                              </a>
                            ))
                          ) : (
                            <span className="text-[11px] text-text-muted">ფაილი არაა</span>
                          )}
                          <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-300 hover:bg-slate-100 text-[10px] font-bold text-slate-700 cursor-pointer">
                            <span className="material-symbols-outlined text-[12px]">upload_file</span>
                            <span>{uploadingId === d.id ? 'იტვირთება...' : '+ ფაილი'}</span>
                            <input
                              type="file"
                              disabled={uploadingId === d.id || isMonitoringMode}
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handleUploadDoc(d, f);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          value={d.status}
                          disabled={updatingId === d.id || isMonitoringMode}
                          title={disabledTitle}
                          onChange={(e) =>
                            handleStatusChange(d, e.target.value as DisputeStatusValue)
                          }
                          className={`h-8 px-2 rounded-lg border text-[11px] font-bold outline-none cursor-pointer disabled:opacity-50 ${st.badgeCls}`}
                        >
                          {DISPUTE_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenCase(d)}
                          className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-[14px]">folder_open</span>
                          <span>ბარათი</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
