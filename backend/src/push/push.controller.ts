import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PushService } from './push.service';
import {
  SubscribePushDto,
  UnsubscribePushDto,
} from './dto/push-subscription.dto';

@ApiTags('Push')
@ApiBearerAuth()
@Controller('push')
@UseGuards(JwtAuthGuard)
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('key')
  @ApiOperation({ summary: 'The key browsers subscribe with (null when off)' })
  key() {
    return { public_key: this.push.getPublicKey() };
  }

  @Post('subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Send my inbox notes to this browser' })
  async subscribe(@Req() req: Request, @Body() dto: SubscribePushDto) {
    await this.push.subscribe(req.user!.id, dto, req.headers['user-agent']);
  }

  @Delete('subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Stop sending to this browser' })
  async unsubscribe(@Req() req: Request, @Body() dto: UnsubscribePushDto) {
    await this.push.unsubscribe(req.user!.id, dto.endpoint);
  }
}
