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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { IntegrationsService } from './integrations.service';
import { PublicApiService } from './public-api.service';
import {
  ApiKeyGuard,
  type ApiKeyRequest,
  RequiresScope,
} from './api-key.guard';
import {
  CreateApiKeyDto,
  CreateWebhookDto,
  PublicClubsQueryDto,
  PublicEventsQueryDto,
  UpdateWebhookDto,
} from './dto/integrations.dto';

/** Leads manage their club's keys and webhooks here. */
@ApiTags('integrations')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard)
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get('clubs/:clubId/api-keys')
  listKeys(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.integrations.listKeys(clubId, req.user!.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('clubs/:clubId/api-keys')
  createKey(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: CreateApiKeyDto,
    @Req() req: Request,
  ) {
    return this.integrations.createKey(
      clubId,
      dto.name,
      dto.scopes,
      req.user!.id,
    );
  }

  @Delete('api-keys/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeKey(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.integrations.revokeKey(id, req.user!.id);
  }

  @Get('clubs/:clubId/webhooks')
  listHooks(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return this.integrations.listHooks(clubId, req.user!.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('clubs/:clubId/webhooks')
  createHook(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: CreateWebhookDto,
    @Req() req: Request,
  ) {
    return this.integrations.createHook(
      clubId,
      dto.url,
      dto.events,
      req.user!.id,
    );
  }

  @Patch('webhooks/:id')
  updateHook(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWebhookDto,
    @Req() req: Request,
  ) {
    return this.integrations.updateHook(id, dto, req.user!.id);
  }

  @Delete('webhooks/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteHook(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.integrations.deleteHook(id, req.user!.id);
  }

  @Get('webhooks/:id/deliveries')
  deliveries(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.integrations.deliveries(id, req.user!.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('webhooks/:id/ping')
  @HttpCode(HttpStatus.ACCEPTED)
  ping(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.integrations.ping(id, req.user!.id);
  }
}

/**
 * The public API: open, read-only endpoints for what anyone could see on
 * Mesh, and club endpoints for a club's own data with its API key.
 */
@ApiTags('public API')
@Controller('public')
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class PublicApiController {
  constructor(private readonly api: PublicApiService) {}

  @Get('events')
  @ApiOperation({ summary: 'Upcoming public events across clubs' })
  events(@Query() q: PublicEventsQueryDto) {
    return this.api.events(q);
  }

  @Get('events/:id')
  event(@Param('id', ParseUUIDPipe) id: string) {
    return this.api.event(id);
  }

  @Get('clubs')
  clubs(@Query() q: PublicClubsQueryDto) {
    return this.api.clubs(q.college);
  }

  @Get('clubs/:id')
  club(@Param('id', ParseUUIDPipe) id: string) {
    return this.api.club(id);
  }

  @Get('club')
  @UseGuards(ApiKeyGuard)
  @ApiSecurity('club-key')
  @ApiOperation({ summary: 'The club and scopes this key belongs to' })
  whoami(@Req() req: ApiKeyRequest) {
    return this.api.whoami(req.apiKey!.club_id, req.apiKey!.scopes);
  }

  @Get('club/events')
  @UseGuards(ApiKeyGuard)
  @RequiresScope('events:read')
  @ApiSecurity('club-key')
  clubEvents(@Req() req: ApiKeyRequest) {
    return this.api.clubEvents(req.apiKey!.club_id);
  }

  @Get('club/events/:id/registrations')
  @UseGuards(ApiKeyGuard)
  @RequiresScope('registrations:read')
  @ApiSecurity('club-key')
  registrations(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: ApiKeyRequest,
  ) {
    return this.api.registrations(req.apiKey!.club_id, id);
  }

  @Get('club/members')
  @UseGuards(ApiKeyGuard)
  @RequiresScope('members:read')
  @ApiSecurity('club-key')
  members(@Req() req: ApiKeyRequest) {
    return this.api.members(req.apiKey!.club_id);
  }
}
