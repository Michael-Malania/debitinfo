'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStaffChat } from './StaffChatContext';
import {
  chatService,
  resolveChatMediaUrl,
  StaffChatContact,
  StaffChatThread,
} from '@/services/chatService';

const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i;

function isImageAttachment(url?: string | null, mime?: string | null): boolean {
  if (mime && mime.toLowerCase().startsWith('image/')) return true;
  if (url && IMAGE_EXT_REGEX.test(url)) return true;
  return false;
}

function formatMessageTime(iso?: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('ka-GE', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('ka-GE', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function StaffChatWidget() {
  const {
    enabled,
    currentUser,
    isAnalyst,
    isMonitoringMode,
    isAnalystMonitoring,
    monitoredTargetUser,
    wsConnected,
    contacts,
    roleGroups,
    conversations,
    typingPeerIds,
    unreadCount,
    isOpen,
    activePeerId,
    activePeerThreads,
    activeThreadId,
    activeThreadTitle,
    activeMessages,
    loadingContacts,
    loadingThreads,
    loadingMessages,
    setIsOpen,
    toggleChat,
    selectPeer,
    selectThread,
    startNewThread,
    closeThread,
    sendMessage,
    sendTyping,
  } = useStaffChat();

  const [analystTab, setAnalystTab] = useState<'roles' | 'history'>('roles');
  const [selectedRole, setSelectedRole] = useState<string>('');
  const [draftTitle, setDraftTitle] = useState('');
  const [messageText, setMessageText] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoOpenedMonitoredRef = useRef<string | null>(null);

  // Sync default selected role for Analyst (prefer the monitored employee's role if monitoring)
  useEffect(() => {
    if (!isAnalyst || roleGroups.length === 0) return;
    if (
      isAnalystMonitoring &&
      monitoredTargetUser?.role &&
      roleGroups.some((g) => g.role === monitoredTargetUser.role) &&
      autoOpenedMonitoredRef.current !== monitoredTargetUser.id
    ) {
      setSelectedRole(monitoredTargetUser.role);
      return;
    }
    if (!selectedRole || !roleGroups.some((g) => g.role === selectedRole)) {
      setSelectedRole(roleGroups[0].role);
    }
  }, [isAnalyst, roleGroups, selectedRole, isAnalystMonitoring, monitoredTargetUser]);

  // While Analyst monitors an employee, opening chat once pre-opens that employee's thread
  // so Analyst can immediately Ctrl+V a screenshot & message them, with `<-` back to all staff.
  useEffect(() => {
    if (!isAnalystMonitoring || !monitoredTargetUser?.id) {
      autoOpenedMonitoredRef.current = null;
      return;
    }
    if (
      isOpen &&
      !activePeerId &&
      autoOpenedMonitoredRef.current !== monitoredTargetUser.id &&
      contacts.some((c) => c.id === monitoredTargetUser.id)
    ) {
      autoOpenedMonitoredRef.current = monitoredTargetUser.id;
      selectPeer(monitoredTargetUser.id);
    }
  }, [isOpen, isAnalystMonitoring, monitoredTargetUser, activePeerId, contacts, selectPeer]);

  // For non-Analyst staff: if there is a single Analyst and no peer chosen yet, auto-open direct thread
  useEffect(() => {
    if (!isOpen || isAnalyst || activePeerId) return;
    if (contacts.length === 1) {
      selectPeer(contacts[0].id);
    }
  }, [isOpen, isAnalyst, activePeerId, contacts, selectPeer]);

  // Reset draft title & text when changing threads or peers cleanly
  useEffect(() => {
    setDraftTitle('');
    setSendError('');
  }, [activePeerId, activeThreadId]);

  // Preview object URL lifecycle for pasted/selected screenshots
  useEffect(() => {
    if (!pendingFile) {
      setPendingPreviewUrl(null);
      return;
    }
    if (pendingFile.type.startsWith('image/')) {
      const objUrl = URL.createObjectURL(pendingFile);
      setPendingPreviewUrl(objUrl);
      return () => URL.revokeObjectURL(objUrl);
    }
    setPendingPreviewUrl(null);
  }, [pendingFile]);

  // Auto-scroll thread on new messages
  useEffect(() => {
    if (isOpen && activePeerId && activeThreadId) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, activePeerId, activeThreadId, activeMessages.length]);

  // Smooth auto-resize textarea without showing cramped tiny scroll arrows
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!messageText) {
      el.style.height = '';
      el.style.overflowY = 'hidden';
      return;
    }
    el.style.height = 'auto';
    const minH = window.innerWidth < 640 ? 64 : 46;
    const maxH = 132;
    const nextH = Math.min(el.scrollHeight + 2, maxH);
    el.style.height = `${Math.max(minH, nextH)}px`;
    el.style.overflowY = el.scrollHeight + 2 > maxH ? 'auto' : 'hidden';
  }, [messageText, activePeerId, activeThreadId, isOpen]);

  const activePeer: StaffChatContact | null = useMemo(
    () => contacts.find((c) => c.id === activePeerId) || null,
    [contacts, activePeerId],
  );

  const filteredContactsByRole = useMemo(() => {
    if (!isAnalyst) return contacts;
    if (!selectedRole) return contacts;
    return contacts.filter((c) => c.role === selectedRole);
  }, [isAnalyst, contacts, selectedRole]);

  if (!enabled) {
    return null;
  }

  const handleFileSelected = (file: File | null | undefined) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setSendError('ფაილის ზომა არ უნდა აღემატებოდეს 25 MB-ს.');
      return;
    }
    setSendError('');
    setPendingFile(file);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const ext = (blob.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
          const pastedFile = new File([blob], `screenshot_${Date.now()}.${ext}`, {
            type: blob.type || 'image/png',
          });
          handleFileSelected(pastedFile);
          return;
        }
      }
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activePeerId || sending || isMonitoringMode) return;

    const cleanText = messageText.trim();
    if (!cleanText && !pendingFile) return;

    setSending(true);
    setSendError('');
    try {
      let uploadedMeta: {
        attachmentUrl?: string;
        attachmentName?: string;
        attachmentMimeType?: string;
        attachmentSize?: string;
      } = {};

      if (pendingFile) {
        const uploaded = await chatService.uploadAttachment(pendingFile);
        uploadedMeta = {
          attachmentUrl: uploaded.attachmentUrl,
          attachmentName: uploaded.attachmentName,
          attachmentMimeType: uploaded.attachmentMimeType,
          attachmentSize: uploaded.attachmentSize,
        };
      }

      await sendMessage({
        recipientId: activePeerId,
        threadId: activeThreadId || undefined,
        threadTitle:
          activeMessages.length === 0 && draftTitle.trim()
            ? draftTitle.trim()
            : undefined,
        content: cleanText,
        ...uploadedMeta,
      });

      setMessageText('');
      setDraftTitle('');
      setPendingFile(null);
      sendTyping(activePeerId, false);
    } catch (err: any) {
      setSendError(err?.message || 'შეტყობინების გაგზავნა ვერ მოხერხდა');
    } finally {
      setSending(false);
    }
  };

  const handleTextChange = (val: string) => {
    setMessageText(val);
    if (!activePeerId || isMonitoringMode) return;
    sendTyping(activePeerId, Boolean(val.trim()));
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (val.trim()) {
      typingTimeoutRef.current = setTimeout(() => {
        if (activePeerId) sendTyping(activePeerId, false);
      }, 2200);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const showBackButton = Boolean(
    activePeer && (activeThreadId || isAnalyst || contacts.length > 1),
  );

  const handleBack = () => {
    if (activeThreadId) {
      closeThread();
      return;
    }
    selectPeer(null);
  };

  return (
    <>
      {/* Support-Style Chat Popup Window */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="თანამშრომელთა რეალურ დროში ჩატი"
          className="fixed bottom-22 right-5 z-[65] w-[490px] sm:w-[520px] max-w-[calc(100vw-2rem)] h-[660px] max-h-[calc(100vh-7rem)] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-150"
        >
          {/* Top Gradient Header */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-blue-900 text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {showBackButton ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition cursor-pointer shrink-0"
                  title={activeThreadId ? 'მიმოწერების ისტორიაში დაბრუნება' : 'უკან სიაში'}
                >
                  <span className="material-symbols-outlined text-[19px]">arrow_back</span>
                </button>
              ) : (
                <div className="size-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[21px]">forum</span>
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-[15px] font-bold truncate">
                    {activePeer
                      ? activePeer.fullName
                      : isAnalyst
                      ? 'შიდა კომუნიკაცია (ჩატი)'
                      : 'ანალიტიკოსთან კავშირი'}
                  </h3>
                  {activePeer && (
                    <span
                      className={`size-2 rounded-full shrink-0 ${
                        activePeer.isOnline ? 'bg-emerald-400' : 'bg-slate-400'
                      }`}
                      title={activePeer.isOnline ? 'ონლაინ' : 'ოფლაინ'}
                    />
                  )}
                  {activePeer && isAnalystMonitoring && activePeer.id === monitoredTargetUser?.id && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-400/25 text-amber-200 border border-amber-300/40 text-[10px] font-bold shrink-0">
                      მონიტორინგი
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 truncate">
                  {activePeer
                    ? typingPeerIds[activePeer.id]
                      ? 'იწერს შეტყობინებას...'
                      : `${isAnalystMonitoring ? 'ანალიტიკოსის ჩატი • ' : ''}${activePeer.roleLabelKa} • ${
                          activePeer.isOnline ? 'აქტიურია' : 'არ არის ქსელში'
                        }`
                    : isAnalystMonitoring
                    ? 'ანალიტიკოსის ჩატი (მონიტორინგის რეჟიმი)'
                    : isAnalyst
                    ? 'აირჩიეთ თანამშრომლის ტიპი და მიწერეთ'
                    : 'მხოლოდ ანალიტიკოსთან რეალურ დროში ჩატი'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activePeer && activeThreadId && (
                <button
                  type="button"
                  onClick={() => startNewThread(activePeer.id)}
                  className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                  title="ახალი შეტყობინების დაწყება"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                  <span className="hidden sm:inline">ახალი</span>
                </button>
              )}

              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                  wsConnected
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                    : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                }`}
                title={wsConnected ? 'WebSocket კავშირი აქტიურია' : 'კავშირის აღდგენა...'}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                Live
              </span>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 text-slate-200 hover:text-white transition cursor-pointer"
                title="ჩატის ჩაკეცვა"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
          </div>

          {/* BODY: either Contact/History Picker OR Active Conversation */}
          {!activePeer ? (
            <div className="flex-1 flex flex-col min-h-0 bg-slate-50/50">
              {isAnalyst && isAnalystMonitoring && monitoredTargetUser && (
                <div className="px-3.5 pt-3 bg-white border-b border-slate-100 pb-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => selectPeer(monitoredTargetUser.id)}
                    className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100/80 border border-amber-300 text-left transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[18px]">visibility</span>
                      </span>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold text-amber-900 uppercase tracking-wider">
                          მიმდინარე მონიტორინგი
                        </p>
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {(monitoredTargetUser as any).fullName ||
                            (monitoredTargetUser as any).name ||
                            monitoredTargetUser.staffProfile?.fullName ||
                            monitoredTargetUser.email}
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-blue-700 text-white text-[11px] font-bold shrink-0">
                      მიწერა
                    </span>
                  </button>
                </div>
              )}

              {isAnalyst && (
                <div className="px-3.5 pt-3.5 pb-2.5 bg-white border-b border-slate-200 shrink-0">
                  <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setAnalystTab('roles')}
                      className={`py-2 px-2.5 rounded-lg text-[13px] font-bold transition cursor-pointer ${
                        analystTab === 'roles'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      თანამშრომლის არჩევა
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalystTab('history')}
                      className={`py-2 px-2.5 rounded-lg text-[13px] font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        analystTab === 'history'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>საუბრების ისტორია</span>
                      {conversations.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px]">
                          {conversations.length}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Analyst Step 1: Role Selector + Step 2: Employees List */}
              {isAnalyst && analystTab === 'roles' ? (
                <div className="flex-1 flex flex-col min-h-0">
                  <div className="p-3.5 border-b border-slate-200 bg-white shrink-0">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-2">
                      1. თანამშრომლის ტიპი
                    </span>
                    {roleGroups.length === 0 ? (
                      <p className="text-xs text-slate-400">თანამშრომლები ვერ მოიძებნა.</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {roleGroups.map((group) => {
                          const active = selectedRole === group.role;
                          return (
                            <button
                              key={group.role}
                              type="button"
                              onClick={() => setSelectedRole(group.role)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                                active
                                  ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <span>{group.labelKa}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] ${
                                  active
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {group.count}
                              </span>
                              {group.unreadCount > 0 && (
                                <span className="size-2 rounded-full bg-rose-500 animate-pulse" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                      2. თანამშრომლები ({filteredContactsByRole.length})
                    </span>
                    {loadingContacts && contacts.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        იტვირთება თანამშრომლების სია...
                      </div>
                    ) : filteredContactsByRole.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-400">
                        ამ ტიპის აქტიური თანამშრომელი არ არის.
                      </div>
                    ) : (
                      filteredContactsByRole.map((contact) => (
                        <ContactRow
                          key={contact.id}
                          contact={contact}
                          onSelect={() => selectPeer(contact.id)}
                        />
                      ))
                    )}
                  </div>
                </div>
              ) : (
                /* Conversation History View (Analyst History Tab OR Employee Analyst List) */
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    {isAnalyst
                      ? 'ძველი მინაწერები და საუბრები'
                      : 'ანალიტიკოსები'}
                  </span>
                  {loadingContacts && contacts.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      იტვირთება...
                    </div>
                  ) : (isAnalyst ? conversations : contacts).length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 px-4">
                      {isAnalyst
                        ? 'საუბრების ისტორია ჯერ ცარიელია. აირჩიეთ თანამშრომელი "თანამშრომლის არჩევა" ტაბიდან.'
                        : 'აქტიური ანალიტიკოსი ვერ მოიძებნა.'}
                    </div>
                  ) : (
                    (isAnalyst ? conversations : contacts).map((contact) => (
                      <ContactRow
                        key={contact.id}
                        contact={contact}
                        showRoleBadge={isAnalyst}
                        onSelect={() => selectPeer(contact.id)}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          ) : !activeThreadId ? (
            /* Screen 2: Selected Person's Conversation Hub — Start New Message + Thread History */
            <div className="flex-1 flex flex-col min-h-0 bg-slate-50/70">
              <div className="p-3.5 bg-white border-b border-slate-200 shrink-0">
                <button
                  type="button"
                  onClick={() => startNewThread(activePeer.id)}
                  className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-[13px] shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">add_comment</span>
                  <span>ახალი შეტყობინების დაწყება</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    მიმოწერების ისტორია ({activePeerThreads.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    აირჩიეთ ძველი საუბარი ან დაიწყეთ ახალი
                  </span>
                </div>

                {loadingThreads ? (
                  <div className="py-12 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                    <span className="material-symbols-outlined text-2xl animate-spin text-blue-600">
                      sync
                    </span>
                    <span>მიმოწერების ისტორია იტვირთება...</span>
                  </div>
                ) : activePeerThreads.length === 0 ? (
                  <div className="py-12 text-center text-slate-400 px-5 space-y-2 bg-white rounded-2xl border border-dashed border-slate-200">
                    <span className="material-symbols-outlined text-3xl text-slate-300">
                      history
                    </span>
                    <p className="text-xs font-semibold text-slate-600">
                      {activePeer.fullName}-თან მიმოწერების ისტორია ჯერ ცარიელია.
                    </p>
                    <p className="text-[11px] leading-relaxed">
                      დააჭირეთ ზემოთ მოცემულ „ახალი შეტყობინების დაწყება“ ღილაკს და მიწერეთ ან ჩასვით სქრინშოთი (Ctrl+V).
                    </p>
                  </div>
                ) : (
                  activePeerThreads.map((thread) => (
                    <ThreadRow
                      key={thread.threadId}
                      thread={thread}
                      myUserId={currentUser?.id}
                      onSelect={() =>
                        selectThread(activePeer.id, thread.threadId, thread.title)
                      }
                    />
                  ))
                )}
              </div>
            </div>
          ) : (
            /* Screen 3: Active Chat Thread (New or Selected from History) */
            <div className="flex-1 flex flex-col min-h-0 bg-slate-50">
              {activeMessages.length === 0 && activeThreadId !== 'legacy' ? (
                <div className="px-3.5 pt-3 pb-2.5 bg-white border-b border-slate-200 shrink-0">
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    disabled={sending}
                    maxLength={120}
                    placeholder="მიმოწერის თემა / სათაური (არასავალდებულო)..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 focus:bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                  />
                </div>
              ) : activeThreadTitle ? (
                <div className="px-4 py-2 bg-blue-50/70 border-b border-blue-100 text-[11px] font-semibold text-blue-900 flex items-center gap-1.5 shrink-0 truncate">
                  <span className="material-symbols-outlined text-[15px] text-blue-700 shrink-0">
                    topic
                  </span>
                  <span className="truncate">{activeThreadTitle}</span>
                </div>
              ) : null}

              <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                {loadingMessages ? (
                  <div className="py-14 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                    <span className="material-symbols-outlined text-3xl animate-spin text-blue-600">
                      sync
                    </span>
                    <span>ისტორიის ჩატვირთვა...</span>
                  </div>
                ) : activeMessages.length === 0 ? (
                  <div className="py-14 text-center text-slate-400 px-6 space-y-2">
                    <span className="material-symbols-outlined text-4xl text-blue-300">
                      add_comment
                    </span>
                    <p className="text-sm font-semibold text-slate-700">
                      ახალი მიმოწერა {activePeer.fullName}-თან
                    </p>
                    <p className="text-xs leading-relaxed">
                      დაწერეთ შეტყობინება, მიაბით ფაილი ან ჩასვით სქრინშოთი (Ctrl+V).
                    </p>
                  </div>
                ) : (
                  activeMessages.map((msg, idx) => {
                    const isMine = msg.senderId === currentUser?.id;
                    const prevMsg = idx > 0 ? activeMessages[idx - 1] : null;
                    const currDay = formatShortDate(msg.createdAt);
                    const prevDay = prevMsg ? formatShortDate(prevMsg.createdAt) : '';
                    const showDateDivider = currDay !== prevDay;
                    const resolvedAttachment = resolveChatMediaUrl(msg.attachmentUrl);
                    const isImg = isImageAttachment(
                      msg.attachmentUrl,
                      msg.attachmentMimeType,
                    );

                    return (
                      <React.Fragment key={msg.id}>
                        {showDateDivider && (
                          <div className="flex justify-center my-1">
                            <span className="px-2.5 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-[10px] font-semibold">
                              {currDay}
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex flex-col ${
                            isMine ? 'items-end' : 'items-start'
                          }`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-2.5 shadow-2xs text-[13px] space-y-2 ${
                              isMine
                                ? 'bg-blue-700 text-white rounded-br-xs'
                                : 'bg-white text-slate-800 border border-slate-200 rounded-bl-xs'
                            }`}
                          >
                            {msg.attachmentUrl && isImg && (
                              <button
                                type="button"
                                onClick={() => setLightboxUrl(resolvedAttachment)}
                                className="block rounded-xl overflow-hidden border border-black/10 hover:opacity-95 transition cursor-zoom-in"
                                title="სქრინშოთის გადიდება"
                              >
                                <img
                                  src={resolvedAttachment}
                                  alt={msg.attachmentName || 'Screenshot'}
                                  className="max-h-60 w-full object-cover bg-slate-100"
                                />
                              </button>
                            )}

                            {msg.attachmentUrl && !isImg && (
                              <a
                                href={resolvedAttachment}
                                target="_blank"
                                rel="noreferrer"
                                className={`flex items-center gap-2 p-2 rounded-xl border text-[11px] font-semibold transition ${
                                  isMine
                                    ? 'bg-blue-800/70 border-blue-500 text-white hover:bg-blue-800'
                                    : 'bg-slate-50 border-slate-200 text-blue-700 hover:bg-blue-50'
                                }`}
                              >
                                <span className="material-symbols-outlined text-[18px] shrink-0">
                                  description
                                </span>
                                <span className="truncate">
                                  {msg.attachmentName || 'მიბმული ფაილი'}
                                </span>
                                {msg.attachmentSize && (
                                  <span className="text-[10px] opacity-75 shrink-0">
                                    ({msg.attachmentSize})
                                  </span>
                                )}
                              </a>
                            )}

                            {msg.content && (
                              <p className="whitespace-pre-wrap break-words leading-relaxed">
                                {msg.content}
                              </p>
                            )}

                            <div
                              className={`flex items-center justify-end gap-1 text-[10px] ${
                                isMine ? 'text-blue-200' : 'text-slate-400'
                              }`}
                            >
                              <span>{formatMessageTime(msg.createdAt)}</span>
                              {isMine && (
                                <span
                                  className="material-symbols-outlined text-[13px]"
                                  title={msg.isRead ? 'წაკითხულია' : 'გაგზავნილია'}
                                >
                                  {msg.isRead ? 'done_all' : 'check'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <div className="p-3.5 bg-white border-t border-slate-200 shrink-0 space-y-2">
                {isMonitoringMode ? (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold text-center">
                    მონიტორინგის რეჟიმში ჩატში შეტყობინების გაგზავნა შეუძლებელია.
                  </div>
                ) : (
                  <>
                    {sendError && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                        {sendError}
                      </div>
                    )}

                    {pendingFile && (
                      <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-blue-50 border border-blue-200">
                        <div className="flex items-center gap-2 min-w-0">
                          {pendingPreviewUrl ? (
                            <img
                              src={pendingPreviewUrl}
                              alt="Preview"
                              className="size-10 rounded-lg object-cover border border-blue-200 shrink-0"
                            />
                          ) : (
                            <span className="material-symbols-outlined text-blue-700 text-[20px] shrink-0">
                              attach_file
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-slate-800 truncate">
                              {pendingFile.name}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {(pendingFile.size / 1024).toFixed(1)} KB • მზადაა გასაგზავნად
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingFile(null)}
                          className="p-1 rounded-md hover:bg-blue-100 text-slate-500 hover:text-rose-600 cursor-pointer"
                          title="მოცილება"
                        >
                          <span className="material-symbols-outlined text-[16px]">close</span>
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleSend} className="flex items-end gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,.pdf,.doc,.docx,.xlsx,.xls,.txt"
                        className="hidden"
                        onChange={(e) => {
                          handleFileSelected(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={sending}
                        title="ფაილის ან სქრინშოთის მიბმა"
                        className="size-[46px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer shrink-0 flex items-center justify-center disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-[21px]">
                          add_photo_alternate
                        </span>
                      </button>

                      <textarea
                        ref={textareaRef}
                        rows={1}
                        value={messageText}
                        onChange={(e) => handleTextChange(e.target.value)}
                        onPaste={handlePaste}
                        onKeyDown={handleKeyDown}
                        disabled={sending}
                        placeholder="მიწერეთ ან ჩასვით სქრინშოთი (Ctrl+V)..."
                        className="flex-1 min-h-[64px] sm:min-h-[46px] max-h-[132px] resize-none overflow-hidden rounded-xl border border-slate-300 bg-slate-50 focus:bg-white px-3.5 py-3 text-[13px] leading-[20px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 transition-colors"
                      />

                      <button
                        type="submit"
                        disabled={sending || (!messageText.trim() && !pendingFile)}
                        title="გაგზავნა"
                        className="size-[46px] rounded-xl bg-blue-700 hover:bg-blue-800 text-white transition shadow-xs cursor-pointer shrink-0 flex items-center justify-center disabled:opacity-50"
                      >
                        <span
                          className={`material-symbols-outlined text-[21px] ${
                            sending ? 'animate-spin' : ''
                          }`}
                        >
                          {sending ? 'sync' : 'send'}
                        </span>
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Circular Button at Bottom-Right */}
      <button
        type="button"
        onClick={toggleChat}
        aria-label="თანამშრომელთა ჩატის გახსნა"
        title={
          isAnalystMonitoring
            ? 'ანალიტიკოსის ჩატი (მონიტორინგის რეჟიმი)'
            : isAnalyst
            ? 'თანამშრომლებთან ჩატი'
            : 'ანალიტიკოსთან ჩატი'
        }
        className="fixed bottom-5 right-5 z-[65] size-14 rounded-full bg-gradient-to-br from-blue-700 to-slate-900 hover:from-blue-600 hover:to-slate-800 text-white shadow-2xl border-2 border-white flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer"
      >
        <span className="material-symbols-outlined text-[25px]">
          {isOpen ? 'close' : 'chat'}
        </span>

        <span
          className={`absolute bottom-0.5 right-0.5 size-3.5 rounded-full border-2 border-white ${
            wsConnected ? 'bg-emerald-500' : 'bg-amber-400'
          }`}
        />

        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-extrabold border-2 border-white flex items-center justify-center shadow-sm animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Lightbox Overlay for Screenshots */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[120] bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl max-h-[85vh] flex flex-col items-center gap-3"
          >
            <img
              src={lightboxUrl}
              alt="Screenshot Full View"
              className="max-h-[75vh] max-w-full rounded-xl shadow-2xl border border-slate-700 object-contain bg-white"
            />
            <div className="flex items-center gap-3">
              <a
                href={lightboxUrl}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                <span>ახალ ფანჯარაში გახსნა</span>
              </a>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
              >
                დახურვა
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function formatLastMessagePreview(
  lastMessage:
    | {
        content?: string | null;
        hasAttachment?: boolean;
        attachmentName?: string | null;
      }
    | null
    | undefined,
  fallbackText: string,
): string {
  if (!lastMessage) return fallbackText;
  if (lastMessage.content && lastMessage.content.trim()) {
    return lastMessage.content;
  }
  if (lastMessage.hasAttachment) {
    return `📷 ${lastMessage.attachmentName || 'მიბმული ფაილი'}`;
  }
  return fallbackText;
}

function ThreadRow({
  thread,
  myUserId,
  onSelect,
}: {
  thread: StaffChatThread;
  myUserId?: string;
  onSelect: () => void;
}) {
  const preview = formatLastMessagePreview(thread.lastMessage, 'მიმოწერა');
  const sentByMe = thread.lastMessage?.senderId === myUserId;

  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full text-left p-3 rounded-xl bg-white hover:bg-blue-50/70 border border-slate-200 hover:border-blue-300 transition flex items-center justify-between gap-3 shadow-2xs cursor-pointer"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="size-9 rounded-lg bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center shrink-0 mt-0.5">
          <span className="material-symbols-outlined text-[18px]">forum</span>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-[13px] font-bold text-slate-900 truncate">
              {thread.title}
            </p>
            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold shrink-0">
              {thread.messageCount}
            </span>
          </div>
          <p className="text-xs text-slate-500 truncate mt-0.5">
            {sentByMe ? 'თქვენ: ' : ''}
            {preview}
          </p>
        </div>
      </div>

      <div className="flex flex-col items-end gap-1 shrink-0">
        <span className="text-[10px] text-slate-400 font-mono">
          {formatShortDate(thread.updatedAt)} • {formatMessageTime(thread.updatedAt)}
        </span>
        {thread.unreadCount > 0 ? (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {thread.unreadCount}
          </span>
        ) : (
          <span className="material-symbols-outlined text-[16px] text-slate-300">
            chevron_right
          </span>
        )}
      </div>
    </button>
  );
}

function ContactRow({
  contact,
  showRoleBadge = false,
  onSelect,
}: {
  contact: StaffChatContact;
  showRoleBadge?: boolean;
  onSelect: () => void;
}) {
  const previewText = formatLastMessagePreview(contact.lastMessage, contact.email);

  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full text-left p-3 rounded-xl bg-white hover:bg-blue-50/70 border border-slate-200 hover:border-blue-300 transition flex items-center justify-between gap-3 shadow-2xs cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative size-10 rounded-full bg-blue-50 text-blue-800 border border-blue-200 flex items-center justify-center font-bold text-[13px] shrink-0">
          {contact.fullName.slice(0, 2).toUpperCase()}
          <span
            className={`absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-white ${
              contact.isOnline ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
          />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-[13px] font-bold text-slate-900 truncate">
              {contact.fullName}
            </p>
            {showRoleBadge && (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold shrink-0">
                {contact.roleLabelKa}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 truncate mt-0.5">{previewText}</p>
        </div>
      </div>

      <div className="flex flex-col items-end gap-1 shrink-0">
        {contact.lastMessage && (
          <span className="text-[10px] text-slate-400 font-mono">
            {formatMessageTime(contact.lastMessage.createdAt)}
          </span>
        )}
        {contact.unreadCount > 0 ? (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
            {contact.unreadCount}
          </span>
        ) : (
          <span className="material-symbols-outlined text-[16px] text-slate-300">
            chevron_right
          </span>
        )}
      </div>
    </button>
  );
}
