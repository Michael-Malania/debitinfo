import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  PaymentsService,
  SubmitDebtorReceiptDto,
  SubmitStaffPaymentDocumentDto,
  ConfirmByCreditorDto,
  ConfirmByAccountantDto,
  RejectByAccountantDto,
} from './payments.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '@prisma/client';

@Controller('api/v1/payments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  /**
   * 1 & 2: Debtor submits payment receipt
   */
  @Post('submit-receipt')
  async submitDebtorReceipt(
    @Body() dto: SubmitDebtorReceiptDto,
    @CurrentUser() user: any,
  ) {
    return await this.paymentsService.submitDebtorReceipt(dto, user);
  }

  /**
   * Multipart upload of a payment receipt / document file
   */
  @Post('upload-document')
  async uploadPaymentDocument(@Req() req: any) {
    return await this.paymentsService.saveUploadedPaymentDocument(req);
  }

  /**
   * Staff (Analyst, Credit Manager, Lawyer, Field Officer) submits a payment document for Accountant verification
   */
  @Post('submit-staff-document')
  @Roles(
    UserRole.ANALYST,
    UserRole.OPERATOR,
    UserRole.LEGAL,
    UserRole.FIELD_OFFICER,
    UserRole.ACCOUNTANT,
    UserRole.ADMIN,
  )
  async submitStaffDocument(
    @Body() dto: SubmitStaffPaymentDocumentDto,
    @CurrentUser() user: any,
  ) {
    return await this.paymentsService.submitStaffPaymentDocument(dto, user);
  }

  /**
   * Staff retrieve their submitted payment documents (including Accountant rejections/verifications)
   */
  @Get('my-submissions')
  @Roles(
    UserRole.ANALYST,
    UserRole.OPERATOR,
    UserRole.LEGAL,
    UserRole.FIELD_OFFICER,
    UserRole.ACCOUNTANT,
    UserRole.ADMIN,
  )
  async getMySubmissions(
    @CurrentUser() user: any,
    @Query('claimId') claimId?: string,
  ) {
    return await this.paymentsService.getMySubmissions(user, claimId);
  }

  /**
   * Debtor gets their payment receipts
   */
  @Get('debtor')
  async getDebtorPayments(@CurrentUser() user: any) {
    return await this.paymentsService.getDebtorPayments(user);
  }

  /**
   * 3: Creditor retrieves payments & pending submissions
   */
  @Get('creditor')
  async getCreditorPayments(@CurrentUser() user: any) {
    return await this.paymentsService.getCreditorPayments(user);
  }

  /**
   * 4: Creditor confirms receipt of funds
   */
  @Post(':id/confirm-creditor')
  async confirmByCreditor(
    @Param('id') id: string,
    @Body() dto: ConfirmByCreditorDto,
    @CurrentUser() user: any,
  ) {
    return await this.paymentsService.confirmByCreditor(id, dto, user);
  }

  /**
   * 5: Accountant retrieves all payments queue
   */
  @Get('accountant')
  @Roles(UserRole.ACCOUNTANT, UserRole.ADMIN)
  async getAccountantPayments() {
    return await this.paymentsService.getAccountantPayments();
  }

  /**
   * 6: Accountant confirms payment and generates official order
   */
  @Post(':id/confirm-accountant')
  @Roles(UserRole.ACCOUNTANT, UserRole.ADMIN)
  async confirmByAccountant(
    @Param('id') id: string,
    @Body() dto: ConfirmByAccountantDto,
    @CurrentUser() user: any,
  ) {
    return await this.paymentsService.confirmByAccountant(id, dto, user);
  }

  /**
   * 7: Accountant rejects / returns unverified or fraudulent payment document back to sender
   */
  @Post(':id/reject-accountant')
  @Roles(UserRole.ACCOUNTANT, UserRole.ADMIN)
  async rejectByAccountant(
    @Param('id') id: string,
    @Body() dto: RejectByAccountantDto,
    @CurrentUser() user: any,
  ) {
    return await this.paymentsService.rejectByAccountant(id, dto, user);
  }

  /**
   * 8: Document download / view endpoint
   */
  @Get(':id/document')
  async getReceiptDocument(@Param('id') id: string) {
    return await this.paymentsService.getReceiptDocument(id);
  }
}
