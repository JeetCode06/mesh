import {
  Body,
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
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { LibraryService } from './library.service';
import {
  LibraryQueryDto,
  PublishTemplateDto,
  UseTemplateDto,
} from './dto/library.dto';

@ApiTags('library')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard)
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get('library')
  list(@Query() q: LibraryQueryDto) {
    return this.library.list(q);
  }

  @Get('library/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.library.get(id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('clubs/:clubId/library')
  publish(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: PublishTemplateDto,
    @Req() req: Request,
  ) {
    return this.library.publish(clubId, dto, req.user!.id);
  }

  @Post('library/:id/use')
  @HttpCode(HttpStatus.OK)
  use(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UseTemplateDto,
    @Req() req: Request,
  ) {
    return this.library.use(id, dto, req.user!.id);
  }

  @Delete('library/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.library.remove(id, req.user!.id);
  }
}
