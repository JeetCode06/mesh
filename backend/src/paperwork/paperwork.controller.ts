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
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PaperworkService } from './paperwork.service';
import {
  AddPaperworkDto,
  ApplyKitDto,
  SaveKitDto,
  UpdatePaperworkDto,
} from './dto/paperwork.dto';
import { LETTER_FIELDS } from './paperwork-kit';

@ApiTags('paperwork')
@ApiBearerAuth()
@Controller()
@UseGuards(JwtAuthGuard)
export class PaperworkController {
  constructor(private readonly paperwork: PaperworkService) {}

  // ── Kits ──

  @Get('clubs/:clubId/paperwork-kits')
  @ApiOperation({ summary: 'The college’s starter kits and the club’s own' })
  async listKits(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Req() req: Request,
  ) {
    return {
      ...(await this.paperwork.listKits(clubId, req.user!.id)),
      letter_fields: LETTER_FIELDS,
    };
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('clubs/:clubId/paperwork-kits')
  createKit(
    @Param('clubId', ParseUUIDPipe) clubId: string,
    @Body() dto: SaveKitDto,
    @Req() req: Request,
  ) {
    return this.paperwork.createKit(clubId, dto, req.user!.id);
  }

  @Put('paperwork-kits/:id')
  updateKit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveKitDto,
    @Req() req: Request,
  ) {
    return this.paperwork.updateKit(id, dto, req.user!.id);
  }

  @Delete('paperwork-kits/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteKit(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.paperwork.deleteKit(id, req.user!.id);
  }

  // ── An event's paperwork ──

  @Get('events/:id/paperwork')
  @ApiOperation({
    summary: 'What the event needs signed, and how far along it is',
  })
  getForEvent(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.paperwork.getForEvent(id, req.user!.id);
  }

  @Post('events/:id/paperwork/apply-kit')
  applyKit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApplyKitDto,
    @Req() req: Request,
  ) {
    return this.paperwork.applyKit(id, dto.kit_id, req.user!.id);
  }

  @Post('events/:id/paperwork')
  addItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddPaperworkDto,
    @Req() req: Request,
  ) {
    return this.paperwork.addItem(id, dto, req.user!.id);
  }

  @Patch('paperwork/:itemId')
  updateItem(
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdatePaperworkDto,
    @Req() req: Request,
  ) {
    return this.paperwork.updateItem(itemId, dto, req.user!.id);
  }

  @Delete('paperwork/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeItem(
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Req() req: Request,
  ) {
    return this.paperwork.removeItem(itemId, req.user!.id);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('paperwork/:itemId/letter')
  @ApiOperation({ summary: 'The item’s letter, filled in, as a printable PDF' })
  async letter(
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { pdf, filename } = await this.paperwork.letter(itemId, req.user!.id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(pdf.length),
    });
    res.end(pdf);
  }
}
