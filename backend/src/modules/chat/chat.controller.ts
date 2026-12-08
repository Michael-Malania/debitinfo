import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ChatService, SendStaffMessageDto } from './chat.service';

@Controller('api/v1/chat')
@Roles(
  UserRole.ADMIN,
  UserRole.HR,
  UserRole.ANALYST,
  UserRole.LEGAL,
  UserRole.OPERATOR,
  UserRole.FIELD_OFFICER,
  UserRole.ACCOUNTANT,
  UserRole.CONTENT_MANAGER,
)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get('contacts')
  async getContacts(@CurrentUser() user: any) {
    return this.chatService.getContacts(user);
  }

  @Get('conversations')
  async getConversations(@CurrentUser() user: any) {
    return this.chatService.getConversations(user);
  }

  @Get('unread-notifications')
  async getUnreadNotifications(@CurrentUser() user: any) {
    return this.chatService.getUnreadNotifications(user);
  }

  @Get('threads/:peerId')
  async getPeerThreads(@CurrentUser() user: any, @Param('peerId') peerId: string) {
    return this.chatService.getPeerThreads(user, peerId);
  }

  @Get('messages/:peerId')
  async getMessages(
    @CurrentUser() user: any,
    @Param('peerId') peerId: string,
    @Query('threadId') threadId?: string,
  ) {
    return this.chatService.getMessages(user, peerId, threadId);
  }

  @Post('upload')
  async uploadAttachment(@Req() req: any) {
    return this.chatService.uploadAttachment(req);
  }

  @Post('messages')
  async sendMessage(@CurrentUser() user: any, @Body() dto: SendStaffMessageDto) {
    return this.chatService.sendMessage(user, dto);
  }

  @Patch('read/:peerId')
  async markConversationRead(
    @CurrentUser() user: any,
    @Param('peerId') peerId: string,
    @Query('threadId') threadId?: string,
  ) {
    return this.chatService.markConversationRead(user, peerId, threadId);
  }
}
