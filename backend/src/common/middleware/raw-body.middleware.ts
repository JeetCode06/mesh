import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { ConfigService } from '@nestjs/config';

// This middleware captures the raw body buffer for the Razorpay webhook route.
// Razorpay requires the raw bytes to verify the HMAC signature.
// We attach it to req.rawBody so payments.controller can pass it to the service.
@Injectable()
export class RawBodyMiddleware implements NestMiddleware {
  constructor(private readonly configService: ConfigService) {}

  getMaxBodySize(): number {
    // Environment values are strings; anything unusable falls back to 1 MB.
    const configured = Number(
      this.configService.get<string>('RAW_BODY_MAX_SIZE'),
    );
    return Number.isFinite(configured) && configured > 0
      ? configured
      : 1024 * 1024;
  }

  use(req: Request, res: Response, next: NextFunction) {
    // check content-type before processing (handle charset variations like application/json; charset=utf-8)
    const contentType = req.headers?.['content-type'] || '';
    if (contentType && !contentType.startsWith('application/json')) {
      return next();
    }

    // Make MAX_BODY_SIZE configurable via environment (default 1MB)
    const MAX_BODY_SIZE = this.getMaxBodySize();
    let size = 0;

    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_SIZE) {
        res.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      (req as any).rawBody = Buffer.concat(chunks);
      // Also parse as JSON so req.body is available
      try {
        (req as any).body = JSON.parse((req as any).rawBody.toString());
      } catch {
        (req as any).body = {};
      }
      next();
    });
    req.on('error', () => {
      res.destroy();
    });
    // Prevent body-parser from overwriting req.body after we set it
    (req as any)._rawBodyParsed = true;
  }
}
