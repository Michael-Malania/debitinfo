'use client';

import React, { useState, useEffect } from 'react';
import { DetailedLegalCase } from '@/types';
import { legalService, resolveMediaUrl } from '@/services';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';
import MonitoringReadOnlyAlert from '@/components/MonitoringReadOnlyAlert';
import {
  formatDateDdMmYyyy,
  getStatuteHighlightState,
  getTodayUtcMidnight,
} from '@/utils/statute';

interface ProofFileLike {
  id?: string;
  name?: string;
  title?: string;
  fileName?: string;
  fileUrl?: string;
  fileType?: string;
  fileSize?: string;
  sizeFormatted?: string;
  uploadedAt?: string;
  createdAt?: string;
  docType?: string;
  documentType?: string;
  category?: string;
}

function getProofFileVisuals(doc: ProofFileLike, idx: number) {
  const displayName = doc.name || doc.title || doc.fileName || `დოკუმენტი #${idx + 1}`;
  const lowerName = String(doc.fileName || displayName).toLowerCase();
  const isPdf = lowerName.endsWith('.pdf') || String(doc.fileType || '').includes('pdf');
  const isExcel =
    lowerName.endsWith('.xlsx') ||
    lowerName.endsWith('.xls') ||
    lowerName.endsWith('.csv');
  const isWord = lowerName.endsWith('.docx') || lowerName.endsWith('.doc');
  const isImage =
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.webp') ||
    String(doc.fileType || '').startsWith('image/');

  const iconBadgeCls = isPdf
    ? 'bg-rose-50 text-rose-700 border-rose-200'
    : isExcel
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : isWord
    ? 'bg-blue-50 text-blue-700 border-blue-200'
    : isImage
    ? 'bg-violet-50 text-violet-700 border-violet-200'
    : 'bg-slate-100 text-slate-700 border-slate-200';
  const docIcon = isPdf
    ? 'picture_as_pdf'
    : isExcel
    ? 'table_view'
    : isWord
    ? 'article'
    : isImage
    ? 'image'
    : 'description';

  const resolvedHref = doc.fileUrl ? resolveMediaUrl(doc.fileUrl) : '';
  const docSize = doc.sizeFormatted || doc.fileSize || '';
  const rawDateStr = doc.uploadedAt || doc.createdAt || '';
  const formattedDate = rawDateStr
    ? /^\d{4}-\d{2}-\d{2}/.test(String(rawDateStr))
      ? formatDateDdMmYyyy(String(rawDateStr))
      : String(rawDateStr).slice(0, 10)
    : '';
  const metaParts = [
    doc.fileName && doc.fileName !== displayName ? doc.fileName : '',
    docSize,
    formattedDate,
  ].filter(Boolean);

  return {
    displayName,
    isExcel,
    isWord,
    iconBadgeCls,
    docIcon,
    resolvedHref,
    metaParts,
  };
}

/** Shared row renderer for uploaded supporting/proof files. */
function ProofFileRow({
  doc,
  idx,
  compact = false,
}: {
  doc: ProofFileLike;
  idx: number;
  compact?: boolean;
}) {
  const {
    displayName,
    isExcel,
    isWord,
    iconBadgeCls,
    docIcon,
    resolvedHref,
    metaParts,
  } = getProofFileVisuals(doc, idx);

  return (
    <div
      className={`${
        compact ? 'p-2.5 rounded-lg gap-2' : 'p-2.5 sm:p-3 rounded-xl gap-2.5'
      } bg-white border border-slate-200 hover:border-slate-300 flex items-center justify-between transition`}
    >
      <div className={`flex items-center min-w-0 flex-1 ${compact ? 'gap-2' : 'gap-2.5'}`}>
        <div
          className={`${
            compact ? 'size-7 rounded-md' : 'size-8 rounded-lg'
          } border flex items-center justify-center shrink-0 ${iconBadgeCls}`}
        >
          <span
            className={`material-symbols-outlined ${compact ? 'text-[15px]' : 'text-[17px]'}`}
          >
            {docIcon}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-xs font-bold text-slate-800 block truncate" title={displayName}>
            {displayName}
          </span>
          {metaParts.length > 0 && (
            <span className="text-[10px] font-mono text-slate-500 block truncate">
              {metaParts.join(' • ')}
            </span>
          )}
        </div>
      </div>

      {resolvedHref ? (
        <a
          href={resolvedHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center gap-1 ${
            compact ? 'px-2 py-1 rounded' : 'px-2.5 py-1 rounded-md'
          } bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-slate-700 hover:text-blue-700 text-[11px] font-semibold shrink-0 transition`}
        >
          <span className="material-symbols-outlined text-[14px]">
            {isExcel || isWord ? 'download' : 'visibility'}
          </span>
          <span>{isExcel || isWord ? 'ჩამოტვირთვა' : 'ნახვა'}</span>
        </a>
      ) : (
        <span className="text-[10px] text-slate-400 shrink-0">ფაილი არაა</span>
      )}
    </div>
  );
}

const COURT_INSTANCE_OPTIONS = [
  'პირველი ინსტანცია',
  'მეორე ინსტანცია',
  'მესამე ინსტანცია',
  'არბიტრაჟი',
];

const DOC_FOLDERS = [
  {
    id: 'LAWSUIT',
    label: 'სარჩელი',
    icon: 'gavel',
    chipCls: 'bg-blue-50 text-blue-700 border-blue-200',
    iconCls: 'text-blue-600',
  },
  {
    id: 'COURT_RULING',
    label: 'სასამართლო განჩინება / გადაწყვეტილება',
    icon: 'balance',
    chipCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    iconCls: 'text-indigo-600',
  },
  {
    id: 'ENFORCEMENT_WRIT',
    label: 'სააღსრულებო ფურცელი',
    icon: 'policy',
    chipCls: 'bg-amber-50 text-amber-800 border-amber-200',
    iconCls: 'text-amber-600',
  },
  {
    id: 'OTHER',
    label: 'სხვა დოკუმენტი',
    icon: 'folder',
    chipCls: 'bg-slate-100 text-slate-700 border-slate-200',
    iconCls: 'text-slate-600',
  },
] as const;

const KNOWN_DOC_TYPES = new Set<string>(DOC_FOLDERS.map((f) => f.id));

interface LegalCaseModalProps {
  legalCase: DetailedLegalCase | null;
  onClose: () => void;
  onCaseUpdated: (updated: DetailedLegalCase) => void;
  onExportSingle: (c: DetailedLegalCase) => void;
}

/**
 * Full-screen Case File Modal ("საქმის ბარათი") for Legal Officers.
 * Consolidates Debtor Dossier, Verified Documents, Chronological Audit Trail,
 * and Legal Procedural Control Panel into one spacious workspace.
 */
export default function LegalCaseModal({
  legalCase,
  onClose,
  onCaseUpdated,
  onExportSingle,
}: LegalCaseModalProps) {
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [activeTab, setActiveTab] = useState<'dossier' | 'timeline'>('dossier');
  const [showRequisitesEditor, setShowRequisitesEditor] = useState(false);
  const [showCreditorInfo, setShowCreditorInfo] = useState(false);
  const [todayUtcMs, setTodayUtcMs] = useState<number | null>(null);

  useEffect(() => {
    setTodayUtcMs(getTodayUtcMidnight());
  }, []);

  // Court Instance & Hearing Editor State
  const [nextHearingDate, setNextHearingDate] = useState<string>('');
  const [courtInstanceInput, setCourtInstanceInput] = useState<string>('');
  const [savingAction, setSavingAction] = useState(false);

  // Add Legal Document Form State
  const [showAddDocForm, setShowAddDocForm] = useState(false);
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [docAddMode, setDocAddMode] = useState<'file' | 'url'>('file');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState('LAWSUIT');
  const [docUrl, setDocUrl] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);

  // Debt Supporting Documents Form State ("ვალის დამადასტურებელი დოკუმენტაცია")
  const [showAddSupportingDocForm, setShowAddSupportingDocForm] = useState(false);
  const [supportingAddMode, setSupportingAddMode] = useState<'file' | 'url'>('file');
  const [supportingFile, setSupportingFile] = useState<File | null>(null);
  const [supportingTitle, setSupportingTitle] = useState('');
  const [supportingUrl, setSupportingUrl] = useState('');
  const [savingSupportingDoc, setSavingSupportingDoc] = useState(false);

  // Timeline Note State
  const [newNoteText, setNewNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [localToast, setLocalToast] = useState<string | null>(null);
  const prevCaseIdRef = React.useRef<string | null>(null);
  const onCaseUpdatedRef = React.useRef(onCaseUpdated);
  onCaseUpdatedRef.current = onCaseUpdated;

  useEffect(() => {
    if (!legalCase) {
      prevCaseIdRef.current = null;
      return;
    }
    setNextHearingDate(
      legalCase.nextHearingDate ? String(legalCase.nextHearingDate).slice(0, 10) : ''
    );
    setCourtInstanceInput(legalCase.courtInstance || '');
    if (prevCaseIdRef.current !== legalCase.id) {
      prevCaseIdRef.current = legalCase.id;
      setShowAddDocForm(false);
      setOpenFolderId(null);
      setShowRequisitesEditor(false);
      setShowCreditorInfo(false);
      setShowAddSupportingDocForm(false);
      setSupportingFile(null);
      setSupportingTitle('');
      setSupportingUrl('');
      setActiveTab('dossier');
      setLocalToast(null);
    }
  }, [legalCase]);

  const activeCaseId = legalCase?.id || null;
  useEffect(() => {
    if (!activeCaseId) return;
    let cancelled = false;
    legalService
      .getCaseById(activeCaseId)
      .then((fresh) => {
        if (!cancelled && fresh) {
          onCaseUpdatedRef.current(fresh);
        }
      })
      .catch(() => {
        // Keep current case data if background refresh fails
      });
    return () => {
      cancelled = true;
    };
  }, [activeCaseId]);

  if (!legalCase) return null;

  const showToast = (msg: string) => {
    setLocalToast(msg);
    setTimeout(() => setLocalToast(null), 4000);
  };

  const handleSaveManualRequisites = async () => {
    try {
      setSavingAction(true);
      const updated = await legalService.updateCase(legalCase.id, {
        nextHearingDate: nextHearingDate || null,
        courtInstance: courtInstanceInput.trim() || undefined,
      });

      if (updated) {
        onCaseUpdated(updated);
        showToast('ინსტანციის სტატუსი და სხდომის თარიღი შენახულია!');
      }
    } catch (err) {
      console.error('Update failed:', err);
    } finally {
      setSavingAction(false);
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingDoc(true);
      let created: any = null;

      if (docAddMode === 'file') {
        if (!docFile) {
          alert('გთხოვთ აირჩიოთ ლოკალური ფაილი ასატვირთად');
          setSavingDoc(false);
          return;
        }
        created = await legalService.uploadDocument(legalCase.id, docFile, {
          title: docTitle.trim() || docFile.name,
          documentType: docType,
        });
      } else {
        if (!docTitle.trim() || !docUrl.trim()) {
          alert('გთხოვთ მიუთითოთ დოკუმენტის დასახელება და გარე ბმული (URL)');
          setSavingDoc(false);
          return;
        }
        created = await legalService.addDocument(legalCase.id, {
          title: docTitle.trim(),
          documentType: docType,
          fileUrl: docUrl.trim(),
          isVerified: true,
        });
      }

      if (created) {
        const refreshed = await legalService.getCaseById(legalCase.id);
        if (refreshed) {
          onCaseUpdated(refreshed);
        }
        setDocFile(null);
        setDocTitle('');
        setDocUrl('');
        setShowAddDocForm(false);
        showToast(
          docAddMode === 'file'
            ? 'ლოკალური ფაილი წარმატებით აიტვირთა და მიემაგრა საქმეს!'
            : 'გარე ბმული წარმატებით დაემატა საქმეს!',
        );
      } else {
        alert('დოკუმენტის დამატება ვერ მოხერხდა');
      }
    } catch (err) {
      console.error('Add document failed:', err);
    } finally {
      setSavingDoc(false);
    }
  };

  const handleAddSupportingDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingSupportingDoc(true);
      let updated: DetailedLegalCase | null = null;

      if (supportingAddMode === 'file') {
        if (!supportingFile) {
          alert('გთხოვთ აირჩიოთ ლოკალური ფაილი ასატვირთად');
          setSavingSupportingDoc(false);
          return;
        }
        updated = await legalService.uploadSupportingDocument(legalCase.id, supportingFile, {
          title: supportingTitle.trim() || supportingFile.name,
        });
      } else {
        if (!supportingTitle.trim() || !supportingUrl.trim()) {
          alert('გთხოვთ მიუთითოთ დოკუმენტის დასახელება და ბმული (URL)');
          setSavingSupportingDoc(false);
          return;
        }
        updated = await legalService.addSupportingDocument(legalCase.id, {
          title: supportingTitle.trim(),
          fileUrl: supportingUrl.trim(),
        });
      }

      if (updated) {
        onCaseUpdated(updated);
        setSupportingFile(null);
        setSupportingTitle('');
        setSupportingUrl('');
        setShowAddSupportingDocForm(false);
        showToast(
          supportingAddMode === 'file'
            ? 'ვალის დამადასტურებელი დოკუმენტი წარმატებით აიტვირთა!'
            : 'ვალის დამადასტურებელი დოკუმენტის ბმული დაემატა!',
        );
      } else {
        alert('დოკუმენტის დამატება ვერ მოხერხდა');
      }
    } catch (err) {
      console.error('Add supporting document failed:', err);
    } finally {
      setSavingSupportingDoc(false);
    }
  };

  const handleAddTimelineNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;

    try {
      setSavingNote(true);
      await legalService.addTimelineEvent(legalCase.id, {
        actionType: 'NOTE_ADDED',
        description: newNoteText.trim(),
        department: 'LEGAL',
      });

      const refreshed = await legalService.getCaseById(legalCase.id);
      if (refreshed) {
        onCaseUpdated(refreshed);
      }
      setNewNoteText('');
      showToast('ახალი საპროცესო ჩანაწერი დაფიქსირდა ისტორიაში!');
    } catch (err) {
      console.error('Timeline note failed:', err);
    } finally {
      setSavingNote(false);
    }
  };

  const ratingGrade = legalCase.amounts.riskRating || 'B';

  const renderDocumentsWorkspace = (title: string, iconName: string, showCountBadge = false) => (
    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold text-slate-800 flex items-center gap-1.5">
          <span className="material-symbols-outlined text-primary text-base">{iconName}</span>
          <span>{title}</span>
          {showCountBadge && (
            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-700">
              სულ {(legalCase.documents || []).length} ფაილი
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={isMonitoringMode}
          title={disabledTitle}
          onClick={() => setShowAddDocForm((p) => !p)}
          className="px-2.5 py-1 rounded-lg bg-primary text-white text-[11px] font-bold hover:bg-primary-hover transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {showAddDocForm ? 'ფორმის დახურვა' : '+ დოკუმენტის დამატება'}
        </button>
      </div>

      {showAddDocForm && (
        <form
          onSubmit={handleAddDocument}
          className="p-3.5 rounded-xl bg-white border border-blue-200 space-y-3 overflow-hidden"
        >
          {/* Mode Switcher: Local File vs External Link */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100">
            <button
              type="button"
              onClick={() => setDocAddMode('file')}
              className={`py-1.5 px-2.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                docAddMode === 'file'
                  ? 'bg-primary text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">upload_file</span>
              <span>ლოკალური ფაილის ატვირთვა</span>
            </button>
            <button
              type="button"
              onClick={() => setDocAddMode('url')}
              className={`py-1.5 px-2.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                docAddMode === 'url'
                  ? 'bg-primary text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white'
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">link</span>
              <span>გარე ბმული (URL)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required={docAddMode === 'url'}
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder={
                docAddMode === 'file'
                  ? 'დოკუმენტის დასახელება (არასავალდებულო, აიღებს ფაილის სახელს)'
                  : 'დოკუმენტის დასახელება *'
              }
              className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs outline-none focus:border-primary"
            />
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white outline-none focus:border-primary cursor-pointer"
            >
              {DOC_FOLDERS.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.label}
                </option>
              ))}
            </select>
          </div>

          {docAddMode === 'file' ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full min-w-0">
              <label className="flex-1 min-w-0 overflow-hidden flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-primary/50 bg-blue-50/40 hover:bg-blue-50 transition cursor-pointer">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="material-symbols-outlined text-primary text-[18px] shrink-0">
                    attach_file
                  </span>
                  <span className="text-xs font-semibold text-slate-700 truncate block">
                    {docFile
                      ? `${docFile.name} (${(docFile.size / 1024).toFixed(1)} KB)`
                      : 'აირჩიეთ ფაილი კომპიუტერიდან (PDF, სურათი, Word, Excel)...'}
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded bg-white border border-blue-200 text-[11px] font-bold text-primary shrink-0">
                  არჩევა
                </span>
                <input
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setDocFile(f);
                    if (f && !docTitle.trim()) {
                      setDocTitle(f.name);
                    }
                  }}
                  className="hidden"
                />
              </label>
              <button
                type="submit"
                disabled={savingDoc || !docFile || isMonitoringMode}
                title={disabledTitle}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
              >
                {savingDoc ? 'იტვირთება...' : 'ატვირთვა'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 w-full min-w-0">
              <input
                type="url"
                required
                value={docUrl}
                onChange={(e) => setDocUrl(e.target.value)}
                placeholder="https://example.com/document.pdf *"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={savingDoc || isMonitoringMode}
                title={disabledTitle}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
              >
                {savingDoc ? 'ინახება...' : 'მიმაგრება'}
              </button>
            </div>
          )}
        </form>
      )}

      <div className="space-y-2">
        {DOC_FOLDERS.map((folder) => {
          const folderDocs = (legalCase.documents || []).filter((d) =>
            folder.id === 'OTHER'
              ? !KNOWN_DOC_TYPES.has(d.documentType) || d.documentType === 'OTHER'
              : d.documentType === folder.id,
          );
          const isOpen = openFolderId === folder.id;
          return (
            <div
              key={folder.id}
              className={`rounded-xl border transition-all ${
                isOpen
                  ? 'bg-white border-primary/40 shadow-xs'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setOpenFolderId(isOpen ? null : folder.id)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div
                    className={`size-8 rounded-lg border flex items-center justify-center shrink-0 ${folder.chipCls}`}
                  >
                    <span className={`material-symbols-outlined text-[17px] ${folder.iconCls}`}>
                      {isOpen ? 'folder_open' : folder.icon}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-bold text-slate-800 block truncate" title={folder.label}>
                      {folder.label}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {folderDocs.length} ფაილი
                    </span>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isMonitoringMode}
                    title={isMonitoringMode ? disabledTitle : 'დამატება ამ საქაღალდეში'}
                    onClick={() => {
                      setDocType(folder.id);
                      setShowAddDocForm(true);
                      setOpenFolderId(folder.id);
                    }}
                    className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-primary text-[10px] font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    + ატვირთვა
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenFolderId(isOpen ? null : folder.id)}
                    className="p-1 rounded-md hover:bg-slate-100 text-slate-500 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">
                      {isOpen ? 'expand_less' : 'expand_more'}
                    </span>
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="px-3 pb-3 pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                  {folderDocs.length > 0 ? (
                    folderDocs.map((doc) => {
                      const resolvedHref = resolveMediaUrl(doc.fileUrl);
                      return (
                        <a
                          key={doc.id}
                          href={resolvedHref || '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-blue-500 text-slate-800 hover:text-blue-700 text-xs font-medium transition"
                        >
                          <span className="material-symbols-outlined text-[15px] text-emerald-600">
                            {doc.isVerified ? 'verified' : 'description'}
                          </span>
                          <span>{doc.title}</span>
                          {doc.fileSize && (
                            <span className="text-[10px] font-mono text-slate-400">
                              ({doc.fileSize})
                            </span>
                          )}
                        </a>
                      );
                    })
                  ) : (
                    <span className="text-[11px] text-slate-500 py-1">
                      ამ საქაღალდეში ფაილები ჯერ არ არის ატვირთული.
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderSupportingDocumentsWorkspace = () => {
    const supportingDocs = Array.isArray(legalCase.supportingDocuments)
      ? legalCase.supportingDocuments
      : [];

    return (
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-slate-800 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-primary text-base">fact_check</span>
            <span>ვალის დამადასტურებელი დოკუმენტაცია</span>
            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-700">
              სულ {supportingDocs.length} ფაილი
            </span>
          </div>
          <button
            type="button"
            disabled={isMonitoringMode}
            title={disabledTitle}
            onClick={() => setShowAddSupportingDocForm((p) => !p)}
            className="px-2.5 py-1 rounded-lg bg-primary text-white text-[11px] font-bold hover:bg-primary-hover transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {showAddSupportingDocForm ? 'ფორმის დახურვა' : '+ დოკუმენტის დამატება'}
          </button>
        </div>

        {showAddSupportingDocForm && (
          <form
            onSubmit={handleAddSupportingDocument}
            className="p-3.5 rounded-xl bg-white border border-blue-200 space-y-3 overflow-hidden"
          >
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100">
              <button
                type="button"
                onClick={() => setSupportingAddMode('file')}
                className={`py-1.5 px-2.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  supportingAddMode === 'file'
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">upload_file</span>
                <span>ლოკალური ფაილის ატვირთვა</span>
              </button>
              <button
                type="button"
                onClick={() => setSupportingAddMode('url')}
                className={`py-1.5 px-2.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  supportingAddMode === 'url'
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">link</span>
                <span>გარე ბმული (URL)</span>
              </button>
            </div>

            <input
              type="text"
              required={supportingAddMode === 'url'}
              value={supportingTitle}
              onChange={(e) => setSupportingTitle(e.target.value)}
              placeholder={
                supportingAddMode === 'file'
                  ? 'დოკუმენტის დასახელება (არასავალდებულო, აიღებს ფაილის სახელს)'
                  : 'დოკუმენტის დასახელება *'
              }
              className="w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs outline-none focus:border-primary"
            />

            {supportingAddMode === 'file' ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full min-w-0">
                <label className="flex-1 min-w-0 overflow-hidden flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-primary/50 bg-blue-50/40 hover:bg-blue-50 transition cursor-pointer">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="material-symbols-outlined text-primary text-[18px] shrink-0">
                      attach_file
                    </span>
                    <span className="text-xs font-semibold text-slate-700 truncate block">
                      {supportingFile
                        ? `${supportingFile.name} (${(supportingFile.size / 1024).toFixed(1)} KB)`
                        : 'აირჩიეთ ფაილი კომპიუტერიდან (PDF, სურათი, Word, Excel)...'}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-white border border-blue-200 text-[11px] font-bold text-primary shrink-0">
                    არჩევა
                  </span>
                  <input
                    type="file"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setSupportingFile(f);
                      if (f && !supportingTitle.trim()) {
                        setSupportingTitle(f.name);
                      }
                    }}
                    className="hidden"
                  />
                </label>
                <button
                  type="submit"
                  disabled={savingSupportingDoc || !supportingFile || isMonitoringMode}
                  title={disabledTitle}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                >
                  {savingSupportingDoc ? 'იტვირთება...' : 'ატვირთვა'}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 w-full min-w-0">
                <input
                  type="url"
                  required
                  value={supportingUrl}
                  onChange={(e) => setSupportingUrl(e.target.value)}
                  placeholder="https://example.com/document.pdf *"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={savingSupportingDoc || isMonitoringMode}
                  title={disabledTitle}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                >
                  {savingSupportingDoc ? 'ინახება...' : 'მიმაგრება'}
                </button>
              </div>
            )}
          </form>
        )}

        {supportingDocs.length === 0 ? (
          <div className="p-4 rounded-lg border border-dashed border-slate-300 bg-white/70 text-center text-slate-500 text-[11px]">
            დებიტორისთვის ვალის დამადასტურებელი დოკუმენტები ჯერ არ არის ატვირთული.
          </div>
        ) : (
          <div className="space-y-2">
            {supportingDocs.map((doc, idx) => (
              <ProofFileRow key={doc.id || `${doc.name || doc.fileName || idx}-${idx}`} doc={doc} idx={idx} />
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-full max-w-[96vw] 2xl:max-w-[1600px] min-h-[82vh] max-h-[95vh] flex flex-col bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-10 animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-900 text-white border-b border-slate-800 shrink-0 space-y-3">
          {/* Top Case Metadata & Close Row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-400/30 font-mono text-[11px] font-bold tracking-wide">
                #{legalCase.caseNumber}
              </span>
              {legalCase.courtCaseNumber && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-slate-800/90 text-slate-200 border border-slate-700 font-mono text-[11px]">
                  სასამართლო: {legalCase.courtCaseNumber}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  ratingGrade === 'C'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    : ratingGrade === 'B'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : 'bg-teal-500/15 text-teal-300 border-teal-500/30'
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    ratingGrade === 'C'
                      ? 'bg-rose-400'
                      : ratingGrade === 'B'
                      ? 'bg-amber-400'
                      : 'bg-teal-400'
                  }`}
                />
                Grade {ratingGrade}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="size-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              title="დახურვა"
            >
              <span className="material-symbols-outlined text-xl">close</span>
            </button>
          </div>

          {/* Separated Debtor (Left) & Creditor (Right) Side-by-Side Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Debtor Side */}
            <div className="p-3.5 rounded-xl bg-slate-800/65 border border-slate-700/85 flex items-start gap-3 min-w-0">
              <div className="size-10 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                <span className="material-symbols-outlined text-xl">
                  {legalCase.debtor.isCompany ? 'domain' : 'person'}
                </span>
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 border border-amber-400/35 text-[10px] font-bold uppercase tracking-wider">
                    დებიტორი
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {legalCase.debtor.isCompany ? 'იურიდიული პირი' : 'ფიზიკური პირი'}
                  </span>
                </div>
                <h3 className="font-bold text-base sm:text-lg text-white tracking-tight truncate" title={legalCase.debtor.name}>
                  {legalCase.debtor.name}
                </h3>
                {legalCase.debtor.identification && (
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-300">
                    <span className="text-slate-400">
                      {legalCase.debtor.isCompany ? 'ს/კ' : 'პ/ნ'}:
                    </span>
                    <strong className="text-white">{legalCase.debtor.identification}</strong>
                  </div>
                )}
              </div>
            </div>

            {/* Creditor Side */}
            <button
              type="button"
              onClick={() => setShowCreditorInfo((prev) => !prev)}
              title="კრედიტორის ბაზისური მონაცემების ნახვა"
              className={`p-3.5 rounded-xl border flex items-start gap-3 min-w-0 text-left transition cursor-pointer ${
                showCreditorInfo
                  ? 'bg-blue-500/20 border-blue-400/60'
                  : 'bg-blue-950/35 border-blue-400/30 hover:border-blue-400/55 hover:bg-blue-900/40'
              }`}
            >
              <div className="size-10 rounded-lg bg-blue-500/20 border border-blue-400/35 text-blue-300 flex items-center justify-center shrink-0 mt-0.5">
                <span className="material-symbols-outlined text-xl">account_balance</span>
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-blue-500/25 text-blue-200 border border-blue-400/40 text-[10px] font-bold uppercase tracking-wider">
                    კრედიტორი
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-300 shrink-0">
                    <span>{showCreditorInfo ? 'დაკეცვა' : 'დეტალები'}</span>
                    <span className="material-symbols-outlined text-[16px]">
                      {showCreditorInfo ? 'expand_less' : 'expand_more'}
                    </span>
                  </span>
                </div>
                <div
                  className="font-bold text-base sm:text-lg text-white tracking-tight truncate"
                  title={legalCase.creditor?.name || legalCase.creditorName || 'სს ლიდერ კრედიტი'}
                >
                  {legalCase.creditor?.name || legalCase.creditorName || 'სს ლიდერ კრედიტი'}
                </div>
                {legalCase.creditor?.identification && (
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-300">
                    <span className="text-slate-400">
                      {legalCase.creditor.isCompany ? 'ს/კ' : 'პ/ნ'}:
                    </span>
                    <strong className="text-white">{legalCase.creditor.identification}</strong>
                  </div>
                )}
              </div>
            </button>
          </div>
        </div>

        {/* Expandable Basic Creditor Info Panel */}
        {showCreditorInfo && (
          <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 text-xs shrink-0 animate-fadeIn">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[18px]">
                  account_balance
                </span>
                <span className="font-bold text-slate-800 uppercase tracking-wider">
                  კრედიტორის ბაზისური ინფორმაცია
                </span>
                {legalCase.creditor?.legalForm && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 font-semibold text-[11px]">
                    {legalCase.creditor.legalForm}
                  </span>
                )}
                {legalCase.creditor?.isVatPayer && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold text-[11px]">
                    დღგ გადამხდელი
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowCreditorInfo(false)}
                className="p-1 rounded-md hover:bg-slate-200 text-slate-500 cursor-pointer"
                title="დახურვა"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
              <div>
                <span className="text-slate-500 block">დასახელება / სახელი:</span>
                <span className="font-bold text-slate-900">
                  {legalCase.creditor?.name || legalCase.creditorName || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">
                  {legalCase.creditor?.isCompany ? 'საიდენტიფიკაციო (ს/კ):' : 'პირადი ნომერი (პ/ნ):'}
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {legalCase.creditor?.identification || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">ტელეფონი:</span>
                {legalCase.creditor?.phone || legalCase.creditor?.directorPhone ? (
                  <a
                    href={`tel:${legalCase.creditor.phone || legalCase.creditor.directorPhone}`}
                    className="font-mono font-semibold text-blue-700 hover:underline"
                  >
                    {legalCase.creditor.phone || legalCase.creditor.directorPhone}
                  </a>
                ) : (
                  <span className="font-semibold text-slate-900">—</span>
                )}
              </div>
              <div>
                <span className="text-slate-500 block">ელ-ფოსტა:</span>
                {legalCase.creditor?.email || legalCase.creditor?.directorEmail ? (
                  <a
                    href={`mailto:${legalCase.creditor.email || legalCase.creditor.directorEmail}`}
                    className="font-semibold text-blue-700 hover:underline break-all"
                  >
                    {legalCase.creditor.email || legalCase.creditor.directorEmail}
                  </a>
                ) : (
                  <span className="font-semibold text-slate-900">—</span>
                )}
              </div>
              <div>
                <span className="text-slate-500 block">იურიდიული მისამართი:</span>
                <span className="font-semibold text-slate-900">
                  {legalCase.creditor?.legalAddress || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">ფაქტობრივი მისამართი:</span>
                <span className="font-semibold text-slate-900">
                  {legalCase.creditor?.actualAddress || '—'}
                </span>
              </div>
              {legalCase.creditor?.isCompany && (
                <>
                  <div>
                    <span className="text-slate-500 block">დირექტორი:</span>
                    <span className="font-semibold text-slate-900">
                      {legalCase.creditor.directorName || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">დირექტორის პ/ნ:</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {legalCase.creditor.directorPin || '—'}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Sub-Tabs Navigation */}
        <div className="bg-slate-100 border-b border-slate-200 px-5 flex items-center gap-2 overflow-x-auto shrink-0 py-2">
          {[
            { id: 'dossier', label: '📋 დოკუმენტაცია' },
            { id: 'timeline', label: '🕒 ისტორია' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as 'dossier' | 'timeline')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-blue-700 shadow-sm border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          <MonitoringReadOnlyAlert />
          {localToast && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-emerald-600 text-base">
                  check_circle
                </span>
                <span>{localToast}</span>
              </div>
              <button
                type="button"
                onClick={() => setLocalToast(null)}
                className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>
          )}

          {/* TAB 1: DOSSIER & DOCUMENTS */}
          {activeTab === 'dossier' && (
            <div className="space-y-5">
              {/* 4 Financial & Procedural KPIs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200">
                  <div className="text-rose-700 text-xs font-semibold">სრული სადავო მოთხოვნა</div>
                  <div className="text-xl font-extrabold font-mono text-rose-800 mt-1">
                    {legalCase.amounts.totalClaim.toLocaleString('ka-GE')} ₾
                  </div>
                </div>

                {(() => {
                  const { tone, tooltip } = getStatuteHighlightState(
                    legalCase.debtOriginationDate,
                    legalCase.amounts.daysOverdue,
                    todayUtcMs,
                  );
                  const cardCls =
                    tone === 'EXPIRED'
                      ? 'bg-rose-50/90 border-rose-300'
                      : tone === 'WARNING'
                      ? 'bg-yellow-50/90 border-yellow-300'
                      : 'bg-slate-50 border-slate-200';
                  const titleCls =
                    tone === 'EXPIRED'
                      ? 'text-rose-700'
                      : tone === 'WARNING'
                      ? 'text-yellow-800'
                      : 'text-slate-500';
                  const valueCls =
                    tone === 'EXPIRED'
                      ? 'text-rose-800'
                      : tone === 'WARNING'
                      ? 'text-yellow-900'
                      : 'text-slate-900';

                  return (
                    <div className={`p-4 rounded-xl border ${cardCls}`} title={tooltip}>
                      <div className={`text-xs font-semibold ${titleCls}`}>
                        ვალის წარმოქმნის თარიღი
                      </div>
                      <div className={`text-xl font-bold font-mono mt-1 ${valueCls}`}>
                        {legalCase.debtOriginationDate
                          ? formatDateDdMmYyyy(legalCase.debtOriginationDate)
                          : '—'}
                      </div>
                    </div>
                  );
                })()}

                <div
                  className={`p-4 rounded-xl border transition-colors ${
                    showRequisitesEditor
                      ? 'bg-blue-50/40 border-primary/40 ring-1 ring-primary/15'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 text-xs font-semibold">ინსტანციის სტატუსი</span>
                    <button
                      type="button"
                      onClick={() => setShowRequisitesEditor((prev) => !prev)}
                      title={showRequisitesEditor ? 'აკეცვა' : 'რედაქტირება'}
                      aria-label={showRequisitesEditor ? 'აკეცვა' : 'რედაქტირება'}
                      className="size-7 rounded-lg bg-white border border-slate-200 hover:border-primary text-primary flex items-center justify-center transition cursor-pointer shrink-0"
                    >
                      <span className="material-symbols-outlined text-[15px]">
                        {showRequisitesEditor ? 'expand_less' : 'edit'}
                      </span>
                    </button>
                  </div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 mt-1.5 leading-snug">
                    {legalCase.courtInstance || 'მითითებული არაა'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    სასამართლო ინსტანცია
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200">
                  <div className="text-blue-800 text-xs font-semibold">სასამართლო / სხდომა</div>
                  <div className="text-sm font-bold text-blue-950 mt-1.5">
                    {legalCase.nextHearingDate
                      ? formatDateDdMmYyyy(legalCase.nextHearingDate)
                      : 'ჩანიშვნის მოლოდინში'}
                  </div>
                  <div className="text-[11px] text-blue-700 mt-1 truncate">
                    {legalCase.courtInstance || 'საქალაქო სასამართლო'}
                  </div>
                </div>
              </div>

              {/* Court Instance & Hearing Editor (attached to Instance Status card) */}
              {showRequisitesEditor && (
                <div className="p-4 rounded-xl bg-slate-50 border border-primary/25 shadow-xs space-y-3 animate-fadeIn">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[18px] text-primary">
                        tune
                      </span>
                      <span className="text-xs font-bold text-slate-800">
                        ინსტანციის სტატუსი და სხდომის თარიღი
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        სასამართლო ინსტანცია:
                      </label>
                      <select
                        value={courtInstanceInput}
                        onChange={(e) => setCourtInstanceInput(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:border-primary cursor-pointer"
                      >
                        <option value="">აირჩიეთ სასამართლო ინსტანცია...</option>
                        {courtInstanceInput &&
                          !COURT_INSTANCE_OPTIONS.includes(courtInstanceInput) && (
                            <option value={courtInstanceInput}>{courtInstanceInput}</option>
                          )}
                        {COURT_INSTANCE_OPTIONS.map((inst) => (
                          <option key={inst} value={inst}>
                            {inst}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">
                        მომდევნო სასამართლო სხდომა:
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="date"
                          value={nextHearingDate}
                          onChange={(e) => setNextHearingDate(e.target.value)}
                          className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono focus:outline-none focus:border-primary"
                        />
                        {nextHearingDate && (
                          <button
                            type="button"
                            onClick={() => setNextHearingDate('')}
                            title="თარიღის გასუფთავება"
                            className="px-2 py-2 rounded-lg border border-slate-300 bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 text-xs cursor-pointer"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowRequisitesEditor(false)}
                      className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
                    >
                      დახურვა
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveManualRequisites}
                      disabled={savingAction || isMonitoringMode}
                      title={disabledTitle}
                      className="px-4 py-2 bg-primary hover:bg-[#0A37CA] text-white font-bold text-xs rounded-lg shadow-sm active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span className="material-symbols-outlined text-[16px]">save</span>
                      <span>{savingAction ? 'ინახება...' : 'ცვლილებების შენახვა'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Completed Stage Outcome: Recovered Amount & Lawyer Bonus */}
              {legalCase.stage === 'CLOSED' && (
                <div className="p-4 rounded-xl bg-emerald-50/90 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="size-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                      <span className="material-symbols-outlined text-2xl">payments</span>
                    </div>
                    <div>
                      <div className="text-xs font-bold text-emerald-900">
                        დასრულებული საქმის ფინანსური შედეგი
                      </div>
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-1 text-xs">
                        <span className="text-emerald-800">
                          ამოღებული თანხა:{' '}
                          <strong className="font-mono text-sm text-emerald-950">
                            {legalCase.recoveredAmount !== null &&
                            legalCase.recoveredAmount !== undefined
                              ? `${legalCase.recoveredAmount.toLocaleString('ka-GE')} ₾`
                              : 'მითითებული არაა'}
                          </strong>
                        </span>
                        <span className="text-emerald-800">
                          გამომუშავებული ბონუსი ({legalCase.legalBonusPercent ?? 5}%):{' '}
                          <strong className="font-mono text-sm text-emerald-700">
                            {(legalCase.earnedBonus ?? 0).toLocaleString('ka-GE')} ₾
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Identity & Contact Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                    <div className="font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-blue-600 text-base">
                        {legalCase.debtor.isCompany ? 'domain' : 'person'}
                      </span>
                      <span>მოვალის საიდენტიფიკაციო მონაცემები</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <span className="text-slate-500 block">იურიდიული მისამართი:</span>
                        <span className="font-semibold text-slate-900">
                          {legalCase.debtor.legalAddress || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">ფაქტობრივი მისამართი:</span>
                        <span className="font-semibold text-slate-900">
                          {legalCase.debtor.actualAddress || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">ტელეფონი:</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {legalCase.debtor.phone || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">ელ-ფოსტა:</span>
                        <span className="font-semibold text-blue-700 break-all">
                          {legalCase.debtor.email || '—'}
                        </span>
                      </div>
                      {legalCase.debtor.isCompany && (
                        <>
                          <div>
                            <span className="text-slate-500 block">ხელმძღვანელი / დირექტორი:</span>
                            <span className="font-semibold text-slate-900">
                              {legalCase.debtor.directorName || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">დირექტორის პ/ნ:</span>
                            <span className="font-mono font-semibold text-slate-900">
                              {legalCase.debtor.directorPin || '—'}
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Real Debt Proof Files & Registry Evidence */}
                    {(() => {
                      const v = legalCase.verification;
                      const supportingDocs: ProofFileLike[] = Array.isArray(legalCase.supportingDocuments)
                        ? legalCase.supportingDocuments
                        : [];
                      const debtProofLegalDocs: ProofFileLike[] = (legalCase.documents || []).filter(
                        (d) => d.documentType === 'CONTRACT' || d.documentType === 'RS_EXTRACT',
                      );

                      const seenProofKeys = new Set<string>();
                      const attachedProofFiles = [...supportingDocs, ...debtProofLegalDocs].filter(
                        (doc, idx) => {
                          const key = String(
                            doc.fileUrl || doc.id || doc.fileName || doc.name || doc.title || idx,
                          );
                          if (!key || seenProofKeys.has(key)) return false;
                          seenProofKeys.add(key);
                          return true;
                        },
                      );

                      const hasPositiveBadges = Boolean(
                        legalCase.debtor.hasMortgage || legalCase.debtor.hasSequestration,
                      );

                      return (
                        <div className="pt-3 mt-2 border-t border-slate-200 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-blue-600 text-base">
                                folder_open
                              </span>
                              <span>ვალის დამადასტურებელი ფაილები და საფუძველი</span>
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-mono text-[11px] font-bold text-slate-700">
                              {attachedProofFiles.length} ფაილი
                            </span>
                          </div>

                          {/* Real Claim / Registry Metadata (only non-empty persisted fields) */}
                          {(legalCase.agreementNumber ||
                            legalCase.claimCaseNumber ||
                            legalCase.debtOriginationDate ||
                            v?.sourceFile ||
                            v?.branch ||
                            v?.founderName ||
                            hasPositiveBadges) && (
                            <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2">
                              <div className="grid grid-cols-2 gap-2 text-[11px]">
                                {legalCase.agreementNumber && (
                                  <div>
                                    <span className="text-slate-500 block">ხელშეკრულება №:</span>
                                    <span className="font-mono font-bold text-slate-900">
                                      {legalCase.agreementNumber}
                                    </span>
                                  </div>
                                )}
                                {legalCase.claimCaseNumber && (
                                  <div>
                                    <span className="text-slate-500 block">მოთხოვნა №:</span>
                                    <span className="font-mono font-bold text-slate-900">
                                      #{legalCase.claimCaseNumber}
                                    </span>
                                  </div>
                                )}
                                {legalCase.debtOriginationDate && (
                                  <div>
                                    <span className="text-slate-500 block">ვალის წარმოქმნა:</span>
                                    <span className="font-mono font-semibold text-slate-800">
                                      {formatDateDdMmYyyy(legalCase.debtOriginationDate)}
                                    </span>
                                  </div>
                                )}
                                {v?.sourceFile && (
                                  <div>
                                    <span className="text-slate-500 block">წყარო ფაილი:</span>
                                    <span className="font-mono font-semibold text-slate-800 break-all">
                                      {v.sourceFile}
                                    </span>
                                  </div>
                                )}
                                {v?.branch && (
                                  <div>
                                    <span className="text-slate-500 block">ფილიალი:</span>
                                    <span className="font-semibold text-slate-800">{v.branch}</span>
                                  </div>
                                )}
                                {v?.founderName && (
                                  <div>
                                    <span className="text-slate-500 block">დამფუძნებელი:</span>
                                    <span className="font-semibold text-slate-800">
                                      {v.founderName}
                                      {v.founderPin ? ` (${v.founderPin})` : ''}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {hasPositiveBadges && (
                                <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-100">
                                  {legalCase.debtor.hasMortgage && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                      იპოთეკა / გირავნობა
                                    </span>
                                  )}
                                  {legalCase.debtor.hasSequestration && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                                      ყადაღა
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Actual Uploaded Proof Files Attached to this Claim/Debtor */}
                          {attachedProofFiles.length === 0 ? (
                            <div className="p-3 rounded-lg border border-dashed border-slate-300 bg-white/80 text-center text-slate-500 text-[11px]">
                              ამ დებიტორზე დამადასტურებელი ფაილები ჯერ არ არის ატვირთული.
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              {attachedProofFiles.map((doc, idx) => (
                                <ProofFileRow
                                  key={doc.id || `${doc.name || doc.fileName || idx}-${idx}`}
                                  doc={doc}
                                  idx={idx}
                                  compact
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Legal Documents Organized by Type Folders & Supporting Debt Proofs */}
                <div className="space-y-3">
                  {renderDocumentsWorkspace('იურიდიული დოკუმენტაცია', 'verified_user', true)}
                  {renderSupportingDocumentsWorkspace()}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TIMELINE & ADD PROCEDURAL NOTE */}
          {activeTab === 'timeline' && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddTimelineNote}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-primary text-base">
                    edit_note
                  </span>
                  <span>ახალი საპროცესო ჩანაწერის დამატება ისტორიაში</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <textarea
                    rows={2}
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder="მაგ: მომზადდა სარჩელი, გადამოწმდა მოპასუხის ქონებრივი მდგომარეობა..."
                    className="flex-1 bg-white border border-slate-300 rounded-lg p-2.5 text-xs focus:outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    disabled={savingNote || !newNoteText.trim() || isMonitoringMode}
                    title={disabledTitle}
                    className="px-4 py-2 bg-primary hover:bg-[#0A37CA] text-white rounded-lg text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0 self-end sm:self-stretch"
                  >
                    {savingNote ? 'იწერება...' : '+ დაფიქსირება'}
                  </button>
                </div>
              </form>

              <div className="relative pl-6 space-y-4 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {legalCase.timelineEvents && legalCase.timelineEvents.length > 0 ? (
                  legalCase.timelineEvents.map((t) => {
                    const isLegal = t.department === 'LEGAL';
                    const isField = t.department === 'FIELD_VISIT';
                    const isCall = t.department === 'CALL_CENTER';

                    const iconName = isLegal
                      ? 'gavel'
                      : isField
                      ? 'pin_drop'
                      : isCall
                      ? 'call'
                      : 'assignment_ind';
                    const circleColor = isLegal
                      ? 'bg-purple-600'
                      : isField
                      ? 'bg-amber-500'
                      : isCall
                      ? 'bg-sky-600'
                      : 'bg-slate-400';
                    const boxColor = isLegal
                      ? 'bg-purple-50/70 border-purple-100 text-purple-950'
                      : isField
                      ? 'bg-amber-50/60 border-amber-100 text-amber-950'
                      : 'bg-slate-50 border-slate-200 text-slate-800';

                    return (
                      <div key={t.id} className="relative">
                        <span
                          className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full ${circleColor} text-white flex items-center justify-center ring-4 ring-white`}
                        >
                          <span className="material-symbols-outlined text-[12px]">
                            {iconName}
                          </span>
                        </span>
                        <div className="flex items-center justify-between text-[11px] mb-0.5">
                          <span className="font-semibold text-slate-900">
                            {t.authorRoleTitle}
                          </span>
                          <span className="text-slate-500 font-mono">
                            {new Date(t.createdAt).toLocaleDateString('ka-GE', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className={`text-xs p-2.5 rounded-lg border ${boxColor}`}>
                          {t.description}
                        </p>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-slate-500 py-4">
                    ინტერაქციების ისტორია ჯერჯერობით ცარიელია.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-blue-600">verified</span>
            <span>საქმის მონაცემები სინქრონიზებულია PostgreSQL და სასამართლო რეესტრთან</span>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={() => onExportSingle(legalCase)}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <span className="material-symbols-outlined text-[16px]">file_download</span>
              <span>Excel ექსპორტი</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition cursor-pointer"
            >
              დახურვა
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
