import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OperatorGuard } from './operator.guard';
import { OperatorsService } from './operators.service';

@ApiTags('operators')
@ApiBearerAuth()
@Controller('operators')
@UseGuards(JwtAuthGuard)
export class OperatorsController {
  constructor(private readonly operators: OperatorsService) {}

  @Get('me')
  @ApiOperation({ summary: 'Whether the signed-in user is an operator' })
  me(@Req() req: Request) {
    return { is_operator: this.operators.isOperator(req.user!.email) };
  }

  @Post('users/:userId/revoke-sessions')
  @UseGuards(OperatorGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign a user out of all sessions' })
  revokeSessions(
    @Req() req: Request,
    @Param('userId', ParseUUIDPipe) userId: string,
  ) {
    return this.operators.revokeSessions(userId, req.user!.id, req.ip);
  }
}
