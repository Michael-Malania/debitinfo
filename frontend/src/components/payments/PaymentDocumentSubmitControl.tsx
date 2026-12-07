'use client';

import React, { useEffect, useState } from 'react';
import { paymentsService, PaymentReceiptItem } from '@/services';
import { BASE_URL } from '@/services/apiClient';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';
import MonitoringReadOnlyAlert from '@/components/MonitoringReadOnlyAlert';

interface PaymentDocumentSubmitControlProps {
  claimId?: string;
  caseNumber?: string;
  debtorPersonalId?: string;
  debtorName?: string;
  creditorName?: string;
  defaultAmount?: number;
  title?: string;
  onSubmitted?: (created: PaymentReceiptItem) => void;
}

const ROLE_LABELS_KA: Record<string, string> = {
  ANALYST: 'ანალიტიკოსი',
  OPERATOR: 'კრედიტ მენეჯერი',
  LEGAL: 'იურისტი',
  FIELD_OFFICER: 'ვიზიტორი',
  ACCOUNTANT: 'ბუღალტერი',
  DEBTOR: 'დებიტორი',
  ADMIN: 'ადმინისტრატორი',
};

export default function PaymentDocumentSubmitControl({
  claimId,
  caseNumber,
  debtorPersonalId,
  debtorName,
  creditorName,
  defaultAmount,
  title = 'გადახდის დოკუმენტის გაგზავნა ბუღალტერიაში',
  onSubmitted,
}: PaymentDocumentSubmitControlProps) {
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [submissions, setSubmissions] = useState<PaymentReceiptItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [docTitle, setDocTitle] = useState('საბანკო გადარიცხვის ქვითარი');
  const [amountInput, setAmountInput] = useState(
    defaultAmount && defaultAmount > 0 ? String(defaultAmount) : '',
  );
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const lookupKey = claimId || caseNumber;

  const loadSubmissions = async () => {
    setLoading(true);
    try {
      const list = await paymentsService.getMySubmissions(lookupKey);
      setSubmissions(Array.isArray(list) ? list : []);
    } catch {
      // ignore fetch error when user not authorized or offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubmissions();
  }, [lookupKey]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amountInput);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFeedback({ type: 'err', text: 'მიუთითეთ ვალიდური გადახდილი თანხა (₾).' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      let receiptFileUrl: string | undefined;
      let resolvedDocTitle = docTitle.trim() || 'გადახდის დოკუმენტი';

      if (selectedFile) {
        const uploaded = await paymentsService.uploadPaymentDocument(selectedFile);
        receiptFileUrl = uploaded.fileUrl;
        if (!docTitle.trim()) {
          resolvedDocTitle = uploaded.fileName;
        }
      }

      const created = await paymentsService.submitStaffDocument({
        claimId,
        caseNumber,
        debtorPersonalId,
        amount: numericAmount,
        paymentDate,
        documentTitle: resolvedDocTitle,
        receiptFileUrl,
        notes: notes.trim() || undefined,
      });

      setSubmissions((prev) => [created, ...prev]);
      setFeedback({
        type: 'ok',
        text: `დოკუმენტი #${created.receiptNumber} გაიგზავნა ბუღალტერიაში ვერიფიკაციაზე.`,
      });
      setSelectedFile(null);
      setNotes('');
      setShowForm(false);
      onSubmitted?.(created);
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'გადახდის დოკუმენტის გაგზავნა ვერ მოხერხდა',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const rejectedCount = submissions.filter((s) => s.status === 'REJECTED').length;

  return (
    <div className="rounded-xl border border-amber-200/90 bg-amber-50/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">receipt_long</span>
          </div>
          <div>
            <h4 className="text-xs font-bold text-slate-900">{title}</h4>
            <p className="text-[11px] text-slate-600">
              {creditorName ? `კომპანია: ${creditorName}` : 'ბუღალტერიაში გადაგზავნილი გადახდის დოკუმენტები'}
              {debtorName ? ` • ${debtorName}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {rejectedCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-bold">
              {rejectedCount} უარყოფილი / დაბრუნებული
            </span>
          )}
          <button
            type="button"
            disabled={isMonitoringMode}
            title={disabledTitle}
            onClick={() => setShowForm((p) => !p)}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1 shadow-2xs transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[15px]">
              {isMonitoringMode ? 'lock' : showForm ? 'close' : 'upload_file'}
            </span>
            <span>{showForm ? 'დახურვა' : '+ დოკუმენტის გაგზავნა'}</span>
          </button>
        </div>
      </div>

      <MonitoringReadOnlyAlert compact />

      {feedback && (
        <div
          className={`p-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="p-3.5 rounded-xl bg-white border border-amber-200 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">დოკუმენტის დასახელება *</label>
              <input
                type="text"
                required
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="მაგ: TBC გადარიცხვის ქვითარი"
                className="w-full px-3 py-1.5 rounded-lg border border-border-subtle bg-white focus:border-amber-600 outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">გადახდილი თანხა (₾) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-1.5 rounded-lg border border-border-subtle bg-white font-mono focus:border-amber-600 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">გადახდის თარიღი</label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-border-subtle bg-white focus:border-amber-600 outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ქვითრის / საბანკო ფაილი (PDF/სურათი)</label>
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="w-full px-2 py-1 rounded-lg border border-border-subtle bg-slate-50 text-[11px]"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">დამატებითი კომენტარი ბუღალტრისთვის</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="მაგ: გადაიხადა გრაფიკის მიხედვით, გადაამოწმეთ ჩარიცხვა"
              className="w-full px-3 py-1.5 rounded-lg border border-border-subtle bg-white focus:border-amber-600 outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 rounded-lg border border-border-subtle text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              გაუქმება
            </button>
            <button
              type="submit"
              disabled={submitting || isMonitoringMode}
              title={disabledTitle}
              className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {submitting ? 'იგზავნება...' : 'ბუღალტერიაში გაგზავნა'}
            </button>
          </div>
        </form>
      )}

      {/* List of submitted payment documents and verification/rejection feedback */}
      {loading ? (
        <div className="text-[11px] text-slate-500">იტვირთება გაგზავნილი დოკუმენტები...</div>
      ) : submissions.length === 0 ? (
        <div className="text-[11px] text-slate-500 italic">
          ამ საქმეზე ბუღალტერიაში გადაგზავნილი გადახდის დოკუმენტები ჯერ არ არის.
        </div>
      ) : (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {submissions.map((item) => {
            const isRejected = item.status === 'REJECTED';
            const isVerified =
              item.status === 'CONFIRMED_BY_ACCOUNTANT' || item.status === 'CONFIRMED_BY_CREDITOR';
            const fileHref =
              item.receiptFileUrl && item.receiptFileUrl.startsWith('/uploads/')
                ? `${BASE_URL}${item.receiptFileUrl}`
                : null;

            return (
              <div
                key={item.id}
                className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                  isRejected
                    ? 'bg-rose-50/90 border-rose-300 text-rose-950'
                    : isVerified
                    ? 'bg-emerald-50/80 border-emerald-200 text-slate-900'
                    : 'bg-white border-border-subtle text-slate-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-primary">#{item.receiptNumber}</span>
                    <span className="font-semibold">
                      {item.documentTitle || 'გადახდის დოკუმენტი'}
                    </span>
                    <span className="font-mono font-bold text-emerald-700">
                      +{Number(item.amount).toLocaleString('ka-GE')} ₾
                    </span>
                    {item.submittedByRole && (
                      <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 text-[10px]">
                        {ROLE_LABELS_KA[item.submittedByRole] || item.submittedByRole}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {fileHref && (
                      <a
                        href={fileHref}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-0.5 rounded bg-white border border-border-subtle text-[11px] font-semibold text-primary hover:bg-slate-50"
                      >
                        ფაილი
                      </a>
                    )}
                    {isRejected ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                        უარყოფილია &amp; დაბრუნებულია
                      </span>
                    ) : isVerified ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                        დადასტურებულია
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                        ვერიფიკაციის მოლოდინში
                      </span>
                    )}
                  </div>
                </div>

                {isRejected && item.rejectionReason && (
                  <div className="p-2 rounded-lg bg-white border border-rose-200 text-[11px] text-rose-800">
                    <strong>ბუღალტრის უარყოფის მიზეზი ({item.rejectedByName || 'ბუღალტერი'}):</strong>{' '}
                    {item.rejectionReason}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
