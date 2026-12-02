'use client';

import React from 'react';

export function paginateItems<T>(items: T[], currentPage: number, pageSize: number) {
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginated = items.slice(startIndex, startIndex + pageSize);
  return { paginated, safePage, totalPages, totalItems };
}

interface PaginationBarProps {
  totalItems: number;
  shownCount: number;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

/**
 * Reusable pagination bar matching the Debitinfo.GE registry footer layout.
 */
export default function PaginationBar({
  totalItems,
  shownCount,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 30, 50],
  className = '',
}: PaginationBarProps) {
  if (totalItems === 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-50/80 border border-border-subtle rounded-xl text-xs ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2.5 text-text-muted">
        <span>
          ნაჩვენებია <strong className="text-text-primary font-mono">{shownCount}</strong> ჩანაწერი{' '}
          <strong className="text-text-primary font-mono">{totalItems}</strong>-დან
        </span>
        <span className="text-slate-300">•</span>
        <span>
          გვერდი <strong className="text-text-primary font-mono">{safePage}</strong> / {totalPages}
        </span>
        <span className="text-slate-300">•</span>
        <label className="flex items-center gap-1.5">
          <span>გვერდზე:</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="px-2 py-1 rounded-md border border-border-subtle bg-white text-text-primary font-semibold text-xs outline-none focus:border-primary cursor-pointer"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="size-8 rounded-lg border border-border-subtle bg-white flex items-center justify-center text-text-secondary hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          aria-label="წინა გვერდი"
        >
          <span className="material-symbols-outlined text-[17px]">chevron_left</span>
        </button>

        {Array.from({ length: totalPages }, (_, i) => i + 1)
          .filter((pageNum) => {
            if (totalPages <= 7) return true;
            if (pageNum === 1 || pageNum === totalPages) return true;
            return Math.abs(pageNum - safePage) <= 1;
          })
          .map((pageNum, idx, arr) => {
            const prev = arr[idx - 1];
            const showEllipsis = prev && pageNum - prev > 1;
            return (
              <React.Fragment key={pageNum}>
                {showEllipsis && <span className="px-1 text-text-muted font-mono">...</span>}
                <button
                  type="button"
                  onClick={() => onPageChange(pageNum)}
                  className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                    pageNum === safePage
                      ? 'bg-primary text-white shadow-2xs'
                      : 'border border-border-subtle bg-white text-text-secondary hover:bg-slate-100'
                  }`}
                >
                  {pageNum}
                </button>
              </React.Fragment>
            );
          })}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          className="size-8 rounded-lg border border-border-subtle bg-white flex items-center justify-center text-text-secondary hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          aria-label="შემდეგი გვერდი"
        >
          <span className="material-symbols-outlined text-[17px]">chevron_right</span>
        </button>
      </div>
    </div>
  );
}
