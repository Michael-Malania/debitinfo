import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  OpsService,
  CreateHrDto,
  CreateHrEmployeeDto,
  UpdateStaffDto,
  UpdateHrEmployeeDossierDto,
  ApproveEmployeeAccessDto,
  UpdatePageAccessDto,
  UpdateHrEmploymentStatusDto,
} from './ops.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/ops')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OpsController {
  constructor(private readonly opsService: OpsService) {}

  @Get('system-pages')
  @Roles(UserRole.ADMIN, UserRole.HR)
  async getSystemPages() {
    return await this.opsService.getSystemPages();
  }

  // =========================================================================
  // ADMIN-ONLY ENDPOINTS (Access Control, Approvals, HR Creation, Email Logs)
  // =========================================================================

  @Get('staff')
  @Roles(UserRole.ADMIN)
  async getStaffMembers() {
    return await this.opsService.getStaffMembers({ includeAdmins: true, includeHr: true });
  }

  @Post('hr-managers')
  @Roles(UserRole.ADMIN)
  async createHrManager(@Body() dto: CreateHrDto, @CurrentUser() adminUser: any) {
    return await this.opsService.createHrManager(dto, adminUser);
  }

  @Post('staff/:id/approve')
  @Roles(UserRole.ADMIN)
  async approveAndIssueCredentials(
    @Param('id') id: string,
    @Body() dto: ApproveEmployeeAccessDto,
    @CurrentUser() adminUser: any,
  ) {
    return await this.opsService.approveAndIssueCredentials(id, dto, adminUser);
  }

  @Patch('staff/:id/access')
  @Roles(UserRole.ADMIN)
  async updatePageAccess(
    @Param('id') id: string,
    @Body() dto: UpdatePageAccessDto,
    @CurrentUser() adminUser: any,
  ) {
    return await this.opsService.updatePageAccessByAdmin(id, dto, adminUser);
  }

  @Patch('staff/:id')
  @Roles(UserRole.ADMIN)
  async updateStaffMember(
    @Param('id') id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentUser() adminUser: any,
  ) {
    return await this.opsService.updateStaffMember(id, dto, adminUser);
  }

  @Delete('staff/:id')
  @Roles(UserRole.ADMIN)
  async deleteStaffMember(@Param('id') id: string) {
    return await this.opsService.deleteStaffMember(id);
  }

  @Get('email-logs')
  @Roles(UserRole.ADMIN)
  async getEmailLogs() {
    return await this.opsService.getEmailLogs();
  }

  @Get('stats')
  @Roles(UserRole.ADMIN)
  async getOpsStats() {
    return await this.opsService.getOpsStats();
  }

  // =========================================================================
  // HR ENDPOINTS (Register Employees + Update Employment Status Only)
  // =========================================================================

  @Get('hr/employees')
  @Roles(UserRole.HR, UserRole.ADMIN)
  async getHrEmployees() {
    return await this.opsService.getStaffMembers({ includeAdmins: false, includeHr: false });
  }

  @Post('hr/documents/upload')
  @Roles(UserRole.HR, UserRole.ADMIN)
  async uploadEmployeeDocument(@Req() req: any) {
    return await this.opsService.saveUploadedHrDocument(req);
  }

  @Post('hr/photo/upload')
  @Roles(UserRole.HR, UserRole.ADMIN)
  async uploadEmployeePhoto(@Req() req: any) {
    return await this.opsService.saveUploadedHrPhoto(req);
  }

  @Post('hr/employees')
  @Roles(UserRole.HR, UserRole.ADMIN)
  async createEmployeeByHr(
    @Body() dto: CreateHrEmployeeDto,
    @CurrentUser() hrUser: any,
  ) {
    return await this.opsService.createEmployeeByHr(dto, hrUser);
  }

  @Patch('hr/employees/:id/dossier')
  @Roles(UserRole.HR, UserRole.ADMIN)
  async updateEmployeeDossier(
    @Param('id') id: string,
    @Body() dto: UpdateHrEmployeeDossierDto,
    @CurrentUser() hrUser: any,
  ) {
    return await this.opsService.updateHrEmployeeDossier(id, dto, hrUser);
  }

  @Patch('hr/employees/:id/employment-status')
  @Roles(UserRole.HR, UserRole.ADMIN)
  async updateEmploymentStatus(
    @Param('id') id: string,
    @Body() dto: UpdateHrEmploymentStatusDto,
    @CurrentUser() hrUser: any,
  ) {
    return await this.opsService.updateEmploymentStatusByHr(id, dto, hrUser);
  }
}
