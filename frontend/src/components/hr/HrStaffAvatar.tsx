'use client';

import React, { useEffect, useRef, useState } from 'react';
import { opsBackendService, resolveMediaUrl } from '@/services';
import { useMonitoringMode } from '@/hooks/useMonitoringMode';

interface HrStaffAvatarProps {
  photoUrl?: string | null;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  rounded?: 'full' | '2xl' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<HrStaffAvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-lg',
};

const ROUNDED_CLASSES: Record<NonNullable<HrStaffAvatarProps['rounded']>, string> = {
  full: 'rounded-full',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
};

/** Renders employee profile photo when available, falling back to initials if missing or broken. */
export function HrStaffAvatar({
  photoUrl,
  name = '',
  size = 'sm',
  rounded = 'full',
  className = '',
}: HrStaffAvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [photoUrl]);

  const cleanName = name.trim();
  const initials = cleanName ? cleanName.substring(0, 2).toUpperCase() : 'EM';
  const resolved = resolveMediaUrl(photoUrl);
  const shapeClass = `${SIZE_CLASSES[size]} ${ROUNDED_CLASSES[rounded]} shrink-0 overflow-hidden`;

  if (resolved && !imgError) {
    return (
      <div
        className={`${shapeClass} bg-slate-100 border border-slate-200 shadow-2xs ${className}`}
      >
        <img
          src={resolved}
          alt={cleanName || 'თანამშრომლის ფოტო'}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${shapeClass} bg-primary/10 text-primary flex items-center justify-center font-bold border border-primary/15 ${className}`}
    >
      {initials}
    </div>
  );
}

interface HrPhotoUploadControlProps {
  photoUrl?: string | null;
  fullName?: string;
  onChange: (nextPhotoUrl: string | null) => Promise<void> | void;
  disabled?: boolean;
  label?: string;
  hint?: string;
}

/** Interactive image uploader for HR employee profile photos (registration & dossier edit). */
export function HrPhotoUploadControl({
  photoUrl,
  fullName = '',
  onChange,
  disabled = false,
  label = 'თანამშრომლის პროფილის ფოტო',
  hint = 'არასავალდებულო • JPG, PNG, WEBP (მაქს. 10MB)',
}: HrPhotoUploadControlProps) {
  const { isMonitoringMode, disabledTitle } = useMonitoringMode();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('გთხოვთ აირჩიოთ სურათის ფაილი (JPG, PNG, WEBP ან GIF)');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('სურათის ზომა არ უნდა აღემატებოდეს 10MB-ს');
      return;
    }

    setErrorMsg(null);
    setIsUploading(true);
    try {
      const uploaded = await opsBackendService.uploadHrPhoto(file);
      await onChange(uploaded.fileUrl);
    } catch (err: any) {
      setErrorMsg(err?.message || 'ფოტოს ატვირთვა ვერ მოხერხდა');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemove = async () => {
    setErrorMsg(null);
    setIsUploading(true);
    try {
      await onChange(null);
    } catch (err: any) {
      setErrorMsg(err?.message || 'ფოტოს წაშლა ვერ მოხერხდა');
    } finally {
      setIsUploading(false);
    }
  };

  const busy = isUploading || disabled || isMonitoringMode;

  return (
    <div className="p-3.5 rounded-xl bg-slate-50/90 border border-border-subtle space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="relative">
            <HrStaffAvatar photoUrl={photoUrl} name={fullName} size="xl" rounded="2xl" />
            {isUploading && (
              <div className="absolute inset-0 rounded-2xl bg-slate-900/50 flex items-center justify-center">
                <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
              </div>
            )}
          </div>
          <div>
            <div className="text-xs font-bold text-text-primary flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-primary">
                account_circle
              </span>
              <span>{label}</span>
            </div>
            <p className="text-[11px] text-text-muted mt-0.5">{hint}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileChange}
            disabled={busy}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            title={disabledTitle}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-blue-50 border border-slate-300 hover:border-primary text-xs font-semibold text-text-primary hover:text-primary shadow-2xs transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span className="material-symbols-outlined text-[16px]">add_a_photo</span>
            <span>{photoUrl ? 'ფოტოს შეცვლა' : 'ფოტოს ატვირთვა'}</span>
          </button>

          {photoUrl && (
            <button
              type="button"
              disabled={busy}
              onClick={handleRemove}
              title={disabledTitle || 'პროფილის ფოტოს წაშლა'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-semibold text-rose-700 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <span className="material-symbols-outlined text-[15px]">delete</span>
              <span>წაშლა</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex items-center gap-1.5">
          <span className="material-symbols-outlined text-[14px]">error</span>
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
