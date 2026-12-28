'use client';

import React, { useState, useEffect } from 'react';
import { opsBackendService } from '@/services';
import HrDocumentsChecklistUpload from './HrDocumentsChecklistUpload';
import { HrStaffAvatar, HrPhotoUploadControl } from './HrStaffAvatar';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';
import MonitoringReadOnlyAlert from '@/components/MonitoringReadOnlyAlert';
import {
  HR_EMPLOYMENT_STATUS_OPTIONS,
  HrEmploymentStatusCode,
  HrGenderCode,
  HrUploadedDocumentItem,
  GENDER_LABELS_KA,
  resolveGenderLabel,
  ROLE_TITLES_KA,
  resolveDepartmentLabel,
  resolveHrStatusMeta,
  getStaffQuotas,
  getRecommendationBadge,
  formatHrDate,
} from './hrStaffHelpers';

export type HrModalTab = 'overview' | 'contacts' | 'documents' | 'quotas';

interface HrEmployeeModalProps {
  staff: any | null;
  initialTab?: HrModalTab;
  isUpdatingStatus: boolean;
  onChangeStatus: (
    staffId: string,
    nextStatus: HrEmploymentStatusCode,
    reason?: string,
  ) => Promise<void>;
  onDossierUpdated?: () => Promise<void>;
  onClose: () => void;
  onExportSingle: (staff: any) => void;
}

export default function HrEmployeeModal({
  staff,
  initialTab = 'overview',
  isUpdatingStatus,
  onChangeStatus,
  onDossierUpdated,
  onClose,
  onExportSingle,
}: HrEmployeeModalProps) {
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const [activeTab, setActiveTab] = useState<HrModalTab>(initialTab);
  const [isSavingDocs, setIsSavingDocs] = useState(false);

  // Compact dropdown state for status selector
  const [selectedNextStatus, setSelectedNextStatus] = useState<HrEmploymentStatusCode>('ACTIVE');
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [reasonInput, setReasonInput] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, staff?.id]);

  useEffect(() => {
    if (!staff) return;
    const emp = (staff.employmentStatus || 'ACTIVE') as HrEmploymentStatusCode;
    const valid = HR_EMPLOYMENT_STATUS_OPTIONS.some((o) => o.value === emp) ? emp : 'ACTIVE';
    setSelectedNextStatus(valid);
    setReasonInput('');
    setIsStatusDropdownOpen(false);
  }, [staff?.id, staff?.employmentStatus]);

  if (!staff) return null;

  const fullName = staff.staffProfile?.fullName || staff.fullName || staff.email;
  const currentPhotoUrl = staff.photoUrl || staff.staffProfile?.photoUrl || null;
  const statusMeta = resolveHrStatusMeta(staff);
  const quotas = getStaffQuotas(staff.recommendations || []);
  const currentGender: HrGenderCode =
    (staff.gender || staff.staffProfile?.gender) === 'FEMALE' ? 'FEMALE' : 'MALE';
  const hasExplicitGender = Boolean(staff.gender || staff.staffProfile?.gender);
  const staffDocs: HrUploadedDocumentItem[] = Array.isArray(staff.documents)
    ? staff.documents
    : Array.isArray(staff.staffProfile?.documents)
    ? staff.staffProfile.documents
    : [];
  const selectedStatusOption =
    HR_EMPLOYMENT_STATUS_OPTIONS.find((o) => o.value === selectedNextStatus) ||
    HR_EMPLOYMENT_STATUS_OPTIONS[0];

  const handleSaveDocuments = async (nextDocs: HrUploadedDocumentItem[]) => {
    setIsSavingDocs(true);
    try {
      await opsBackendService.updateHrEmployeeDossier(staff.id, {
        gender: currentGender,
        documents: nextDocs,
      });
      if (onDossierUpdated) await onDossierUpdated();
    } finally {
      setIsSavingDocs(false);
    }
  };

  const handleChangeGender = async (nextGender: HrGenderCode) => {
    setIsSavingDocs(true);
    try {
      await opsBackendService.updateHrEmployeeDossier(staff.id, {
        gender: nextGender,
      });
      if (onDossierUpdated) await onDossierUpdated();
    } finally {
      setIsSavingDocs(false);
    }
  };

  const handleChangePhoto = async (nextPhotoUrl: string | null) => {
    setIsSavingDocs(true);
    try {
      await opsBackendService.updateHrEmployeeDossier(staff.id, {
        photoUrl: nextPhotoUrl,
      });
      if (onDossierUpdated) await onDossierUpdated();
    } finally {
      setIsSavingDocs(false);
    }
  };

  const handleSubmitStatusChange = async () => {
    await onChangeStatus(staff.id, selectedNextStatus, reasonInput.trim() || undefined);
    setReasonInput('');
    setIsStatusDropdownOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-3 overflow-hidden animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-surface-bg rounded-2xl w-full h-full shadow-2xl border border-border-subtle overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Employee Card Header (CRM Modal Format) */}
        <div className="px-6 py-4 bg-white border-b border-border-subtle flex flex-col lg:flex-row lg:items-center justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3.5">
            <HrStaffAvatar photoUrl={currentPhotoUrl} name={fullName} size="lg" rounded="2xl" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-blue-50 text-primary border border-blue-200 font-mono text-xs font-bold">
                  პ/ნ {staff.personalId}
                </span>

                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusMeta.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotClass}`} />
                  {statusMeta.label}
                </span>

                <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-semibold">
                  {ROLE_TITLES_KA[staff.role] || staff.role}
                </span>

                {hasExplicitGender && (
                  <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold">
                    სქესი: {resolveGenderLabel(currentGender)}
                  </span>
                )}

                {staff.phone && (
                  <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-mono font-semibold">
                    {staff.phone}
                  </span>
                )}
              </div>

              <h2 className="text-lg sm:text-xl font-bold text-text-primary mt-1.5">{fullName}</h2>

              <p className="text-xs text-text-muted mt-0.5 flex flex-wrap items-center gap-2">
                <span>
                  დეპარტამენტი:{' '}
                  <strong className="text-text-primary">
                    {resolveDepartmentLabel(staff.staffProfile?.department || staff.department, staff.role)}
                  </strong>
                </span>
                <span>•</span>
                <span>
                  ელფოსტა: <strong className="font-mono text-text-primary">{staff.email}</strong>
                </span>
                <span>•</span>
                <span>
                  დამატებულია:{' '}
                  <strong className="font-mono text-text-primary">
                    {formatHrDate(staff.joinedDate || staff.staffProfile?.joinedDate || staff.createdAt)}
                  </strong>
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-border-subtle text-right">
              <span className="text-[10px] font-bold text-text-muted uppercase block">
                სისტემური წვდომა
              </span>
              <span className="text-sm font-extrabold font-mono text-primary">
                {(staff.allowedPages || []).length} გვერდი
              </span>
            </div>

            <button
              type="button"
              onClick={() => onExportSingle(staff)}
              className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="size-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer"
              title="დახურვა"
            >
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs Bar (Matching CrmCaseModal menu bar) */}
        <div className="px-6 py-2.5 bg-slate-50 border-b border-border-subtle flex items-center gap-1.5 overflow-x-auto shrink-0">
          {(
            [
              {
                id: 'overview',
                icon: 'badge',
                label: 'დოსიე & სტატუსის კონტროლი',
              },
              {
                id: 'contacts',
                icon: 'home',
                label: 'მისამართები & საკონტაქტო პირი',
              },
              {
                id: 'documents',
                icon: 'folder_open',
                label: `დოკუმენტაცია & ფაილები (${staffDocs.length})`,
              },
              {
                id: 'quotas',
                icon: 'rate_review',
                label: `ანალიტიკოსის შეფასებები & HR კვოტა (${quotas.total})`,
              },
            ] as Array<{ id: HrModalTab; icon: string; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                activeTab === t.id
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-white text-text-muted hover:text-text-primary border border-border-subtle'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div className="p-6 min-h-0 overflow-y-auto space-y-5 flex-1">
          <MonitoringReadOnlyAlert />
          {/* TAB 1: DOSSIER & COMPACT DROPDOWN STATUS CONTROL */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              {staff.status === 'PENDING_ADMIN_APPROVAL' && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                  <span className="material-symbols-outlined text-amber-600 text-base mt-0.5">
                    hourglass_top
                  </span>
                  <span>
                    თანამშრომელი ელოდება <strong>ადმინისტრატორის</strong> მიერ გვერდებზე წვდომის
                    დადასტურებას და ერთჯერადი პაროლის გაგზავნას ელფოსტაზე.
                  </span>
                </div>
              )}

              {staff.employmentStatus === 'TERMINATED' && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
                  <strong>HR სტატუსი: გაშვებული (TERMINATED)</strong>
                  {staff.terminationReason ? ` — ${staff.terminationReason}` : ''}
                  <div className="mt-0.5 text-[11px]">
                    {staff.needsAccessRevocation
                      ? '⚠️ კონკრეტულ გვერდებზე წვდომის შეწყვეტას ახორციელებს ადმინისტრატორი (/ops).'
                      : '✅ გვერდებზე წვდომა შეწყვეტილია ადმინისტრატორის მიერ.'}
                  </div>
                </div>
              )}

              {/* Compact Dropdown Employment Status Control Card */}
              <div className="bg-white rounded-xl border border-border-subtle p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-subtle">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                      <span className="material-symbols-outlined text-[18px]">badge</span>
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-text-primary">
                        HR დასაქმების სტატუსი &amp; წვდომის კონტროლი
                      </h3>
                      <p className="text-[11px] text-text-muted">
                        აირჩიეთ თანამშრომლის სტატუსი ჩამოსაშლელი მენიუდან (აქტიური, შვებულება,
                        დეკრეტი, ბიულეტინი, გაშვება)
                      </p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${statusMeta.badgeClass}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`} />
                    მიმდინარე: {statusMeta.shortLabel}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  {/* Collapsible / Expandable Custom Dropdown Status Selector */}
                  <div className="md:col-span-5 relative">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                      აირჩიეთ ახალი სტატუსი
                    </label>
                    <button
                      type="button"
                      disabled={isUpdatingStatus || isMonitoringMode}
                      title={disabledTitle}
                      onClick={() => setIsStatusDropdownOpen((o) => !o)}
                      className="w-full px-3 py-2.5 bg-white border border-slate-300 hover:border-primary rounded-xl flex items-center justify-between gap-2 text-left text-xs font-semibold text-text-primary shadow-2xs transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${selectedStatusOption.dotClass}`} />
                        <span className="material-symbols-outlined text-[16px] text-slate-600 shrink-0">
                          {selectedStatusOption.icon}
                        </span>
                        <span className="truncate">{selectedStatusOption.label}</span>
                      </span>
                      <span
                        className={`material-symbols-outlined text-lg text-slate-500 transition-transform duration-150 ${
                          isStatusDropdownOpen ? 'rotate-180 text-primary' : ''
                        }`}
                      >
                        expand_more
                      </span>
                    </button>

                    {isStatusDropdownOpen && (
                      <div className="absolute left-0 right-0 mt-1.5 z-30 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 divide-y divide-slate-100 animate-fadeIn">
                        {HR_EMPLOYMENT_STATUS_OPTIONS.map((opt) => {
                          const isChosen = opt.value === selectedNextStatus;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setSelectedNextStatus(opt.value);
                                setIsStatusDropdownOpen(false);
                              }}
                              className={`w-full px-3.5 py-2.5 text-left flex items-start gap-2.5 transition cursor-pointer ${
                                isChosen ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${opt.dotClass}`}
                              />
                              <span className="material-symbols-outlined text-[17px] text-slate-600 mt-0.5 shrink-0">
                                {opt.icon}
                              </span>
                              <div className="flex-1 min-w-0">
                                <div className="text-xs font-bold text-text-primary flex items-center justify-between gap-2">
                                  <span>{opt.label}</span>
                                  {isChosen && (
                                    <span className="material-symbols-outlined text-[15px] text-primary">
                                      check
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-text-muted">{opt.description}</div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Reason Input */}
                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                      მიზეზი / შენიშვნა (არასავალდებულო)
                    </label>
                    <input
                      type="text"
                      value={reasonInput}
                      onChange={(e) => setReasonInput(e.target.value)}
                      placeholder="მაგ: ბიულეტინის №, დეკრეტის თარიღები ან შენიშვნა..."
                      className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:border-primary"
                    />
                  </div>

                  {/* Apply Button */}
                  <div className="md:col-span-2 md:pt-5">
                    <button
                      type="button"
                      disabled={
                        isUpdatingStatus ||
                        isMonitoringMode ||
                        selectedNextStatus === (staff.employmentStatus || 'ACTIVE')
                      }
                      title={disabledTitle}
                      onClick={handleSubmitStatusChange}
                      className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        selectedNextStatus === 'TERMINATED'
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-primary hover:bg-[#0A37CA] text-white'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[16px]">save</span>
                      <span>{isUpdatingStatus ? 'ინახება...' : 'შეცვლა'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Staff Details & Access Overview */}
              <HrPhotoUploadControl
                photoUrl={currentPhotoUrl}
                fullName={fullName}
                onChange={handleChangePhoto}
                disabled={isSavingDocs || isMonitoringMode}
                label="პროფილის ფოტო (დოსიე)"
                hint="შეგიძლიათ ატვირთოთ, შეცვალოთ ან წაშალოთ თანამშრომლის ფოტო"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-border-subtle p-4 space-y-2.5 text-xs shadow-2xs">
                  <div className="font-bold text-text-primary flex items-center gap-1.5 pb-2 border-b border-border-subtle">
                    <span className="material-symbols-outlined text-base text-primary">
                      person_search
                    </span>
                    <span>პერსონალური და კადრების რეკვიზიტები</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">სახელი &amp; გვარი:</span>
                    <span className="font-semibold text-text-primary">{fullName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">პირადი ნომერი:</span>
                    <span className="font-mono font-bold text-text-primary">{staff.personalId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">ტელეფონი:</span>
                    <span className="font-mono text-text-primary">{staff.phone || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">შიდა ნომერი (Ext):</span>
                    <span className="font-mono text-text-primary">{staff.internalExt || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">HR რეგისტრატორი:</span>
                    <span className="text-text-primary">{staff.registeredByHrName || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-muted">ადმინის დადასტურება:</span>
                    <span className="text-text-primary">{staff.approvedByAdminName || '—'}</span>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-border-subtle p-4 space-y-2.5 text-xs shadow-2xs">
                  <div className="font-bold text-text-primary flex items-center justify-between pb-2 border-b border-border-subtle">
                    <span className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-base text-emerald-600">
                        vpn_key
                      </span>
                      <span>მინიჭებული პორტალები და გვერდები</span>
                    </span>
                    <span className="font-mono text-primary font-bold">
                      {(staff.allowedPages || []).length}
                    </span>
                  </div>
                  {Array.isArray(staff.allowedPages) && staff.allowedPages.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {staff.allowedPages.map((p: string) => (
                        <span
                          key={p}
                          className="px-2.5 py-1 rounded-lg bg-blue-50 text-primary border border-blue-200 font-mono text-[11px] font-semibold"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 rounded-lg bg-slate-50 border border-dashed border-border-subtle text-center text-text-muted">
                      გვერდებზე წვდომა არ არის მინიჭებული
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ADDRESSES & EMERGENCY CONTACT PERSON */}
          {activeTab === 'contacts' && (
            <div className="space-y-4">
              <div className="bg-white p-5 rounded-xl border border-border-subtle text-xs space-y-3 shadow-2xs">
                <div className="font-bold text-sm text-text-primary flex items-center gap-2 pb-2 border-b border-border-subtle">
                  <span className="material-symbols-outlined text-base text-primary">home</span>
                  <span>მისამართის რეკვიზიტები</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-border-subtle space-y-1">
                    <span className="text-[11px] font-bold text-text-muted uppercase">
                      იურიდიული მისამართი
                    </span>
                    <p className="text-xs font-semibold text-text-primary">
                      {staff.legalAddress || staff.staffProfile?.legalAddress || 'მითითებული არაა'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-border-subtle space-y-1">
                    <span className="text-[11px] font-bold text-text-muted uppercase">
                      ფაქტობრივი მისამართი
                    </span>
                    <p className="text-xs font-semibold text-text-primary">
                      {staff.actualAddress || staff.staffProfile?.actualAddress || 'მითითებული არაა'}
                    </p>
                  </div>
                </div>
              </div>

              {staff.staffProfile?.contactPersons && staff.staffProfile.contactPersons.length > 0 ? (
                <div className="bg-blue-50/50 p-5 rounded-xl border border-blue-200 text-xs space-y-3">
                  <div className="font-bold text-sm text-primary flex items-center gap-2">
                    <span className="material-symbols-outlined text-base">contact_emergency</span>
                    <span>საკონტაქტო / სანდო პირი (მინდობილი)</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {staff.staffProfile.contactPersons.map((cp: any, idx: number) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-lg bg-white border border-blue-100 space-y-1 shadow-2xs"
                      >
                        <p className="font-bold text-slate-900">
                          {cp.firstName} {cp.lastName}{' '}
                          <span className="text-[11px] font-semibold text-primary">
                            ({cp.relationType})
                          </span>
                        </p>
                        <p className="text-slate-700 font-mono">ტელ: {cp.phone}</p>
                        {cp.email && <p className="text-slate-600">ელფოსტა: {cp.email}</p>}
                        {cp.address && <p className="text-slate-600">მისამართი: {cp.address}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-6 bg-white rounded-xl border border-dashed border-border-subtle text-xs text-text-muted text-center">
                  საკონტაქტო პირი ჯერ არ არის დამატებული
                </div>
              )}
            </div>
          )}

          {/* TAB 3: EMPLOYEE DOCUMENTS & ATTACHMENTS */}
          {activeTab === 'documents' && (
            <div className="bg-white border border-border-subtle rounded-xl p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-subtle">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <span className="material-symbols-outlined text-[20px]">folder_open</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-text-primary">
                      პირადი საქმის დოკუმენტაცია
                    </h3>
                    <p className="text-[11px] text-text-muted">
                      ატვირთული ფაილების ნახვა, ჩამოტვირთვა და დამატება (ლინკების გარეშე, მხოლოდ ფაილები)
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-text-muted">სქესი:</span>
                  {(['MALE', 'FEMALE'] as HrGenderCode[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      disabled={isSavingDocs || isMonitoringMode}
                      title={disabledTitle}
                      onClick={() => handleChangeGender(g)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        (hasExplicitGender ? currentGender === g : false)
                          ? 'bg-primary text-white border-primary'
                          : 'bg-slate-50 text-slate-700 border-border-subtle hover:bg-slate-100'
                      }`}
                    >
                      {GENDER_LABELS_KA[g]}
                    </button>
                  ))}
                </div>
              </div>

              <HrDocumentsChecklistUpload
                gender={currentGender}
                documents={staffDocs}
                onChange={handleSaveDocuments}
                allowDownload={true}
                disabled={isSavingDocs || isMonitoringMode}
              />
            </div>
          )}

          {/* TAB 4: ANALYST RECOMMENDATIONS & HR QUOTA */}
          {activeTab === 'quotas' && (
            <div className="bg-white border border-border-subtle rounded-xl shadow-2xs overflow-hidden flex flex-col">
              <div className="p-4 bg-gradient-to-r from-slate-50 to-blue-50/50 border-b border-border-subtle flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold">
                    <span className="material-symbols-outlined text-[20px]">rate_review</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-text-primary">
                      ანალიტიკოსის შეფასებები &amp; HR კვოტა
                    </h3>
                    <p className="text-[11px] text-text-muted">
                      კვოტები: 3 კრიტიკული • 5 შენიშვნა • 10 საშუალო • 10 დადებითი
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
                  {quotas.total} შეფასება
                </span>
              </div>

              <div className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* 1. Critical Quota */}
                  <div
                    className={`p-3 rounded-lg border transition ${
                      quotas.criticalTriggered
                        ? 'bg-rose-50/90 border-rose-300 ring-2 ring-rose-400/30'
                        : 'bg-slate-50 border-border-subtle'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-rose-800 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px]">dangerous</span>
                        კრიტიკული
                      </span>
                      <span
                        className={`font-mono font-bold text-xs ${
                          quotas.criticalTriggered ? 'text-rose-700' : 'text-slate-600'
                        }`}
                      >
                        {quotas.critical} / 3
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          quotas.criticalTriggered ? 'bg-rose-600' : 'bg-rose-400'
                        }`}
                        style={{ width: `${Math.min(100, (quotas.critical / 3) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block font-medium">
                      {quotas.criticalTriggered
                        ? '🚨 დისციპლინური კვოტა გადაჭარბებულია!'
                        : `დარჩენილია ${Math.max(0, 3 - quotas.critical)} კრიტიკული`}
                    </span>
                  </div>

                  {/* 2. Warning Quota */}
                  <div
                    className={`p-3 rounded-lg border transition ${
                      quotas.warningTriggered
                        ? 'bg-amber-50/90 border-amber-300 ring-2 ring-amber-400/30'
                        : 'bg-slate-50 border-border-subtle'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-amber-800 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px]">warning</span>
                        შენიშვნა
                      </span>
                      <span
                        className={`font-mono font-bold text-xs ${
                          quotas.warningTriggered ? 'text-amber-700' : 'text-slate-600'
                        }`}
                      >
                        {quotas.warning} / 5
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          quotas.warningTriggered ? 'bg-amber-600' : 'bg-amber-400'
                        }`}
                        style={{ width: `${Math.min(100, (quotas.warning / 5) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block font-medium">
                      {quotas.warningTriggered
                        ? '⚠️ გადამზადების კვოტა გადაჭარბებულია!'
                        : `დარჩენილია ${Math.max(0, 5 - quotas.warning)} შენიშვნა`}
                    </span>
                  </div>

                  {/* 3. Neutral Quota */}
                  <div
                    className={`p-3 rounded-lg border transition ${
                      quotas.neutralTriggered
                        ? 'bg-blue-50/90 border-blue-300 ring-2 ring-blue-400/30'
                        : 'bg-slate-50 border-border-subtle'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-blue-800 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px]">trending_flat</span>
                        საშუალო
                      </span>
                      <span
                        className={`font-mono font-bold text-xs ${
                          quotas.neutralTriggered ? 'text-blue-700' : 'text-slate-600'
                        }`}
                      >
                        {quotas.neutral} / 10
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          quotas.neutralTriggered ? 'bg-blue-600' : 'bg-blue-400'
                        }`}
                        style={{ width: `${Math.min(100, (quotas.neutral / 10) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block font-medium">
                      {quotas.neutralTriggered
                        ? '🟡 მოტივაციის ლიმიტი მიღწეულია'
                        : `დარჩენილია ${Math.max(0, 10 - quotas.neutral)} საშუალო`}
                    </span>
                  </div>

                  {/* 4. Positive Quota */}
                  <div
                    className={`p-3 rounded-lg border transition ${
                      quotas.positiveTriggered
                        ? 'bg-emerald-50/90 border-emerald-300 ring-2 ring-emerald-400/30'
                        : 'bg-slate-50 border-border-subtle'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-emerald-800 flex items-center gap-1">
                        <span className="material-symbols-outlined text-[15px]">military_tech</span>
                        დადებითი
                      </span>
                      <span
                        className={`font-mono font-bold text-xs ${
                          quotas.positiveTriggered ? 'text-emerald-700' : 'text-slate-600'
                        }`}
                      >
                        {quotas.positive} / 10
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          quotas.positiveTriggered ? 'bg-emerald-600' : 'bg-emerald-400'
                        }`}
                        style={{ width: `${Math.min(100, (quotas.positive / 10) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block font-medium">
                      {quotas.positiveTriggered
                        ? '🌟 ეკუთვნის ბონუსი / დაწინაურება!'
                        : `დარჩენილია ${Math.max(0, 10 - quotas.positive)} დადებითი`}
                    </span>
                  </div>
                </div>

                {quotas.activeAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className={`p-3.5 rounded-xl border flex items-start gap-3 shadow-2xs ${alert.bgClass} ${alert.borderClass}`}
                  >
                    <span className={`material-symbols-outlined text-[24px] shrink-0 ${alert.textClass}`}>
                      {alert.icon}
                    </span>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h4 className={`text-xs font-bold ${alert.textClass}`}>{alert.title}</h4>
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-white/80 shadow-2xs">
                          {alert.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-700 leading-relaxed">{alert.description}</p>
                      <div className="text-[11px] font-semibold text-slate-900 pt-1.5 border-t border-black/5 flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs text-primary">task_alt</span>
                        <span>{alert.action}</span>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Chronological List */}
                <div className="space-y-2 pt-2 border-t border-border-subtle">
                  <div className="flex items-center justify-between text-xs font-semibold text-text-primary">
                    <span className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-sm text-primary">history</span>
                      მიღებული შეფასებების რეესტრი
                    </span>
                    <span className="text-text-muted font-normal text-[11px]">
                      {staff.recommendations?.length || 0} ჩანაწერი
                    </span>
                  </div>

                  {!staff.recommendations || staff.recommendations.length === 0 ? (
                    <div className="p-6 rounded-lg border border-dashed border-border-subtle text-center text-xs text-text-muted">
                      <span className="material-symbols-outlined text-2xl text-slate-300 block mb-1">
                        chat
                      </span>
                      თანამშრომელზე ანალიტიკოსის შეფასება ჯერ არ დაფიქსირებულა
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                      {staff.recommendations.map((rec: any) => {
                        const badge = getRecommendationBadge(rec.rating);
                        const dateStr = new Date(rec.createdAt).toLocaleDateString('ka-GE', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        });

                        return (
                          <div
                            key={rec.id}
                            className="p-3 rounded-lg border border-border-subtle bg-slate-50/70 hover:bg-slate-50 transition space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.bg}`}
                              >
                                <span className="material-symbols-outlined text-[12px]">
                                  {badge.icon}
                                </span>
                                {badge.label}
                              </span>
                              <span className="text-[10px] text-text-muted font-mono">{dateStr}</span>
                            </div>

                            {rec.title && (
                              <h5 className="font-bold text-slate-900 text-xs">{rec.title}</h5>
                            )}

                            <p className="text-slate-700 text-xs leading-relaxed whitespace-pre-wrap">
                              {rec.notes}
                            </p>

                            {(rec.actionRequired || rec.recommendedAction) && (
                              <div className="p-2 rounded bg-blue-50/80 border border-blue-200 text-blue-900 text-[11px] font-medium flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-sm text-primary">
                                  bolt
                                </span>
                                <span>
                                  რეკომენდებული ნაბიჯი: {rec.recommendedAction || 'აუცილებელი რეაგირება'}
                                </span>
                              </div>
                            )}

                            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-200/60 flex items-center justify-between">
                              <span>
                                ავტორი: <strong className="text-slate-600">{rec.authorName}</strong>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
