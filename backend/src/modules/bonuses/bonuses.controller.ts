import { Controller, Get, Put, Body, Query, UseGuards } from '@nestjs/common';
import { BonusesService } from './bonuses.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/bonuses')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BonusesController {
  constructor(private readonly bonusesService: BonusesService) {}

  @Get('my-summary')
  @Roles(
    UserRole.LEGAL,
    UserRole.FIELD_OFFICER,
    UserRole.OPERATOR,
    UserRole.ACCOUNTANT,
    UserRole.ANALYST,
    UserRole.ADMIN,
  )
  async getMySummary(
    @CurrentUser() user: any,
    @Query('role') role?: string,
  ) {
    return await this.bonusesService.getMySummary(user, role);
  }

  @Get('overview')
  @Roles(UserRole.ANALYST, UserRole.ADMIN)
  async getAnalystOverview() {
    return await this.bonusesService.getAnalystOverview();
  }

  @Put('config')
  @Roles(UserRole.ANALYST, UserRole.ADMIN)
  async updateBonusConfig(
    @Body() body: { role: string; bonusPercent: number },
    @CurrentUser() user: any,
  ) {
    return await this.bonusesService.updateRoleConfig(
      body?.role,
      Number(body?.bonusPercent),
      user,
    );
  }
}
