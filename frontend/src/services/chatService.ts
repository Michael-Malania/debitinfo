import {
  apiFetch,
  assertNotMonitoringWrite,
  BASE_URL,
} from './apiClient';
import { authService } from './index';

export interface StaffChatContactLastMessage {
  id: string;
  senderId: string;
  content: string;
  hasAttachment: boolean;
  attachmentName: string | null;
  createdAt: string;
}

export interface StaffChatContact {
  id: string;
  email: string;
  role: string;
  roleLabelKa: string;
  fullName: string;
  department: string;
  isOnline: boolean;
  unreadCount: number;
  lastMessage: StaffChatContactLastMessage | null;
}

export interface StaffChatRoleGroup {
  role: string;
  labelKa: string;
  count: number;
  unreadCount: number;
}

export interface StaffChatContactsResponse {
  isAnalyst: boolean;
  roleGroups: StaffChatRoleGroup[];
  contacts: StaffChatContact[];
}

export interface StaffChatMessage {
  id: string;
  threadId: string;
  threadTitle?: string | null;
  senderId: string;
  senderName: string;
  senderRole: string;
  senderRoleLabel: string;
  recipientId: string;
  recipientName: string;
  recipientRole: string;
  recipientRoleLabel: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  attachmentSize: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface StaffChatThread {
  threadId: string;
  title: string;
  messageCount: number;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
  lastMessage: StaffChatContactLastMessage | null;
}

export interface StaffChatThreadsResponse {
  peer: {
    id: string;
    email: string;
    role: string;
    roleLabelKa: string;
    fullName: string;
    isOnline: boolean;
  };
  threads: StaffChatThread[];
}

export interface StaffChatMessagesResponse {
  peer: {
    id: string;
    email: string;
    role: string;
    roleLabelKa: string;
    fullName: string;
    isOnline: boolean;
  };
  threadId?: string | null;
  threadTitle?: string | null;
  messages: StaffChatMessage[];
}

export interface StaffUnreadChatNotification {
  id: string;
  threadId?: string | null;
  threadTitle?: string | null;
  senderId: string;
  senderName: string;
  senderRole: string;
  senderRoleLabel: string;
  content: string;
  attachmentUrl: string | null;
  attachmentName: string | null;
  createdAt: string;
}

export interface UploadedChatAttachment {
  attachmentUrl: string;
  attachmentName: string;
  attachmentMimeType: string;
  attachmentSize: string;
}

export function resolveChatMediaUrl(fileUrl?: string | null): string {
  if (!fileUrl) return '';
  if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
    return fileUrl;
  }
  return `${BASE_URL}${fileUrl.startsWith('/') ? '' : '/'}${fileUrl}`;
}

export function getChatWebSocketUrl(token: string): string {
  const cleanBase = BASE_URL.replace(/\/+$/, '');
  const wsBase = cleanBase.startsWith('https://')
    ? `wss://${cleanBase.slice('https://'.length)}`
    : cleanBase.startsWith('http://')
    ? `ws://${cleanBase.slice('http://'.length)}`
    : cleanBase;
  return `${wsBase}/ws/chat?token=${encodeURIComponent(token)}`;
}

async function tryRefreshAnalystMonitoringToken(
  refreshToken: string | null,
): Promise<string | null> {
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({ refreshToken }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) return null;
    const payload = json?.data ?? json;
    const nextTokens = payload?.tokens;
    if (nextTokens?.accessToken) {
      authService.updateAnalystMonitoringChatTokens(nextTokens);
      return nextTokens.accessToken;
    }
    return null;
  } catch {
    return null;
  }
}

async function chatFetch<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const chatAuth = authService.getAnalystChatAuth();
  if (!chatAuth.isAnalystMonitoring) {
    return apiFetch<T>(endpoint, options);
  }

  const runRequest = async (accessToken: string | null) => {
    const method = (options?.method || 'GET').toUpperCase();
    const hasBody = options?.body !== undefined && options?.body !== null;
    const finalBody =
      ['POST', 'PUT', 'PATCH'].includes(method) && !hasBody ? JSON.stringify({}) : options?.body;

    const res = await fetch(`${BASE_URL}${endpoint}`, {
      ...options,
      method,
      credentials: 'omit',
      body: finalBody,
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...((options?.headers as Record<string, string>) || {}),
      },
    });

    const json = await res.json().catch(() => null);
    return { res, json };
  };

  let { res, json } = await runRequest(chatAuth.token);
  if (res.status === 401 && chatAuth.refreshToken) {
    const freshToken = await tryRefreshAnalystMonitoringToken(chatAuth.refreshToken);
    if (freshToken) {
      const retry = await runRequest(freshToken);
      res = retry.res;
      json = retry.json;
    }
  }

  if (!res.ok) {
    const message = json?.message || json?.error || `API error: ${res.status} ${res.statusText}`;
    throw new Error(Array.isArray(message) ? message.join(', ') : message);
  }

  if (json && typeof json === 'object' && 'data' in json && 'success' in json) {
    return json.data as T;
  }
  return json as T;
}

export const chatService = {
  async getContacts(): Promise<StaffChatContactsResponse> {
    return chatFetch<StaffChatContactsResponse>('/api/v1/chat/contacts');
  },

  async getConversations(): Promise<StaffChatContact[]> {
    return chatFetch<StaffChatContact[]>('/api/v1/chat/conversations');
  },

  async getThreads(peerId: string): Promise<StaffChatThreadsResponse> {
    return chatFetch<StaffChatThreadsResponse>(
      `/api/v1/chat/threads/${encodeURIComponent(peerId)}`,
    );
  },

  async getMessages(
    peerId: string,
    threadId?: string | null,
  ): Promise<StaffChatMessagesResponse> {
    const query = threadId
      ? `?threadId=${encodeURIComponent(threadId)}`
      : '';
    return chatFetch<StaffChatMessagesResponse>(
      `/api/v1/chat/messages/${encodeURIComponent(peerId)}${query}`,
    );
  },

  async uploadAttachment(file: File): Promise<UploadedChatAttachment> {
    const chatAuth = authService.getAnalystChatAuth();
    if (!chatAuth.isAnalystMonitoring) {
      assertNotMonitoringWrite('POST', '/api/v1/chat/upload');
    }

    const doUpload = async (accessToken: string | null) => {
      const formData = new FormData();
      formData.append('file', file, file.name || `screenshot_${Date.now()}.png`);
      return fetch(`${BASE_URL}/api/v1/chat/upload`, {
        method: 'POST',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        credentials: chatAuth.isAnalystMonitoring ? 'omit' : 'include',
        body: formData,
      });
    };

    let res = await doUpload(chatAuth.token);
    if (res.status === 401 && chatAuth.isAnalystMonitoring && chatAuth.refreshToken) {
      const freshToken = await tryRefreshAnalystMonitoringToken(chatAuth.refreshToken);
      if (freshToken) {
        res = await doUpload(freshToken);
      }
    }

    const json = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(
        (json && (json.message || json.error)) || 'ფაილის ატვირთვა ვერ მოხერხდა',
      );
    }

    return json?.data ?? json;
  },

  async sendMessage(payload: {
    recipientId: string;
    threadId?: string;
    threadTitle?: string;
    content?: string;
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentMimeType?: string;
    attachmentSize?: string;
  }): Promise<StaffChatMessage> {
    return chatFetch<StaffChatMessage>('/api/v1/chat/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async markConversationRead(
    peerId: string,
    threadId?: string | null,
  ): Promise<{ updatedCount: number }> {
    const query = threadId
      ? `?threadId=${encodeURIComponent(threadId)}`
      : '';
    return chatFetch<{ updatedCount: number }>(
      `/api/v1/chat/read/${encodeURIComponent(peerId)}${query}`,
      { method: 'PATCH' },
    );
  },

  async getUnreadNotifications(): Promise<{
    unreadCount: number;
    items: StaffUnreadChatNotification[];
  }> {
    return chatFetch<{
      unreadCount: number;
      items: StaffUnreadChatNotification[];
    }>('/api/v1/chat/unread-notifications');
  },
};
