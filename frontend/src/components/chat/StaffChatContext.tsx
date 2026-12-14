'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname } from 'next/navigation';
import { authService, AuthUser } from '@/services';
import {
  chatService,
  getChatWebSocketUrl,
  StaffChatContact,
  StaffChatMessage,
  StaffChatRoleGroup,
  StaffChatThread,
  StaffUnreadChatNotification,
} from '@/services/chatService';
import {
  isSingleRolePortalMode,
  resolveBrowserPortalMode,
} from '@/services/portalMode';

const STAFF_CHAT_ROLES = new Set([
  'ANALYST',
  'HR',
  'LEGAL',
  'OPERATOR',
  'FIELD_OFFICER',
  'ACCOUNTANT',
  'CONTENT_MANAGER',
  'ADMIN',
]);

interface StaffChatContextValue {
  enabled: boolean;
  currentUser: AuthUser | null;
  isAnalyst: boolean;
  isMonitoringMode: boolean;
  isAnalystMonitoring: boolean;
  monitoredTargetUser: AuthUser | null;
  wsConnected: boolean;
  contacts: StaffChatContact[];
  roleGroups: StaffChatRoleGroup[];
  conversations: StaffChatContact[];
  onlineUserIds: string[];
  typingPeerIds: Record<string, boolean>;
  unreadCount: number;
  unreadItems: StaffUnreadChatNotification[];
  isOpen: boolean;
  activePeerId: string | null;
  activePeerThreads: StaffChatThread[];
  activeThreadId: string | null;
  activeThreadTitle: string;
  activeMessages: StaffChatMessage[];
  loadingContacts: boolean;
  loadingThreads: boolean;
  loadingMessages: boolean;
  setIsOpen: (open: boolean) => void;
  toggleChat: () => void;
  openChatWithPeer: (peerId: string, threadId?: string | null) => Promise<void>;
  selectPeer: (peerId: string | null) => Promise<void>;
  selectThread: (peerId: string, threadId: string, title?: string) => Promise<void>;
  startNewThread: (peerId?: string) => void;
  closeThread: () => Promise<void>;
  refreshChatData: () => Promise<void>;
  sendMessage: (payload: {
    recipientId: string;
    threadId?: string;
    threadTitle?: string;
    content?: string;
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentMimeType?: string;
    attachmentSize?: string;
  }) => Promise<StaffChatMessage>;
  sendTyping: (recipientId: string, isTyping: boolean) => void;
}

function generateClientThreadId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `thr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function deriveClientThreadTitle(msg: StaffChatMessage): string {
  if (msg.threadTitle && msg.threadTitle.trim()) return msg.threadTitle.trim();
  if (msg.content && msg.content.trim()) {
    const clean = msg.content.trim().replace(/\s+/g, ' ');
    return clean.length > 44 ? `${clean.slice(0, 44)}...` : clean;
  }
  if (msg.attachmentUrl) return `📷 ${msg.attachmentName || 'მიბმული ფაილი'}`;
  return 'ახალი მიმოწერა';
}

function upsertThreadListFromMessage(
  prev: StaffChatThread[],
  msg: StaffChatMessage,
  myUserId: string,
  viewingThisThread: boolean,
): StaffChatThread[] {
  const thrId = msg.threadId || 'legacy';
  const lastMsg = {
    id: msg.id,
    senderId: msg.senderId,
    content: msg.content,
    hasAttachment: Boolean(msg.attachmentUrl),
    attachmentName: msg.attachmentName || null,
    createdAt: msg.createdAt,
  };
  const isIncomingUnread = msg.recipientId === myUserId && !viewingThisThread;
  const existing = prev.find((t) => t.threadId === thrId);

  let updated: StaffChatThread[];
  if (existing) {
    updated = prev.map((t) =>
      t.threadId === thrId
        ? {
            ...t,
            title: msg.threadTitle?.trim() || t.title,
            messageCount: t.messageCount + 1,
            unreadCount: isIncomingUnread ? t.unreadCount + 1 : 0,
            updatedAt: msg.createdAt,
            lastMessage: lastMsg,
          }
        : t,
    );
  } else {
    updated = [
      {
        threadId: thrId,
        title: deriveClientThreadTitle(msg),
        messageCount: 1,
        unreadCount: isIncomingUnread ? 1 : 0,
        createdAt: msg.createdAt,
        updatedAt: msg.createdAt,
        lastMessage: lastMsg,
      },
      ...prev,
    ];
  }

  return [...updated].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
}

const StaffChatContext = createContext<StaffChatContextValue | null>(null);

export function useStaffChat() {
  const ctx = useContext(StaffChatContext);
  if (!ctx) {
    throw new Error('useStaffChat must be used inside StaffChatProvider');
  }
  return ctx;
}

function isChatRouteAllowed(pathname: string, user: AuthUser | null): boolean {
  if (!user || !STAFF_CHAT_ROLES.has(user.role) || user.mustChangePassword) {
    return false;
  }
  const clean = (pathname || '/').split('?')[0] || '/';
  if (
    clean === '/login' ||
    clean === '/register' ||
    clean === '/portal-login' ||
    clean === '/coming-soon' ||
    clean === '/about' ||
    clean === '/contact'
  ) {
    return false;
  }
  const mode = resolveBrowserPortalMode();
  if (mode === 'coming-soon') {
    return false;
  }
  if (isSingleRolePortalMode(mode) && clean === '/') {
    return false;
  }
  if (clean === '/' || clean === '/dashboard' || clean === '/profile') {
    return false;
  }
  return true;
}

export function StaffChatProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/';

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isMonitoringMode, setIsMonitoringMode] = useState(false);
  const [isAnalystMonitoring, setIsAnalystMonitoring] = useState(false);
  const [monitoredTargetUser, setMonitoredTargetUser] = useState<AuthUser | null>(null);

  const [wsConnected, setWsConnected] = useState(false);
  const [contacts, setContacts] = useState<StaffChatContact[]>([]);
  const [roleGroups, setRoleGroups] = useState<StaffChatRoleGroup[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [typingPeerIds, setTypingPeerIds] = useState<Record<string, boolean>>({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadItems, setUnreadItems] = useState<StaffUnreadChatNotification[]>([]);

  const [isOpen, setIsOpen] = useState(false);
  const [activePeerId, setActivePeerId] = useState<string | null>(null);
  const [activePeerThreads, setActivePeerThreads] = useState<StaffChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [activeThreadTitle, setActiveThreadTitle] = useState<string>('');
  const [activeMessages, setActiveMessages] = useState<StaffChatMessage[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const typingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const isOpenRef = useRef(isOpen);
  const activePeerIdRef = useRef(activePeerId);
  const activeThreadIdRef = useRef(activeThreadId);
  const userRef = useRef(currentUser);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    activePeerIdRef.current = activePeerId;
  }, [activePeerId]);

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

  useEffect(() => {
    userRef.current = currentUser;
  }, [currentUser]);

  const syncAuth = useCallback(() => {
    if (typeof window === 'undefined') return;
    const imp = authService.getImpersonationInfo();
    const chatAuth = authService.getAnalystChatAuth();
    setToken(chatAuth.token);
    setCurrentUser(chatAuth.user);
    setMonitoredTargetUser(chatAuth.monitoredUser);
    setIsAnalystMonitoring(chatAuth.isAnalystMonitoring);
    setIsMonitoringMode(Boolean(imp?.isImpersonating && !chatAuth.isAnalystMonitoring));
  }, []);

  useEffect(() => {
    syncAuth();
    window.addEventListener('storage', syncAuth);
    window.addEventListener('impersonation-changed', syncAuth);
    return () => {
      window.removeEventListener('storage', syncAuth);
      window.removeEventListener('impersonation-changed', syncAuth);
    };
  }, [pathname, syncAuth]);

  const enabled = useMemo(
    () => Boolean(token && isChatRouteAllowed(pathname, currentUser)),
    [token, pathname, currentUser],
  );

  const refreshChatData = useCallback(async () => {
    if (!enabled) return;
    setLoadingContacts(true);
    try {
      const [contactsRes, unreadRes] = await Promise.all([
        chatService.getContacts(),
        chatService.getUnreadNotifications(),
      ]);
      setContacts(contactsRes.contacts || []);
      setRoleGroups(contactsRes.roleGroups || []);
      setUnreadCount(unreadRes.unreadCount || 0);
      setUnreadItems(unreadRes.items || []);
    } catch (err) {
      console.warn('Chat sync error:', err);
    } finally {
      setLoadingContacts(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setContacts([]);
      setRoleGroups([]);
      setUnreadCount(0);
      setUnreadItems([]);
      setActivePeerThreads([]);
      setActiveThreadId(null);
      setActiveThreadTitle('');
      setActiveMessages([]);
      setActivePeerId(null);
      setIsOpen(false);
      return;
    }
    refreshChatData();
  }, [enabled, refreshChatData]);

  const applyOnlinePresence = useCallback((ids: string[]) => {
    setOnlineUserIds(ids);
    const idSet = new Set(ids);
    setContacts((prev) => prev.map((c) => ({ ...c, isOnline: idSet.has(c.id) })));
  }, []);

  const markPeerReadSilently = useCallback(
    async (peerId: string, threadId?: string | null) => {
      const imp = authService.getImpersonationInfo();
      const chatAuth = authService.getAnalystChatAuth();
      if (imp.isImpersonating && !chatAuth.isAnalystMonitoring) return;

      const cleanThread = threadId || undefined;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'chat:mark_read',
            peerId,
            ...(cleanThread ? { threadId: cleanThread } : {}),
          }),
        );
      } else {
        try {
          await chatService.markConversationRead(peerId, cleanThread);
        } catch {
          // ignore transient error
        }
      }

      if (cleanThread) {
        setActivePeerThreads((prev) =>
          prev.map((t) =>
            t.threadId === cleanThread ? { ...t, unreadCount: 0 } : t,
          ),
        );
      }

      let remainingForPeer = 0;
      setUnreadItems((prev) => {
        const remaining = prev.filter((item) => {
          if (item.senderId !== peerId) return true;
          if (!cleanThread) return false;
          return (item.threadId || 'legacy') !== cleanThread;
        });
        remainingForPeer = remaining.filter((i) => i.senderId === peerId).length;
        const removedCount = prev.length - remaining.length;
        if (removedCount > 0) {
          setUnreadCount((cnt) => Math.max(0, cnt - removedCount));
        }
        return remaining;
      });

      setContacts((prev) =>
        prev.map((c) =>
          c.id === peerId
            ? { ...c, unreadCount: cleanThread ? remainingForPeer : 0 }
            : c,
        ),
      );
    },
    [],
  );

  useEffect(() => {
    if (!enabled || !token || isMonitoringMode) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      try {
        const ws = new WebSocket(getChatWebSocketUrl(token));
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          setWsConnected(true);
          if (pingTimerRef.current) clearInterval(pingTimerRef.current);
          pingTimerRef.current = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (ev) => {
          try {
            const event = JSON.parse(String(ev.data || '{}'));
            if (event.type === 'chat:connected' || event.type === 'chat:presence') {
              const ids: string[] = Array.isArray(event.data?.onlineUserIds)
                ? event.data.onlineUserIds
                : [];
              applyOnlinePresence(ids);
              return;
            }

            if (event.type === 'chat:typing') {
              const sId = event.data?.senderId;
              const isTyping = Boolean(event.data?.isTyping);
              if (!sId) return;
              setTypingPeerIds((prev) => ({ ...prev, [sId]: isTyping }));
              if (typingTimersRef.current[sId]) clearTimeout(typingTimersRef.current[sId]);
              if (isTyping) {
                typingTimersRef.current[sId] = setTimeout(() => {
                  setTypingPeerIds((prev) => ({ ...prev, [sId]: false }));
                }, 3200);
              }
              return;
            }

            if (event.type === 'chat:message') {
              const msg: StaffChatMessage = event.data;
              const me = userRef.current;
              if (!msg || !me) return;

              const peerId = msg.senderId === me.id ? msg.recipientId : msg.senderId;
              const msgThreadId = msg.threadId || 'legacy';
              const isIncoming = msg.recipientId === me.id;
              const viewingThisPeer =
                isOpenRef.current && activePeerIdRef.current === peerId;
              const viewingThisThread =
                viewingThisPeer && activeThreadIdRef.current === msgThreadId;

              if (activePeerIdRef.current === peerId) {
                setActivePeerThreads((prev) =>
                  upsertThreadListFromMessage(prev, msg, me.id, viewingThisThread),
                );
                if (activeThreadIdRef.current === msgThreadId) {
                  setActiveMessages((prev) =>
                    prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
                  );
                }
              }

              setContacts((prev) => {
                const exists = prev.some((c) => c.id === peerId);
                const nextLast = {
                  id: msg.id,
                  senderId: msg.senderId,
                  content: msg.content,
                  hasAttachment: Boolean(msg.attachmentUrl),
                  attachmentName: msg.attachmentName,
                  createdAt: msg.createdAt,
                };
                if (!exists) {
                  refreshChatData();
                  return prev;
                }
                return prev.map((c) => {
                  if (c.id !== peerId) return c;
                  return {
                    ...c,
                    lastMessage: nextLast,
                    unreadCount:
                      isIncoming && !viewingThisThread ? c.unreadCount + 1 : c.unreadCount,
                  };
                });
              });

              if (isIncoming) {
                if (viewingThisThread) {
                  markPeerReadSilently(peerId, msgThreadId);
                } else {
                  setUnreadCount((cnt) => cnt + 1);
                  setUnreadItems((prev) => {
                    if (prev.some((i) => i.id === msg.id)) return prev;
                    return [
                      {
                        id: msg.id,
                        threadId: msgThreadId,
                        threadTitle: msg.threadTitle || null,
                        senderId: msg.senderId,
                        senderName: msg.senderName,
                        senderRole: msg.senderRole,
                        senderRoleLabel: msg.senderRoleLabel,
                        content: msg.content,
                        attachmentUrl: msg.attachmentUrl,
                        attachmentName: msg.attachmentName,
                        createdAt: msg.createdAt,
                      },
                      ...prev.slice(0, 29),
                    ];
                  });
                }
              }
              return;
            }

            if (event.type === 'chat:read') {
              const { readerId, peerId, threadId: readThreadId, readAt } = event.data || {};
              const me = userRef.current;
              if (!me || !readerId || !peerId) return;

              if (readerId === me.id) {
                if (readThreadId) {
                  setActivePeerThreads((prev) =>
                    prev.map((t) =>
                      t.threadId === readThreadId ? { ...t, unreadCount: 0 } : t,
                    ),
                  );
                }
                setUnreadItems((prev) => {
                  const next = prev.filter((item) => {
                    if (item.senderId !== peerId) return true;
                    if (!readThreadId) return false;
                    return (item.threadId || 'legacy') !== readThreadId;
                  });
                  const remainingPeerCount = next.filter((i) => i.senderId === peerId).length;
                  setContacts((cPrev) =>
                    cPrev.map((c) =>
                      c.id === peerId ? { ...c, unreadCount: remainingPeerCount } : c,
                    ),
                  );
                  setUnreadCount(next.length);
                  return next;
                });
              } else if (activePeerIdRef.current === readerId) {
                setActiveMessages((prev) =>
                  prev.map((m) =>
                    m.senderId === me.id &&
                    !m.isRead &&
                    (!readThreadId || (m.threadId || 'legacy') === readThreadId)
                      ? { ...m, isRead: true, readAt: readAt || new Date().toISOString() }
                      : m,
                  ),
                );
              }
            }
          } catch {
            // ignore non-json frames
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (pingTimerRef.current) {
            clearInterval(pingTimerRef.current);
            pingTimerRef.current = null;
          }
          if (!cancelled) {
            const delay = Math.min(15000, 1200 * Math.pow(1.6, attempt));
            attempt += 1;
            reconnectTimerRef.current = setTimeout(connect, delay);
          }
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        // retry cleanly
      }
    };

    connect();

    return () => {
      cancelled = true;
      setWsConnected(false);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) clearInterval(pingTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [enabled, token, isMonitoringMode, applyOnlinePresence, markPeerReadSilently, refreshChatData]);

  const selectPeer = useCallback(async (peerId: string | null) => {
    setActivePeerId(peerId);
    setActiveThreadId(null);
    setActiveThreadTitle('');
    setActiveMessages([]);
    if (!peerId) {
      setActivePeerThreads([]);
      return;
    }
    setLoadingThreads(true);
    try {
      const res = await chatService.getThreads(peerId);
      setActivePeerThreads(res.threads || []);
    } catch (err) {
      console.warn('Failed to fetch peer threads:', err);
      setActivePeerThreads([]);
    } finally {
      setLoadingThreads(false);
    }
  }, []);

  const selectThread = useCallback(
    async (peerId: string, threadId: string, title?: string) => {
      setActivePeerId(peerId);
      setActiveThreadId(threadId);
      setActiveThreadTitle(title || '');
      setLoadingMessages(true);
      try {
        const res = await chatService.getMessages(peerId, threadId);
        setActiveMessages(res.messages || []);
        if (!title && res.threadTitle) {
          setActiveThreadTitle(res.threadTitle);
        }
        await markPeerReadSilently(peerId, threadId);
      } catch (err) {
        console.warn('Failed to fetch thread messages:', err);
      } finally {
        setLoadingMessages(false);
      }
    },
    [markPeerReadSilently],
  );

  const startNewThread = useCallback((peerId?: string) => {
    if (peerId) {
      setActivePeerId(peerId);
    }
    setActiveThreadId(generateClientThreadId());
    setActiveThreadTitle('');
    setActiveMessages([]);
  }, []);

  const closeThread = useCallback(async () => {
    setActiveThreadId(null);
    setActiveThreadTitle('');
    setActiveMessages([]);
    const peerId = activePeerIdRef.current;
    if (!peerId) return;
    setLoadingThreads(true);
    try {
      const res = await chatService.getThreads(peerId);
      setActivePeerThreads(res.threads || []);
    } catch {
      // ignore
    } finally {
      setLoadingThreads(false);
    }
  }, []);

  const openChatWithPeer = useCallback(
    async (peerId: string, threadId?: string | null) => {
      setIsOpen(true);
      if (threadId) {
        chatService
          .getThreads(peerId)
          .then((res) => setActivePeerThreads(res.threads || []))
          .catch(() => {});
        await selectThread(peerId, threadId);
        return;
      }
      await selectPeer(peerId);
    },
    [selectPeer, selectThread],
  );

  const toggleChat = useCallback(() => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        refreshChatData();
        if (activePeerIdRef.current && activeThreadIdRef.current) {
          markPeerReadSilently(activePeerIdRef.current, activeThreadIdRef.current);
        }
      }
      return next;
    });
  }, [refreshChatData, markPeerReadSilently]);

  const sendMessage = useCallback(
    async (payload: {
      recipientId: string;
      threadId?: string;
      threadTitle?: string;
      content?: string;
      attachmentUrl?: string;
      attachmentName?: string;
      attachmentMimeType?: string;
      attachmentSize?: string;
    }) => {
      const created = await chatService.sendMessage(payload);
      const createdThreadId = created.threadId || 'legacy';
      setActiveThreadId(createdThreadId);
      if (created.threadTitle) {
        setActiveThreadTitle(created.threadTitle);
      }
      setActiveMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
      const me = userRef.current;
      if (me) {
        setActivePeerThreads((prev) =>
          upsertThreadListFromMessage(prev, created, me.id, true),
        );
      }
      setContacts((prev) =>
        prev.map((c) =>
          c.id === payload.recipientId
            ? {
                ...c,
                lastMessage: {
                  id: created.id,
                  senderId: created.senderId,
                  content: created.content,
                  hasAttachment: Boolean(created.attachmentUrl),
                  attachmentName: created.attachmentName,
                  createdAt: created.createdAt,
                },
              }
            : c,
        ),
      );
      return created;
    },
    [],
  );

  const sendTyping = useCallback((recipientId: string, isTyping: boolean) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN && recipientId) {
      ws.send(JSON.stringify({ type: 'chat:typing', recipientId, isTyping }));
    }
  }, []);

  const conversations = useMemo(
    () =>
      contacts
        .filter((c) => c.lastMessage !== null || c.unreadCount > 0)
        .sort((a, b) => {
          const ta = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
          const tb = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
          return tb - ta;
        }),
    [contacts],
  );

  const value = useMemo<StaffChatContextValue>(
    () => ({
      enabled,
      currentUser,
      isAnalyst: currentUser?.role === 'ANALYST',
      isMonitoringMode,
      isAnalystMonitoring,
      monitoredTargetUser,
      wsConnected,
      contacts,
      roleGroups,
      conversations,
      onlineUserIds,
      typingPeerIds,
      unreadCount,
      unreadItems,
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
      openChatWithPeer,
      selectPeer,
      selectThread,
      startNewThread,
      closeThread,
      refreshChatData,
      sendMessage,
      sendTyping,
    }),
    [
      enabled,
      currentUser,
      isMonitoringMode,
      isAnalystMonitoring,
      monitoredTargetUser,
      wsConnected,
      contacts,
      roleGroups,
      conversations,
      onlineUserIds,
      typingPeerIds,
      unreadCount,
      unreadItems,
      isOpen,
      activePeerId,
      activePeerThreads,
      activeThreadId,
      activeThreadTitle,
      activeMessages,
      loadingContacts,
      loadingThreads,
      loadingMessages,
      toggleChat,
      openChatWithPeer,
      selectPeer,
      selectThread,
      startNewThread,
      closeThread,
      refreshChatData,
      sendMessage,
      sendTyping,
    ],
  );

  return <StaffChatContext.Provider value={value}>{children}</StaffChatContext.Provider>;
}
