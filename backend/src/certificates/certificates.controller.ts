import {
  Patch,
  Controller,
  Post,
  Get,
  Param,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Body,
  ParseUUIDPipe,
  BadRequestException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Request, Response } from 'express';
import {
  ApiTags,
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
} from '@nestjs/swagger';

import { CertificatesService } from './certificates.service';
import { UploadService } from '../upload/upload.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Certificates')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('certificates')
export class CertificatesController {
  constructor(
    private readonly certificatesService: CertificatesService,
    private readonly uploadService: UploadService,
  ) {}

  // ---------------------------------------------------------------------------
  // Template management
  // ---------------------------------------------------------------------------

  // rate limit certificate template uploads to prevent abuse
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('template/:eventId')
  @ApiOperation({
    summary: 'Upload certificate template for an event (Club Lead only)',
    description:
      'Multipart form upload. Send the template PNG/JPEG/WebP as the `template` field and ' +
      'a JSON array of field configs as the `fields` string field.',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('template', { storage: memoryStorage() }))
  createTemplate(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('fields') fieldsJson: string,
    @Req() req: Request,
  ) {
    return this.certificatesService.createTemplate(
      eventId,
      file,
      fieldsJson,
      req.user!.id,
    );
  }

  @Get('template/:eventId')
  @ApiOperation({
    summary: 'Get the certificate template config for an event',
    description:
      'Returns the template config including a 24-hour signed URL for the template image.',
  })
  getTemplate(@Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.certificatesService.getTemplate(eventId);
  }

  // ---------------------------------------------------------------------------
  // Preview
  // ---------------------------------------------------------------------------

  @Get('preview/:eventId')
  @ApiOperation({
    summary: 'Preview certificate as PDF with your own data (Club Lead only)',
    description:
      'Returns a PDF file inline. Use this to check field positions before ' +
      'generating certificates for all attendees.',
  })
  async previewCertificate(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const pdfBuffer = await this.certificatesService.generatePreview(
      eventId,
      req.user!.id,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      'inline; filename="certificate-preview.pdf"',
    );
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.send(pdfBuffer);
  }

  // ---------------------------------------------------------------------------
  // Generation
  // ---------------------------------------------------------------------------

  // rate limit certificate generation to prevent batch job spam
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('generate')
  @ApiOperation({
    summary:
      'Queue certificate generation for all attended registrations (Club Lead only)',
    description:
      'Only students whose QR was scanned at the door receive certificates. ' +
      'Returns a job_id to poll via GET /certificates/job/:jobId.',
  })
  generateForEvent(
    @Body('eventId', ParseUUIDPipe) eventId: string,
    @Req() req: Request,
  ) {
    return this.certificatesService.generateForEvent(eventId, req.user!.id);
  }

  // validate jobId parameter to prevent unbounded queries
  @Get('job/:jobId')
  @ApiOperation({ summary: 'Poll certificate generation job status' })
  getJobStatus(@Param('jobId') jobId: string) {
    if (!jobId || jobId.length > 100) {
      throw new BadRequestException(
        'Job ID must be between 1 and 100 characters',
      );
    }
    return this.certificatesService.getJobStatus(jobId);
  }

  // ---------------------------------------------------------------------------
  // Student profile
  // ---------------------------------------------------------------------------

  @Patch(':id/revoke')
  @ApiOperation({ summary: 'Withdraw or restore a certificate (club lead)' })
  setRevoked(
    @Param('id', ParseUUIDPipe) certId: string,
    @Body('revoked') revoked: boolean,
    @Req() req: Request,
  ) {
    return this.certificatesService.setRevoked(
      certId,
      revoked !== false,
      req.user!.id,
    );
  }

  @Get('my-certs')
  @ApiOperation({
    summary: 'Get all certificates earned by the current user',
    description:
      'certificate_url values are 24-hour pre-signed S3 URLs. ' +
      'Fetch a fresh list before the TTL expires, or use GET /certificates/:id/download ' +
      'for a permanent authenticated download link.',
  })
  getMyCertificates(@Req() req: Request) {
    return this.certificatesService.getMyCertificates(req.user!.id);
  }

  // ---------------------------------------------------------------------------
  // Authenticated proxy download — S3 key is never exposed to clients
  // ---------------------------------------------------------------------------

  @Get(':id/download')
  @ApiOperation({
    summary: 'Download a certificate PDF (owner only)',
    description:
      'Streams the certificate PDF directly from S3 through the server. ' +
      'The S3 URL is never revealed to the client. Only the certificate owner can call this. ' +
      'Use this for permanent deep-links in the Flutter app (unlike signed URLs, this ' +
      'link never expires as long as the JWT is valid).',
  })
  async downloadCertificate(
    @Param('id', ParseUUIDPipe) certId: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    // Ownership check + key extraction (throws ForbiddenException if not owner)
    const s3Key = await this.certificatesService.getCertificateForDownload(
      certId,
      req.user!.id,
    );

    // Stream from S3 — no S3 URL or key is ever sent to the client
    const { body, contentType, contentLength } =
      await this.uploadService.getObjectStream(s3Key);

    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="certificate.pdf"',
    );
    if (contentLength) res.setHeader('Content-Length', String(contentLength));

    // Handle client disconnecting mid-stream (e.g. user navigates away)
    req.on('close', () => body.destroy());

    body.pipe(res);
  }
}
