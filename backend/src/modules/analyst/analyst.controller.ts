import { Controller, Get, Post, Put, Body, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AnalystService, DispatchTaskDto } from './analyst.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/analyst')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ANALYST, UserRole.ADMIN)
export class AnalystController {
  constructor(private readonly analystService: AnalystService) {}

  @Get('debtors-registry')
  async getDebtorsRegistry(@Query() query: any) {
    return await this.analystService.getExcelDebtors(query);
  }

  @Get('creditors-registry')
  async getCreditorsRegistry() {
    return await this.analystService.getExcelCreditors();
  }

  @Get('excel-registry/debtors')
  async getExcelDebtors(@Query() query: any) {
    return await this.analystService.getExcelDebtors(query);
  }

  @Get('excel-registry/creditors')
  async getExcelCreditors() {
    return await this.analystService.getExcelCreditors();
  }

  @Get('staff-options')
  async getStaffOptions() {
    return await this.analystService.getStaffOptions();
  }

  @Get('claims-options')
  async getClaimsOptions() {
    return await this.analystService.getClaimsOptions();
  }

  @Get('workload-stats')
  async getWorkloadStats() {
    return await this.analystService.getWorkloadStats();
  }

  @Post('dispatch-task')
  async dispatchTask(
    @Body() dto: DispatchTaskDto,
    @CurrentUser() user: any,
  ) {
    return await this.analystService.dispatchTask(dto, user);
  }

  @Get('pending-debtors')
  async getPendingDebtors() {
    return await this.analystService.getPendingDebtors();
  }

  @Post('verify-debtor/:id')
  async verifyDebtor(@Param('id') id: string) {
    return await this.analystService.verifyDebtor(id);
  }

  @Post('upload-document')
  async uploadDocument(@Req() req: any, @Body() body: any) {
    return await this.analystService.saveUploadedDocument(req, body);
  }

  @Post('register-creditor')
  async registerCreditor(@Body() dto: any) {
    return await this.analystService.registerCreditor(dto);
  }

  @Post('creditors/:taxId/debtors')
  async addDebtorsToCreditor(
    @Param('taxId') taxId: string,
    @Body() body: { debtors: any[] },
  ) {
    return await this.analystService.addDebtorsToCreditor(taxId, body.debtors || []);
  }

  // ==========================================================================
  // SMART BI & ANALYTICS CONTROLLER ENDPOINTS
  // ==========================================================================

  @Get('bi/metadata')
  async getBiFilterMetadata() {
    return await this.analystService.getBiFilterMetadata();
  }

  @Post('bi/query')
  async biQuery(@Body() body: any) {
    return await this.analystService.biQuery(body || {});
  }

  @Get('bi/schedules-comparison')
  async getSchedulesComparison(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('compareYoY') compareYoY?: string,
  ) {
    return await this.analystService.getSchedulesComparison({
      dateFrom,
      dateTo,
      compareYoY: compareYoY === 'true' || compareYoY === '1',
    });
  }

  @Get('bi/legal-performance')
  async getLegalPerformance(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('lawyerId') lawyerId?: string,
  ) {
    return await this.analystService.getLegalPerformance({
      dateFrom,
      dateTo,
      lawyerId,
    });
  }

  @Get('bi/visitors-performance')
  async getVisitorsPerformance(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('officerId') officerId?: string,
  ) {
    return await this.analystService.getVisitorsPerformance({
      dateFrom,
      dateTo,
      officerId,
    });
  }

  @Get('bi/call-center-performance')
  async getCallCenterPerformance(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('hourFrom') hourFrom?: string,
    @Query('hourTo') hourTo?: string,
    @Query('operatorId') operatorId?: string,
    @Query('teamLeadId') teamLeadId?: string,
  ) {
    return await this.analystService.getCallCenterPerformance({
      dateFrom,
      dateTo,
      hourFrom: hourFrom ? Number(hourFrom) : undefined,
      hourTo: hourTo ? Number(hourTo) : undefined,
      operatorId,
      teamLeadId,
    });
  }

  @Get('bi/statute-limitations')
  async getStatuteLimitations(
    @Query('monthsLookback') monthsLookback?: string,
    @Query('monthsLookahead') monthsLookahead?: string,
  ) {
    return await this.analystService.getStatuteLimitations({
      monthsLookback: monthsLookback ? Number(monthsLookback) : undefined,
      monthsLookahead: monthsLookahead ? Number(monthsLookahead) : undefined,
    });
  }

  // ==========================================================================
  // STAFF REGISTRY, MONITORING & IMPERSONATION
  // ==========================================================================

  @Get('staff-registry')
  async getStaffRegistry() {
    return await this.analystService.getStaffRegistry();
  }

  @Get('staff-work-execution')
  async getStaffWorkExecution(
    @Query('role') role?: string,
    @Query('staffId') staffId?: string,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return await this.analystService.getStaffWorkExecution({
      role,
      staffId,
      search,
      dateFrom,
      dateTo,
    });
  }

  @Post('staff-recommendation')
  async addStaffRecommendation(
    @Body() dto: any,
    @CurrentUser() user: any,
  ) {
    return await this.analystService.addStaffRecommendation(user.id, dto);
  }

  @Post('impersonate/:userId')
  async impersonateStaff(
    @Param('userId') userId: string,
    @CurrentUser() user: any,
  ) {
    return await this.analystService.impersonateStaff(user, userId);
  }

  // ==========================================================================
  // STAFF WORK SCHEDULE CALENDAR & HOURLY ACCESS CONTROL
  // ==========================================================================

  @Get('staff-schedules')
  async getStaffSchedules() {
    return await this.analystService.getStaffSchedules();
  }

  @Put('staff-schedules/:userId')
  async upsertStaffSchedule(
    @Param('userId') userId: string,
    @Body() body: any,
    @CurrentUser() user: any,
  ) {
    return await this.analystService.upsertStaffSchedule(userId, body, user);
  }

  @Post('staff-schedules/:userId/toggle-lock')
  async toggleStaffScheduleLock(
    @Param('userId') userId: string,
    @Body() body: { locked: boolean; reason?: string },
    @CurrentUser() user: any,
  ) {
    return await this.analystService.toggleStaffScheduleLock(
      userId,
      Boolean(body?.locked),
      body?.reason,
      user,
    );
  }

  // ==========================================================================
  // WRITTEN-OFF DEBTS REGISTRY (ჩამოწერილი ვალების რეესტრი)
  // ==========================================================================

  @Get('written-off-debts/search-debtors')
  async searchDebtorsForWriteOff(@Query('q') q?: string) {
    return await this.analystService.searchDebtorsForWriteOff(q);
  }

  @Get('written-off-debts')
  async getWrittenOffDebts(
    @Query('search') search?: string,
    @Query('category') category?: string,
    @Query('status') status?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return await this.analystService.getWrittenOffDebts({
      search,
      category,
      status,
      dateFrom,
      dateTo,
    });
  }

  @Post('written-off-debts')
  async createWrittenOffDebt(
    @Body() dto: any,
    @CurrentUser() user: any,
  ) {
    return await this.analystService.createWrittenOffDebt(dto, user?.id);
  }

  @Post('written-off-debts/:id/annul')
  async annulWrittenOffDebt(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @CurrentUser() user: any,
  ) {
    return await this.analystService.annulWrittenOffDebt(id, body?.reason, user);
  }
}
