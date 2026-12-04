'use client';

import React, { useState } from 'react';
import { opsBackendService, resolveMediaUrl } from '@/services';
import {
  HR_DOC_TEMPLATES_BY_GENDER,
  HrGenderCode,
  HrUploadedDocumentItem,
} from './hrStaffHelpers';

interface HrDocumentsChecklistUploadProps {
  gender: HrGenderCode;
  documents: HrUploadedDocumentItem[];
  onChange: (nextDocs: HrUploadedDocumentItem[]) => Promise<void> | void;
  allowDownload?: boolean;
  disabled?: boolean;
}

export default function HrDocumentsChecklistUpload({
  gender,
  documents,
  onChange,
  allowDownload = false,
  disabled = false,
}: HrDocumentsChecklistUploadProps) {
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Dynamic "Other Documents" (+) builder row state
  const [showOtherAdder, setShowOtherAdder] = useState(false);
  const [customDocLabel, setCustomDocLabel] = useState('');
  const [uploadingOther, setUploadingOther] = useState(false);

  const templates = HR_DOC_TEMPLATES_BY_GENDER[gender] || HR_DOC_TEMPLATES_BY_GENDER.MALE;
  const standardDocTypes = new Set(templates.map((t) => t.docType));
  const otherDocs = documents.filter(
    (d) => d.docType === 'OTHER' || !standardDocTypes.has(d.docType),
  );

  const handleUploadTemplateFile = async (
    docType: string,
    docLabel: string,
    file: File,
  ) => {
    setUploadError(null);
    setUploadingKey(docType);
    try {
      const uploaded = await opsBackendService.uploadHrDocument(file);
      const newEntry: HrUploadedDocumentItem = {
        id: `${docType}-${Date.now()}`,
        docType,
        docLabel,
        fileName: uploaded.fileName,
        fileUrl: uploaded.fileUrl,
        mimeType: uploaded.mimeType,
        fileSize: uploaded.fileSize,
        uploadedAt: new Date().toISOString(),
      };
      const filtered = documents.filter((d) => d.docType !== docType);
      await onChange([...filtered, newEntry]);
    } catch (err: any) {
      setUploadError(err?.message || 'ფაილის ატვირთვა ვერ მოხერხდა');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleUploadOtherFile = async (file: File) => {
    const cleanLabel = customDocLabel.trim();
    if (!cleanLabel) {
      setUploadError('გთხოვთ ჯერ მიუთითოთ დოკუმენტის დასახელება');
      return;
    }
    setUploadError(null);
    setUploadingOther(true);
    try {
      const uploaded = await opsBackendService.uploadHrDocument(file);
      const newEntry: HrUploadedDocumentItem = {
        id: `OTHER-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        docType: 'OTHER',
        docLabel: cleanLabel,
        fileName: uploaded.fileName,
        fileUrl: uploaded.fileUrl,
        mimeType: uploaded.mimeType,
        fileSize: uploaded.fileSize,
        uploadedAt: new Date().toISOString(),
      };
      await onChange([...documents, newEntry]);
      setCustomDocLabel('');
      setShowOtherAdder(false);
    } catch (err: any) {
      setUploadError(err?.message || 'დამატებითი დოკუმენტის ატვირთვა ვერ მოხერხდა');
    } finally {
      setUploadingOther(false);
    }
  };

  const handleRemoveDoc = async (docId: string) => {
    await onChange(documents.filter((d) => d.id !== docId));
  };

  return (
    <div className="space-y-3">
      {uploadError && (
        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <span className="material-symbols-outlined text-base">error</span>
          <span>{uploadError}</span>
        </div>
      )}

      {/* Checklist items 1..7 */}
      <div className="space-y-2">
        {templates.map((tpl, idx) => {
          const uploadedDoc = documents.find((d) => d.docType === tpl.docType);
          const isBusy = uploadingKey === tpl.docType || disabled;

          return (
            <div
              key={tpl.docType}
              className={`p-3 rounded-xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                uploadedDoc
                  ? 'bg-emerald-50/45 border-emerald-200'
                  : 'bg-white border-border-subtle'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    uploadedDoc
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]">{tpl.icon}</span>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-text-primary flex items-center gap-1.5 flex-wrap">
                    <span className="text-slate-400 font-mono">{idx + 1}.</span>
                    <span>{tpl.docLabel}</span>
                    {uploadedDoc && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        <span className="material-symbols-outlined text-[11px]">check_circle</span>
                        ატვირთულია
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-muted mt-0.5">{tpl.description}</p>
                  {uploadedDoc && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-700">
                      <span className="truncate max-w-[260px]" title={uploadedDoc.fileName}>
                        📎 {uploadedDoc.fileName}
                      </span>
                      {uploadedDoc.fileSize && (
                        <span className="text-text-muted">({uploadedDoc.fileSize})</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {uploadedDoc && allowDownload && (
                  <a
                    href={resolveMediaUrl(uploadedDoc.fileUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 hover:bg-blue-50 text-primary text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                    <span>ნახვა</span>
                  </a>
                )}

                <label
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition shadow-2xs ${
                    isBusy ? 'opacity-50 pointer-events-none' : ''
                  } ${
                    uploadedDoc
                      ? 'bg-white border border-slate-300 hover:bg-slate-50 text-text-primary'
                      : 'bg-primary hover:bg-[#0A37CA] text-white'
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {uploadingKey === tpl.docType ? 'progress_activity' : 'upload_file'}
                  </span>
                  <span>
                    {uploadingKey === tpl.docType
                      ? 'იტვირთება...'
                      : uploadedDoc
                      ? 'ფაილის შეცვლა'
                      : 'ფაილის ატვირთვა'}
                  </span>
                  <input
                    type="file"
                    disabled={isBusy}
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleUploadTemplateFile(tpl.docType, tpl.docLabel, f);
                    }}
                  />
                </label>

                {uploadedDoc && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveDoc(uploadedDoc.id)}
                    title="დოკუმენტის მოშლა"
                    className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer disabled:opacity-40"
                  >
                    <span className="material-symbols-outlined text-[15px]">delete</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 8. Other custom documents section with (+) button */}
      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-mono text-xs font-bold">8.</span>
            <span className="material-symbols-outlined text-primary text-[18px]">note_add</span>
            <div>
              <span className="text-xs font-bold text-text-primary">სხვა დოკუმენტები</span>
              <p className="text-[11px] text-text-muted">
                დამატებითი დოკუმენტები (მიუთითეთ დასახელება და ატვირთეთ ფაილი)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setUploadError(null);
              setShowOtherAdder((prev) => !prev);
            }}
            className="px-3 py-1.5 rounded-lg bg-white border border-primary/40 hover:bg-blue-50 text-primary text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition shadow-2xs"
          >
            <span className="material-symbols-outlined text-[16px]">
              {showOtherAdder ? 'remove' : 'add'}
            </span>
            <span>{showOtherAdder ? 'დახურვა' : 'დამატება'}</span>
          </button>
        </div>

        {showOtherAdder && (
          <div className="p-3 rounded-xl bg-white border border-blue-200 space-y-2.5 animate-fadeIn">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-7">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  დოკუმენტის დასახელება <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={customDocLabel}
                  onChange={(e) => setCustomDocLabel(e.target.value)}
                  placeholder="მაგ: დიპლომი, სერტიფიკატი, საბანკო რეკვიზიტები..."
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs focus:outline-none focus:border-primary"
                />
              </div>
              <div className="sm:col-span-5">
                <label
                  className={`w-full py-2 px-3 rounded-lg bg-primary hover:bg-[#0A37CA] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    uploadingOther || disabled ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">upload_file</span>
                  <span>{uploadingOther ? 'იტვირთება...' : 'ფაილის არჩევა & ატვირთვა'}</span>
                  <input
                    type="file"
                    disabled={uploadingOther || disabled}
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleUploadOtherFile(f);
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {otherDocs.length > 0 && (
          <div className="space-y-2">
            {otherDocs.map((doc) => (
              <div
                key={doc.id}
                className="p-2.5 rounded-lg bg-white border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-text-primary">{doc.docLabel}</div>
                  <div className="text-[11px] font-mono text-text-muted truncate max-w-[300px]">
                    📎 {doc.fileName} {doc.fileSize ? `(${doc.fileSize})` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {allowDownload && (
                    <a
                      href={resolveMediaUrl(doc.fileUrl)}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-primary text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                      <span>ნახვა</span>
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveDoc(doc.id)}
                    className="p-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 cursor-pointer"
                    title="წაშლა"
                  >
                    <span className="material-symbols-outlined text-[15px]">delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
