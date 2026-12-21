import {
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  LegalService,
  UpdateLegalCaseDto,
  CreateTimelineEventDto,
  AddDocumentDto,
} from './legal.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/legal')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LegalController {
  constructor(private readonly legalService: LegalService) {}

  @Get('cases')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async getLegalCases(
    @Query('stage') stage?: string,
    @Query('tab') tab?: string,
    @Query('search') search?: string,
    @Query('priority') priority?: string,
  ) {
    return await this.legalService.getLegalCases({ stage, tab, search, priority });
  }

  @Get('stats')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async getLegalStats() {
    return await this.legalService.getLegalStats();
  }

  @Get('bonus-config')
  @Roles(UserRole.LEGAL, UserRole.ACCOUNTANT, UserRole.ANALYST, UserRole.ADMIN)
  async getBonusConfig() {
    return await this.legalService.getBonusConfig();
  }

  @Patch('bonus-config')
  @Roles(UserRole.ANALYST, UserRole.ACCOUNTANT, UserRole.ADMIN)
  async updateBonusConfig(
    @Body() body: { bonusPercent: number },
    @CurrentUser() user: any,
  ) {
    return await this.legalService.updateBonusConfig(Number(body?.bonusPercent), user);
  }

  @Get('bonuses')
  @Roles(UserRole.LEGAL, UserRole.ACCOUNTANT, UserRole.ANALYST, UserRole.ADMIN)
  async getBonusesSummary(@CurrentUser() user: any) {
    return await this.legalService.getBonusesSummary(user);
  }

  @Get('cases/:id')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async getCaseById(@Param('id') id: string) {
    return await this.legalService.getCaseById(id);
  }

  @Patch('cases/:id')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async updateCase(
    @Param('id') id: string,
    @Body() dto: UpdateLegalCaseDto,
    @CurrentUser() user: any,
  ) {
    return await this.legalService.updateCase(id, dto, user);
  }

  @Post('cases/:id/timeline')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async addTimelineEvent(
    @Param('id') id: string,
    @Body() dto: CreateTimelineEventDto,
    @CurrentUser() user: any,
  ) {
    return await this.legalService.addTimelineEvent(id, dto, user);
  }

  @Post('cases/:id/documents')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async addDocument(
    @Param('id') id: string,
    @Body() dto: AddDocumentDto,
  ) {
    return await this.legalService.addDocument(id, dto);
  }

  @Post('cases/:id/documents/upload')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async uploadDocument(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return await this.legalService.uploadDocument(id, req);
  }

  @Post('cases/:id/supporting-documents')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async addSupportingDocument(
    @Param('id') id: string,
    @Body() dto: { title: string; fileUrl: string },
    @CurrentUser() user: any,
  ) {
    return await this.legalService.addSupportingDocument(id, dto, user);
  }

  @Post('cases/:id/supporting-documents/upload')
  @Roles(UserRole.LEGAL, UserRole.ADMIN)
  async uploadSupportingDocument(
    @Param('id') id: string,
    @Req() req: any,
    @CurrentUser() user: any,
  ) {
    return await this.legalService.uploadSupportingDocument(id, req, user);
  }
}
