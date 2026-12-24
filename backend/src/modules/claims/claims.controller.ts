import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ClaimsService } from './claims.service';
import { JwtAuthGuard } from '@/common/guards/jwt-auth.guard';
import { RolesGuard } from '@/common/guards/roles.guard';
import { Roles } from '@/common/decorators/roles.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { UserRole, User } from '@prisma/client';

@Controller('api/v1')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ClaimsController {
  constructor(private readonly claimsService: ClaimsService) {}

  @Get('debtor/my-liabilities')
  @Roles(UserRole.DEBTOR, UserRole.ADMIN)
  async getMyLiabilities(@CurrentUser() user: User) {
    return this.claimsService.getDebtorLiabilities(user.id);
  }

  @Get('creditor/my-claims')
  @Roles(UserRole.CREDITOR, UserRole.ADMIN)
  async getMyClaims(@CurrentUser() user: User) {
    return this.claimsService.getCreditorClaims(user.id);
  }

  @Post('creditor/debtors/import-batch')
  @Roles(UserRole.CREDITOR, UserRole.ADMIN)
  async importCreditorDebtors(
    @CurrentUser() user: User,
    @Body('debtors') debtors: any[],
  ) {
    return this.claimsService.importCreditorDebtors(user.id, debtors || []);
  }

  @Get('creditor/uploaded-debtors')
  @Roles(UserRole.CREDITOR, UserRole.ADMIN)
  async getCreditorUploadedDebtors(@CurrentUser() user: User) {
    return this.claimsService.getCreditorUploadedDebtors(user.id);
  }

  @Get('claims/status-configs')
  async getStatusConfigs() {
    return this.claimsService.getStatusConfigs();
  }

  @Post('debtor/disputes/upload')
  @Roles(UserRole.DEBTOR, UserRole.ADMIN)
  async uploadDebtorDisputeDocument(
    @CurrentUser() user: User,
    @Req() req: any,
  ) {
    return this.claimsService.uploadDebtorDisputeDocument(user, req);
  }

  @Post('debtor/claims/:id/dispute')
  @Roles(UserRole.DEBTOR, UserRole.ADMIN)
  async openDispute(
    @CurrentUser('id') userId: string,
    @Param('id') claimId: string,
    @Body()
    body: {
      reason?: string;
      attachmentUrl?: string;
      document?: {
        title?: string;
        fileName: string;
        fileUrl: string;
        fileType?: string;
        sizeFormatted?: string;
      };
    },
  ) {
    return this.claimsService.openDispute(
      userId,
      claimId,
      body?.reason || 'დავის გახსნა დებიტორის მიერ',
      body?.attachmentUrl,
      body?.document,
    );
  }

  @Post('debtor/schedules/:id/respond')
  @Roles(UserRole.DEBTOR, UserRole.ADMIN, UserRole.REGULAR, UserRole.OPERATOR, UserRole.ANALYST)
  async respondToSchedule(
    @CurrentUser() user: User,
    @Param('id') scheduleId: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; comment?: string },
  ) {
    return this.claimsService.respondToSchedule(scheduleId, body, user);
  }
}
