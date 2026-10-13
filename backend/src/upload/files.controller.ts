import {
  BadRequestException,
  Controller,
  Get,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { UploadService } from './upload.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

const SIGNED_TTL_SECONDS = 60 * 60;

/**
 * Stored files are private in the bucket; these routes redirect to a
 * short-lived signed link. Public files (posters, logos, banners) are open
 * to anyone; private ones (proofs, form attachments) need a signed-in user.
 */
@ApiTags('Upload')
@Controller('files')
export class FilesController {
  constructor(private readonly uploadService: UploadService) {}

  @Get('private/*path')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Redirects signed-in users to a private file' })
  privateFile(@Req() req: Request, @Res() res: Response) {
    return this.redirect('private', req, res);
  }

  @Get('public/*path')
  @ApiOperation({
    summary: 'Redirects to a short-lived link for a public file',
  })
  publicFile(@Req() req: Request, @Res() res: Response) {
    return this.redirect('public', req, res);
  }

  private async redirect(
    area: 'public' | 'private',
    req: Request,
    res: Response,
  ) {
    const raw = (req.params as Record<string, string | string[]>).path;
    const rest = Array.isArray(raw) ? raw.join('/') : raw;
    if (!rest || rest.split('/').some((p) => p === '..' || p === '')) {
      throw new BadRequestException('Bad file path');
    }
    const url = await this.uploadService.getSignedUrl(
      `${area}/${rest}`,
      SIGNED_TTL_SECONDS,
    );
    // Browsers may reuse the redirect while the signed link is still valid.
    res.set('Cache-Control', `${area}, max-age=${SIGNED_TTL_SECONDS - 300}`);
    res.redirect(302, url);
  }
}
