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

  /**
   * Browsers can't attach the sign-in token to a plain link, so the web app
   * asks with `?link=1` and gets the signed URL back as JSON to open.
   */
  @Get('private/*path')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Redirects signed-in users to a private file' })
  privateFile(@Req() req: Request, @Res() res: Response) {
    return this.redirect('private', req, res, req.query.link === '1');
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
    asJson = false,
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
    if (asJson) {
      res.set('Cache-Control', 'no-store');
      res.json({
        success: true,
        statusCode: 200,
        data: { url },
        timestamp: new Date().toISOString(),
      });
      return;
    }
    // Browsers may reuse the redirect while the signed link is still valid.
    res.set('Cache-Control', `${area}, max-age=${SIGNED_TTL_SECONDS - 300}`);
    // Posters and logos show on the web app (another origin when it runs
    // apart from the API) and on clubs' own sites through the public API.
    if (area === 'public')
      res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.redirect(302, url);
  }
}
