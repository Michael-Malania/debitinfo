import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
} from '@nestjs/websockets';
import { UserRole } from '@prisma/client';
import type { IncomingMessage } from 'http';
import type WebSocket from 'ws';
import { PrismaService } from '../../prisma/prisma.service';

export const CHAT_STAFF_ROLES: UserRole[] = [
  UserRole.ANALYST,
  UserRole.HR,
  UserRole.LEGAL,
  UserRole.OPERATOR,
  UserRole.FIELD_OFFICER,
  UserRole.ACCOUNTANT,
  UserRole.CONTENT_MANAGER,
  UserRole.ADMIN,
];

interface SocketMetadata {
  userId: string;
  role: UserRole;
}

export interface ChatBroadcastMessage {
  id: string;
  threadId: string;
  threadTitle: string | null;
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

@WebSocketGateway({ path: '/ws/chat' })
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);
  private readonly userSockets = new Map<string, Set<WebSocket>>();
  private readonly socketMeta = new WeakMap<WebSocket, SocketMetadata>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private extractToken(req?: IncomingMessage): string | null {
    if (!req?.url) return null;
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const queryToken = parsed.searchParams.get('token');
      if (queryToken) return queryToken.trim();
    } catch {
      // ignore malformed URL
    }

    const authHeader = req.headers?.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }

    const rawCookies = req.headers?.cookie;
    if (typeof rawCookies === 'string') {
      const match = rawCookies.match(/(?:^|;\s*)access_token=([^;]+)/);
      if (match) return decodeURIComponent(match[1]);
    }
    return null;
  }

  async handleConnection(client: WebSocket, req?: IncomingMessage) {
    try {
      const token = this.extractToken(req);
      if (!token) {
        client.close(4001, 'Unauthorized');
        return;
      }

      const secret = this.configService.get<string>(
        'JWT_ACCESS_SECRET',
        'debitinfo-super-secret-access-token-key-2024',
      );
      const payload = await this.jwtService.verifyAsync<{
        sub: string;
        impersonatedBy?: string;
      }>(token, { secret });

      if (!payload?.sub || payload.impersonatedBy) {
        client.close(4003, 'Forbidden');
        return;
      }

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          role: true,
          status: true,
          mustChangePassword: true,
          allowedPages: true,
        },
      });

      if (
        !user ||
        user.status !== 'ACTIVE' ||
        user.mustChangePassword ||
        !CHAT_STAFF_ROLES.includes(user.role)
      ) {
        client.close(4003, 'Forbidden');
        return;
      }

      if (
        user.role !== UserRole.ADMIN &&
        (!Array.isArray(user.allowedPages) || user.allowedPages.length === 0)
      ) {
        client.close(4003, 'Forbidden');
        return;
      }

      const meta: SocketMetadata = { userId: user.id, role: user.role };
      this.socketMeta.set(client, meta);

      let group = this.userSockets.get(user.id);
      if (!group) {
        group = new Set<WebSocket>();
        this.userSockets.set(user.id, group);
      }
      group.add(client);

      client.on('message', async (raw) => {
        await this.handleClientFrame(client, meta, String(raw || ''));
      });

      this.sendJson(client, {
        type: 'chat:connected',
        data: {
          userId: user.id,
          onlineUserIds: this.getOnlineUserIds(),
        },
      });
      this.broadcastPresence();
    } catch (err: any) {
      this.logger.debug(`Rejected WS connection: ${err?.message || 'invalid token'}`);
      client.close(4001, 'Unauthorized');
    }
  }

  handleDisconnect(client: WebSocket) {
    const meta = this.socketMeta.get(client);
    if (!meta) return;

    const group = this.userSockets.get(meta.userId);
    if (group) {
      group.delete(client);
      if (group.size === 0) {
        this.userSockets.delete(meta.userId);
      }
    }
    this.broadcastPresence();
  }

  private async handleClientFrame(client: WebSocket, meta: SocketMetadata, rawText: string) {
    if (!rawText) return;
    let frame: {
      type?: string;
      peerId?: string;
      threadId?: string;
      recipientId?: string;
      isTyping?: boolean;
    };
    try {
      frame = JSON.parse(rawText);
    } catch {
      return;
    }

    if (frame.type === 'ping') {
      this.sendJson(client, { type: 'pong', data: { ts: Date.now() } });
      return;
    }

    if (frame.type === 'chat:typing' && frame.recipientId) {
      this.sendToUser(frame.recipientId, {
        type: 'chat:typing',
        data: {
          senderId: meta.userId,
          isTyping: Boolean(frame.isTyping),
        },
      });
      return;
    }

    if (frame.type === 'chat:mark_read' && frame.peerId) {
      const now = new Date();
      const threadFilter = frame.threadId
        ? frame.threadId === 'legacy'
          ? { threadId: null }
          : { threadId: frame.threadId }
        : {};

      const updated = await this.prisma.staffChatMessage.updateMany({
        where: {
          senderId: frame.peerId,
          recipientId: meta.userId,
          isRead: false,
          ...threadFilter,
        },
        data: {
          isRead: true,
          readAt: now,
        },
      });
      if (updated.count > 0) {
        this.emitMessagesRead({
          readerId: meta.userId,
          peerId: frame.peerId,
          threadId: frame.threadId || null,
          readAt: now.toISOString(),
        });
      }
    }
  }

  getOnlineUserIds(): string[] {
    return Array.from(this.userSockets.keys());
  }

  isUserOnline(userId: string): boolean {
    const group = this.userSockets.get(userId);
    return Boolean(group && group.size > 0);
  }

  emitMessageCreated(message: ChatBroadcastMessage) {
    const event = {
      type: 'chat:message',
      data: message,
    };
    this.sendToUser(message.senderId, event);
    if (message.recipientId !== message.senderId) {
      this.sendToUser(message.recipientId, event);
    }
  }

  emitMessagesRead(payload: {
    readerId: string;
    peerId: string;
    threadId?: string | null;
    readAt: string;
  }) {
    const event = {
      type: 'chat:read',
      data: payload,
    };
    this.sendToUser(payload.readerId, event);
    if (payload.peerId !== payload.readerId) {
      this.sendToUser(payload.peerId, event);
    }
  }

  private broadcastPresence() {
    const event = {
      type: 'chat:presence',
      data: {
        onlineUserIds: this.getOnlineUserIds(),
      },
    };
    for (const group of this.userSockets.values()) {
      for (const sock of group) {
        this.sendJson(sock, event);
      }
    }
  }

  private sendToUser(userId: string, payload: unknown) {
    const group = this.userSockets.get(userId);
    if (!group) return;
    for (const sock of group) {
      this.sendJson(sock, payload);
    }
  }

  private sendJson(sock: WebSocket, payload: unknown) {
    try {
      if (sock.readyState === 1) {
        sock.send(JSON.stringify(payload));
      }
    } catch {
      // ignore closed socket race
    }
  }
}
