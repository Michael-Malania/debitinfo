'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useStaffChat } from './StaffChatContext';

function formatNotifTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('ka-GE', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function StaffNotificationBell() {
  const { enabled, unreadCount, unreadItems, openChatWithPeer, toggleChat } =
    useStaffChat();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  if (!enabled) {
    return null;
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="შეტყობინებები"
        aria-label="შეტყობინებები"
        className="relative p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-slate-100 transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined text-[22px]">notifications</span>
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 bg-rose-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-white animate-pulse shadow-xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 max-w-[92vw] bg-white rounded-xl shadow-2xl border border-slate-200 z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-slate-900">
                შეტყობინებები
              </span>
              {unreadCount > 0 ? (
                <span className="px-2 py-0.5 text-[10px] font-bold bg-rose-100 text-rose-800 rounded-full">
                  {unreadCount} ახალი
                </span>
              ) : (
                <span className="px-2 py-0.5 text-[10px] font-semibold bg-slate-100 text-slate-600 rounded-full">
                  ყველა წაკითხულია
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                toggleChat();
              }}
              className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              ჩატის გახსნა
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {unreadItems.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs">
                ახალი შეტყობინებები არ არის
              </div>
            ) : (
              unreadItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    openChatWithPeer(item.senderId, item.threadId);
                  }}
                  className="w-full text-left p-3.5 hover:bg-blue-50/50 transition flex gap-3 cursor-pointer bg-blue-50/30"
                >
                  <div className="shrink-0 pt-0.5">
                    <span className="p-1.5 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                      <span className="material-symbols-outlined text-[18px]">
                        chat
                      </span>
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {item.senderName}
                      </p>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0">
                        {formatNotifTime(item.createdAt)}
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-blue-700 block truncate">
                      {item.senderRoleLabel}
                      {item.threadTitle ? ` • ${item.threadTitle}` : ''}
                    </span>
                    <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">
                      {item.content ||
                        (item.attachmentUrl
                          ? `📷 სქრინშოთი / ფაილი: ${item.attachmentName || 'ფაილი'}`
                          : 'ახალი შეტყობინება')}
                    </p>
                  </div>
                  <div className="shrink-0 self-center">
                    <span className="size-2 rounded-full bg-blue-600 block" />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
