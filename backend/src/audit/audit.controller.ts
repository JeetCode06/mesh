import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request as ExpressRequest } from 'express';
import { AuditService } from './audit.service';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';

// Audit logs can contain sensitive metadata (IPs, actor ids, before/after
// state) — restricted to SUPERADMIN, matching the PlatformController pattern.
@UseGuards(AuthGuard('jwt'), SuperAdminGuard)
@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('logs')
  async getLogs(@Query('page') page = 1, @Query('limit') limit = 20) {
    return { data: [], total: 0, page, limit };
  }

  @Get('entity/:id')
  async getAuditLogs(
    @Param('id') id: string,
    @Query() queryParams: any,
    @Req() req: ExpressRequest,
  ) {
    return this.auditService.getAuditLogs(id);
  }

  @Get('user/:id')
  async getUserAuditLogs(
    @Param('id') id: string,
    @Query() queryParams: any,
    @Req() req: ExpressRequest,
  ) {
    return this.auditService.getUserAuditLogs(id);
  }
}
