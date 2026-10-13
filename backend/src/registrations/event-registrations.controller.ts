import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RegistrationsService } from './registrations.service';

class ReviewRegistrationDto {
  @IsBoolean()
  approve!: boolean;
}

/** An event's registrations, for the organising club's leads and core team. */
@ApiTags('Registrations')
@ApiBearerAuth()
@Controller('events/:eventId/registrations')
@UseGuards(JwtAuthGuard)
export class EventRegistrationsController {
  constructor(private readonly registrations: RegistrationsService) {}

  @Get()
  @ApiOperation({ summary: 'Registrants with their form answers' })
  list(@Param('eventId', ParseUUIDPipe) eventId: string, @Req() req: Request) {
    return this.registrations.listForOrganiser(eventId, req.user!.id);
  }

  @Patch(':registrationId/review')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'Approve or reject a registration' })
  review(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('registrationId', ParseUUIDPipe) registrationId: string,
    @Body() dto: ReviewRegistrationDto,
    @Req() req: Request,
  ) {
    return this.registrations.review(
      eventId,
      registrationId,
      dto.approve,
      req.user!.id,
    );
  }
}
