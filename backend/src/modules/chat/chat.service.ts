import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { R2StorageService } from '../storage/r2-storage.service';
import {
  CHAT_STAFF_ROLES,
  ChatBroadcastMessage,
  ChatGateway,
} from './chat.gateway';

export interface SendStaffMessageDto {
  recipientId: string;
  content?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentSize?: string;
}

export const CHAT_ROLE_LABELS_KA: Record<string, string> = {
  FIELD_OFFICER: 'ვიზიტორი',
  OPERATOR: 'კრედიტ მენეჯერი',
  LEGAL: 'იურისტი',
  ACCOUNTANT: 'ბუღალტერი',
  HR: 'HR მენეჯერი',
  CONTENT_MANAGER: 'კონტენტ მენეჯერი',
  ANALYST: 'ანალიტიკოსი',
  ADMIN: 'ადმინისტრატორი',
};

const ANALYST_TARGET_ROLE_ORDER: UserRole[] = [
  UserRole.FIELD_OFFICER,
  UserRole.OPERATOR,
  UserRole.LEGAL,
  UserRole.ACCOUNTANT,
  UserRole.HR,
  UserRole.CONTENT_MANAGER,
  UserRole.ADMIN,
];

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly r2Storage: R2StorageService,
    private readonly chatGateway: ChatGateway,
  ) {}

  private resolveDisplayName(user: any): string {
    return (
      user?.staffProfile?.fullName ||
      (user?.individualProfile
        ? `${user.individualProfile.firstName || ''} ${user.individualProfile.lastName || ''}`.trim()
        : '') ||
      user?.email ||
      'თანამშრომელი'
    );
  }

  private isEligibleCounterpart(senderRole: UserRole, recipientRole: UserRole): boolean {
    if (senderRole === UserRole.ANALYST) {
      return (
        recipientRole !== UserRole.ANALYST &&
        CHAT_STAFF_ROLES.includes(recipientRole)
      );
    }
    if (CHAT_STAFF_ROLES.includes(senderRole)) {
      return recipientRole === UserRole.ANALYST;
    }
    return false;
  }

  private assertCanMessagePair(
    senderRole: UserRole,
    recipientRole: UserRole,
    recipientStatus: string,
  ) {
    if (recipientStatus !== 'ACTIVE') {
      throw new ForbiddenException('მიმღები თანამშრომლის ანგარიში არ არის აქტიური');
    }
    if (!this.isEligibleCounterpart(senderRole, recipientRole)) {
      if (senderRole !== UserRole.ANALYST) {
        throw new ForbiddenException(
          'თანამშრომელს შეტყობინების გაგზავნა შეუძლია მხოლოდ ანალიტიკოსთან',
        );
      }
      throw new ForbiddenException('არჩეულ მომხმარებელთან ჩატი დაშვებული არ არის');
    }
  }

  private formatMessage(row: any): ChatBroadcastMessage {
    return {
      id: row.id,
      senderId: row.senderId,
      senderName: this.resolveDisplayName(row.sender),
      senderRole: row.sender?.role || '',
      senderRoleLabel: CHAT_ROLE_LABELS_KA[row.sender?.role] || row.sender?.role || '',
      recipientId: row.recipientId,
      recipientName: this.resolveDisplayName(row.recipient),
      recipientRole: row.recipient?.role || '',
      recipientRoleLabel:
        CHAT_ROLE_LABELS_KA[row.recipient?.role] || row.recipient?.role || '',
      content: row.content || '',
      attachmentUrl: row.attachmentUrl || null,
      attachmentName: row.attachmentName || null,
      attachmentMimeType: row.attachmentMimeType || null,
      attachmentSize: row.attachmentSize || null,
      isRead: Boolean(row.isRead),
      readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  }

  async getContacts(user: any) {
    const allowedTargetRoles: UserRole[] =
      user.role === UserRole.ANALYST
        ? ANALYST_TARGET_ROLE_ORDER
        : [UserRole.ANALYST];

    const rawPeers = await this.prisma.user.findMany({
      where: {
        id: { not: user.id },
        status: 'ACTIVE',
        role: { in: allowedTargetRoles },
      },
      select: {
        id: true,
        email: true,
        role: true,
        staffProfile: {
          select: {
            fullName: true,
            department: true,
          },
        },
        individualProfile: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    const peerIds = rawPeers.map((p) => p.id);
    const allMessages =
      peerIds.length > 0
        ? await this.prisma.staffChatMessage.findMany({
            where: {
              OR: [
                { senderId: user.id, recipientId: { in: peerIds } },
                { senderId: { in: peerIds }, recipientId: user.id },
              ],
            },
            orderBy: { createdAt: 'desc' },
          })
        : [];

    const lastMessageByPeer = new Map<string, any>();
    const unreadByPeer = new Map<string, number>();

    for (const msg of allMessages) {
      const peerId = msg.senderId === user.id ? msg.recipientId : msg.senderId;
      if (!lastMessageByPeer.has(peerId)) {
        lastMessageByPeer.set(peerId, msg);
      }
      if (msg.recipientId === user.id && !msg.isRead) {
        unreadByPeer.set(peerId, (unreadByPeer.get(peerId) || 0) + 1);
      }
    }

    const contacts = rawPeers
      .map((peer) => {
        const lastMsg = lastMessageByPeer.get(peer.id) || null;
        return {
          id: peer.id,
          email: peer.email,
          role: peer.role,
          roleLabelKa: CHAT_ROLE_LABELS_KA[peer.role] || peer.role,
          fullName: this.resolveDisplayName(peer),
          department: peer.staffProfile?.department || CHAT_ROLE_LABELS_KA[peer.role] || '',
          isOnline: this.chatGateway.isUserOnline(peer.id),
          unreadCount: unreadByPeer.get(peer.id) || 0,
          lastMessage: lastMsg
            ? {
                id: lastMsg.id,
                senderId: lastMsg.senderId,
                content: lastMsg.content,
                hasAttachment: Boolean(lastMsg.attachmentUrl),
                attachmentName: lastMsg.attachmentName || null,
                createdAt: lastMsg.createdAt.toISOString(),
              }
            : null,
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'ka-GE'));

    const roleGroups = allowedTargetRoles
      .map((roleKey) => {
        const items = contacts.filter((c) => c.role === roleKey);
        return {
          role: roleKey,
          labelKa: CHAT_ROLE_LABELS_KA[roleKey] || roleKey,
          count: items.length,
          unreadCount: items.reduce((acc, item) => acc + item.unreadCount, 0),
        };
      })
      .filter((g) => g.count > 0);

    return {
      isAnalyst: user.role === UserRole.ANALYST,
      roleGroups,
      contacts,
    };
  }

  async getConversations(user: any) {
    const { contacts } = await this.getContacts(user);
    return contacts
      .filter((c) => c.lastMessage !== null || c.unreadCount > 0)
      .sort((a, b) => {
        const ta = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
        const tb = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
        return tb - ta;
      });
  }

  async getMessages(user: any, peerId: string) {
    if (!peerId || peerId === user.id) {
      throw new BadRequestException('თანამოსაუბრე არასწორია');
    }

    const peer = await this.prisma.user.findUnique({
      where: { id: peerId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        staffProfile: { select: { fullName: true, department: true } },
        individualProfile: { select: { firstName: true, lastName: true } },
      },
    });

    if (!peer) {
      throw new NotFoundException('თანამშრომელი ვერ მოიძებნა');
    }

    this.assertCanMessagePair(user.role, peer.role, peer.status);

    const rows = await this.prisma.staffChatMessage.findMany({
      where: {
        OR: [
          { senderId: user.id, recipientId: peer.id },
          { senderId: peer.id, recipientId: user.id },
        ],
      },
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            role: true,
            staffProfile: { select: { fullName: true } },
            individualProfile: { select: { firstName: true, lastName: true } },
          },
        },
        recipient: {
          select: {
            id: true,
            email: true,
            role: true,
            staffProfile: { select: { fullName: true } },
            individualProfile: { select: { firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 250,
    });

    return {
      peer: {
        id: peer.id,
        email: peer.email,
        role: peer.role,
        roleLabelKa: CHAT_ROLE_LABELS_KA[peer.role] || peer.role,
        fullName: this.resolveDisplayName(peer),
        isOnline: this.chatGateway.isUserOnline(peer.id),
      },
      messages: rows.map((row) => this.formatMessage(row)),
    };
  }

  async uploadAttachment(req: any) {
    const uploaded = await this.r2Storage.uploadSingleFileFromRequest(req, {
      folder: 'chat',
      prefix: 'chat',
      defaultName: 'screenshot.png',
      missingFileMessage: 'გთხოვთ აირჩიოთ ფაილი ან ჩასვათ სქრინშოთი',
      maxBytes: 25 * 1024 * 1024,
    });

    return {
      attachmentUrl: uploaded.fileUrl,
      attachmentName: uploaded.fileName,
      attachmentMimeType: uploaded.mimeType,
      attachmentSize: uploaded.sizeFormatted,
    };
  }

  async sendMessage(user: any, dto: SendStaffMessageDto) {
    const recipientId = String(dto?.recipientId || '').trim();
    const content = String(dto?.content || '').trim();
    const attachmentUrl = dto?.attachmentUrl ? String(dto.attachmentUrl).trim() : null;

    if (!recipientId || recipientId === user.id) {
      throw new BadRequestException('მიმღები თანამშრომელი არასწორია');
    }

    if (!content && !attachmentUrl) {
      throw new BadRequestException('შეტყობინება ან მიბმული ფაილი სავალდებულოა');
    }

    if (attachmentUrl && !attachmentUrl.startsWith('/uploads/')) {
      throw new BadRequestException('მიბმული ფაილის მისამართი არავალიდურია');
    }

    const recipient = await this.prisma.user.findUnique({
      where: { id: recipientId },
      select: {
        id: true,
        role: true,
        status: true,
      },
    });

    if (!recipient) {
      throw new NotFoundException('მიმღები თანამშრომელი ვერ მოიძებნა');
    }

    this.assertCanMessagePair(user.role, recipient.role, recipient.status);

    const created = await this.prisma.staffChatMessage.create({
      data: {
        senderId: user.id,
        recipientId: recipient.id,
        content,
        attachmentUrl,
        attachmentName: attachmentUrl ? dto?.attachmentName || 'მიბმული ფაილი' : null,
        attachmentMimeType: attachmentUrl ? dto?.attachmentMimeType || null : null,
        attachmentSize: attachmentUrl ? dto?.attachmentSize || null : null,
      },
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            role: true,
            staffProfile: { select: { fullName: true } },
            individualProfile: { select: { firstName: true, lastName: true } },
          },
        },
        recipient: {
          select: {
            id: true,
            email: true,
            role: true,
            staffProfile: { select: { fullName: true } },
            individualProfile: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });

    const formatted = this.formatMessage(created);
    this.chatGateway.emitMessageCreated(formatted);
    return formatted;
  }

  async markConversationRead(user: any, peerId: string) {
    if (!peerId || peerId === user.id) {
      return { updatedCount: 0 };
    }

    const now = new Date();
    const res = await this.prisma.staffChatMessage.updateMany({
      where: {
        senderId: peerId,
        recipientId: user.id,
        isRead: false,
      },
      data: {
        isRead: true,
        readAt: now,
      },
    });

    if (res.count > 0) {
      this.chatGateway.emitMessagesRead({
        readerId: user.id,
        peerId,
        readAt: now.toISOString(),
      });
    }

    return { updatedCount: res.count };
  }

  async getUnreadNotifications(user: any) {
    const unreadRows = await this.prisma.staffChatMessage.findMany({
      where: {
        recipientId: user.id,
        isRead: false,
      },
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            role: true,
            staffProfile: { select: { fullName: true } },
            individualProfile: { select: { firstName: true, lastName: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const totalUnread = await this.prisma.staffChatMessage.count({
      where: {
        recipientId: user.id,
        isRead: false,
      },
    });

    return {
      unreadCount: totalUnread,
      items: unreadRows.map((row) => ({
        id: row.id,
        senderId: row.senderId,
        senderName: this.resolveDisplayName(row.sender),
        senderRole: row.sender?.role || '',
        senderRoleLabel: CHAT_ROLE_LABELS_KA[row.sender?.role] || row.sender?.role || '',
        content: row.content || '',
        attachmentUrl: row.attachmentUrl || null,
        attachmentName: row.attachmentName || null,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }
}
