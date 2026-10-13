import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ConnectionsService } from './connections.service';

@ApiTags('People')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard)
export class ConnectionsController {
  constructor(private readonly service: ConnectionsService) {}

  @Get('people/search')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Find people by name or roll number' })
  search(@Query('q') q: string = '', @Req() req: Request) {
    return this.service.search(q, req.user!.id);
  }

  @Get('people/:id')
  @ApiOperation({
    summary: "A person's profile; contact details only for connections",
  })
  profile(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.service.profile(id, req.user!.id);
  }

  @Get('connections')
  listConnected(@Req() req: Request) {
    return this.service.listConnected(req.user!.id);
  }

  @Get('connections/requests')
  @ApiOperation({ summary: 'Connection requests waiting on you' })
  listIncoming(@Req() req: Request) {
    return this.service.listIncoming(req.user!.id);
  }

  @Post('connections/:userId')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask to connect (accepts if they already asked)' })
  async request(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: Request,
  ) {
    return { connection: await this.service.request(req.user!.id, userId) };
  }

  @Post('connections/:userId/accept')
  @HttpCode(HttpStatus.OK)
  async accept(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: Request,
  ) {
    return { connection: await this.service.accept(req.user!.id, userId) };
  }

  @Delete('connections/:userId')
  @ApiOperation({ summary: 'Decline, cancel or remove a connection' })
  async remove(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() req: Request,
  ) {
    return { connection: await this.service.remove(req.user!.id, userId) };
  }
}
