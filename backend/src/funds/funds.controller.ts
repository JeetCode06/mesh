import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { FundsService } from './funds.service';
import {
  ConfirmPaymentsDto,
  DecideReimbursementDto,
  LedgerEntryDto,
  LedgerQueryDto,
  ReimbursementDto,
  RejectPaymentDto,
  SaveBudgetDto,
  TreasurerDto,
} from './dto/funds.dto';

@ApiTags('funds')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard)
export class FundsController {
  constructor(private readonly funds: FundsService) {}

  @Get('clubs/:clubId/funds')
  @ApiOperation({ summary: 'Balance and what needs the treasurer’s attention' })
  summary(@Param('clubId', ParseUUIDPipe) clubId: string, @Req() req: Request) {
    return this.funds.summary(clubId, req.user!.id);
  }

  // ── Ledger ──

  @Get('clubs/:clubId/ledger')
  listLedger(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Query() q: LedgerQueryDto,
    @Req() req: Request,
  ) {
    return this.funds.listLedger(clubId, q, req.user!.id);
  }

  @Get('clubs/:clubId/ledger.csv')
  @ApiOperation({ summary: 'The ledger as a spreadsheet' })
  async ledgerCsv(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Query() q: LedgerQueryDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { csv, filename } = await this.funds.ledgerCsv(
      clubId,
      q,
      req.user!.id,
    );
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
    res.send(csv);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('clubs/:clubId/ledger')
  addEntry(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: LedgerEntryDto,
    @Req() req: Request,
  ) {
    return this.funds.addEntry(clubId, dto, req.user!.id);
  }

  @Delete('ledger/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteEntry(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.funds.deleteEntry(id, req.user!.id);
  }

  // ── Payments to check ──

  @Get('clubs/:clubId/payments')
  @ApiOperation({ summary: 'UPI payments waiting for the treasurer' })
  pendingPayments(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.funds.pendingPayments(clubId, req.user!.id);
  }

  @Post('clubs/:clubId/payments/confirm')
  @HttpCode(HttpStatus.OK)
  confirmPayments(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: ConfirmPaymentsDto,
    @Req() req: Request,
  ) {
    return this.funds.confirmPayments(
      clubId,
      dto.registration_ids,
      req.user!.id,
    );
  }

  @Post('clubs/:clubId/payments/:registrationId/reject')
  @HttpCode(HttpStatus.OK)
  rejectPayment(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Body() dto: RejectPaymentDto,
    @Req() req: Request,
  ) {
    return this.funds.rejectPayment(
      clubId,
      registrationId,
      dto.reason,
      req.user!.id,
    );
  }

  // ── Budgets ──

  @Get('events/:id/budget')
  getBudget(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.funds.getBudget(id, req.user!.id);
  }

  @Put('events/:id/budget')
  saveBudget(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveBudgetDto,
    @Req() req: Request,
  ) {
    return this.funds.saveBudget(id, dto, req.user!.id);
  }

  // ── Reimbursements ──

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('clubs/:clubId/reimbursements')
  requestReimbursement(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: ReimbursementDto,
    @Req() req: Request,
  ) {
    return this.funds.requestReimbursement(clubId, dto, req.user!.id);
  }

  @Get('clubs/:clubId/reimbursements')
  listReimbursements(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.funds.listReimbursements(clubId, req.user!.id);
  }

  @Patch('reimbursements/:id')
  decideReimbursement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideReimbursementDto,
    @Req() req: Request,
  ) {
    return this.funds.decideReimbursement(id, dto, req.user!.id);
  }

  // ── Treasurers ──

  @Patch('clubs/:clubId/members/:userId/funds')
  setTreasurer(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: TreasurerDto,
    @Req() req: Request,
  ) {
    return this.funds.setTreasurer(
      clubId,
      userId,
      dto.can_manage_funds,
      req.user!.id,
    );
  }
}
