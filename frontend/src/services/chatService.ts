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

export interface StaffChatMessagesResponse {
  peer: {
    id: string;
    email: string;
    role: string;
    roleLabelKa: string;
    fullName: string;
    isOnline: boolean;
  };
  messages: StaffChatMessage[];
}

export interface StaffUnreadChatNotification {
  id: string;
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

export const chatService = {
  async getContacts(): Promise<StaffChatContactsResponse> {
    return apiFetch<StaffChatContactsResponse>('/api/v1/chat/contacts');
  },

  async getConversations(): Promise<StaffChatContact[]> {
    return apiFetch<StaffChatContact[]>('/api/v1/chat/conversations');
  },

  async getMessages(peerId: string): Promise<StaffChatMessagesResponse> {
    return apiFetch<StaffChatMessagesResponse>(
      `/api/v1/chat/messages/${encodeURIComponent(peerId)}`,
    );
  },

  async uploadAttachment(file: File): Promise<UploadedChatAttachment> {
    assertNotMonitoringWrite('POST', '/api/v1/chat/upload');
    const token = authService.getToken();
    const formData = new FormData();
    formData.append('file', file, file.name || `screenshot_${Date.now()}.png`);

    const res = await fetch(`${BASE_URL}/api/v1/chat/upload`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      credentials: 'include',
      body: formData,
    });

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
    content?: string;
    attachmentUrl?: string;
    attachmentName?: string;
    attachmentMimeType?: string;
    attachmentSize?: string;
  }): Promise<StaffChatMessage> {
    return apiFetch<StaffChatMessage>('/api/v1/chat/messages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async markConversationRead(peerId: string): Promise<{ updatedCount: number }> {
    return apiFetch<{ updatedCount: number }>(
      `/api/v1/chat/read/${encodeURIComponent(peerId)}`,
      { method: 'PATCH' },
    );
  },

  async getUnreadNotifications(): Promise<{
    unreadCount: number;
    items: StaffUnreadChatNotification[];
  }> {
    return apiFetch<{
      unreadCount: number;
      items: StaffUnreadChatNotification[];
    }>('/api/v1/chat/unread-notifications');
  },
};
