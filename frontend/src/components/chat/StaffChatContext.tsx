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
  activeMessages: StaffChatMessage[];
  loadingContacts: boolean;
  loadingMessages: boolean;
  setIsOpen: (open: boolean) => void;
  toggleChat: () => void;
  openChatWithPeer: (peerId: string) => Promise<void>;
  selectPeer: (peerId: string | null) => Promise<void>;
  refreshChatData: () => Promise<void>;
  sendMessage: (payload: {
    recipientId: string;
    content?: string;
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentMimeType?: string;
    attachmentSize?: string;
  }) => Promise<StaffChatMessage>;
  sendTyping: (recipientId: string, isTyping: boolean) => void;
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
    clean === '/about' ||
    clean === '/contact'
  ) {
    return false;
  }
  const mode = resolveBrowserPortalMode();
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
  const [activeMessages, setActiveMessages] = useState<StaffChatMessage[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const typingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const isOpenRef = useRef(isOpen);
  const activePeerIdRef = useRef(activePeerId);
  const userRef = useRef(currentUser);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    activePeerIdRef.current = activePeerId;
  }, [activePeerId]);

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

  const markPeerReadSilently = useCallback(async (peerId: string) => {
    const imp = authService.getImpersonationInfo();
    const chatAuth = authService.getAnalystChatAuth();
    if (imp.isImpersonating && !chatAuth.isAnalystMonitoring) return;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'chat:mark_read', peerId }));
    } else {
      try {
        await chatService.markConversationRead(peerId);
      } catch {
        // ignore transient error
      }
    }

    setContacts((prev) =>
      prev.map((c) => (c.id === peerId ? { ...c, unreadCount: 0 } : c)),
    );
    setUnreadItems((prev) => {
      const remaining = prev.filter((item) => item.senderId !== peerId);
      const removedCount = prev.length - remaining.length;
      if (removedCount > 0) {
        setUnreadCount((cnt) => Math.max(0, cnt - removedCount));
      }
      return remaining;
    });
  }, []);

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
              const isIncoming = msg.recipientId === me.id;
              const viewingThisPeer =
                isOpenRef.current && activePeerIdRef.current === peerId;

              if (activePeerIdRef.current === peerId) {
                setActiveMessages((prev) =>
                  prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
                );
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
                      isIncoming && !viewingThisPeer ? c.unreadCount + 1 : 0,
                  };
                });
              });

              if (isIncoming) {
                if (viewingThisPeer) {
                  markPeerReadSilently(peerId);
                } else {
                  setUnreadCount((cnt) => cnt + 1);
                  setUnreadItems((prev) => {
                    if (prev.some((i) => i.id === msg.id)) return prev;
                    return [
                      {
                        id: msg.id,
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
              const { readerId, peerId, readAt } = event.data || {};
              const me = userRef.current;
              if (!me || !readerId || !peerId) return;

              if (readerId === me.id) {
                setContacts((prev) =>
                  prev.map((c) => (c.id === peerId ? { ...c, unreadCount: 0 } : c)),
                );
                setUnreadItems((prev) => {
                  const next = prev.filter((item) => item.senderId !== peerId);
                  setUnreadCount(next.length);
                  return next;
                });
              } else if (activePeerIdRef.current === readerId) {
                setActiveMessages((prev) =>
                  prev.map((m) =>
                    m.senderId === me.id && !m.isRead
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

  const selectPeer = useCallback(
    async (peerId: string | null) => {
      setActivePeerId(peerId);
      if (!peerId) {
        setActiveMessages([]);
        return;
      }
      setLoadingMessages(true);
      try {
        const res = await chatService.getMessages(peerId);
        setActiveMessages(res.messages || []);
        await markPeerReadSilently(peerId);
      } catch (err) {
        console.warn('Failed to fetch chat history:', err);
      } finally {
        setLoadingMessages(false);
      }
    },
    [markPeerReadSilently],
  );

  const openChatWithPeer = useCallback(
    async (peerId: string) => {
      setIsOpen(true);
      await selectPeer(peerId);
    },
    [selectPeer],
  );

  const toggleChat = useCallback(() => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        refreshChatData();
        if (activePeerIdRef.current) {
          markPeerReadSilently(activePeerIdRef.current);
        }
      }
      return next;
    });
  }, [refreshChatData, markPeerReadSilently]);

  const sendMessage = useCallback(
    async (payload: {
      recipientId: string;
      content?: string;
      attachmentUrl?: string;
      attachmentName?: string;
      attachmentMimeType?: string;
      attachmentSize?: string;
    }) => {
      const created = await chatService.sendMessage(payload);
      setActiveMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created],
      );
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
      activeMessages,
      loadingContacts,
      loadingMessages,
      setIsOpen,
      toggleChat,
      openChatWithPeer,
      selectPeer,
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
      activeMessages,
      loadingContacts,
      loadingMessages,
      toggleChat,
      openChatWithPeer,
      selectPeer,
      refreshChatData,
      sendMessage,
      sendTyping,
    ],
  );

  return <StaffChatContext.Provider value={value}>{children}</StaffChatContext.Provider>;
}
