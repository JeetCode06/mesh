import { Injectable, NestMiddleware, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response, NextFunction } from 'express';

/**
 * Reads X-App-Version header and rejects requests from outdated mobile apps.
 * Returns 426 Upgrade Required with APP_VERSION_TOO_OLD error code.
 *
 * Only applied to mobile-facing routes (not admin or webhook routes).
 * If header is missing, request passes through (web clients, Postman, etc.).
 */
@Injectable()
export class AppVersionMiddleware implements NestMiddleware {
  private readonly minVersion: string | null;

  constructor(private readonly configService: ConfigService) {
    this.minVersion = this.configService.get<string>('MIN_APP_VERSION') ?? null;
  }

  use(req: Request, res: Response, next: NextFunction): void {
    if (!this.minVersion) {
      next();
      return;
    }

    const appVersion = req.headers['x-app-version'] as string | undefined;

    // No header = not a mobile client — let through
    if (!appVersion) {
      next();
      return;
    }

    if (this.isVersionBelow(appVersion, this.minVersion)) {
      const UPGRADE_REQUIRED = 426;
      res.status(UPGRADE_REQUIRED).json({
        success: false,
        errorCode: 'APP_VERSION_TOO_OLD',
        message: `App version ${appVersion} is no longer supported. Please update to ${this.minVersion} or later.`,
        statusCode: UPGRADE_REQUIRED,
        minimumVersion: this.minVersion,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    next();
  }

  /**
   * Simple semver comparison: returns true if `current` < `minimum`.
   * Handles x.y.z format. Non-numeric segments treated as 0.
   */
  private isVersionBelow(current: string, minimum: string): boolean {
    const cur = current.split('.').map(Number);
    const min = minimum.split('.').map(Number);

    for (let i = 0; i < 3; i++) {
      const c = cur[i] || 0;
      const m = min[i] || 0;
      if (c < m) return true;
      if (c > m) return false;
    }
    return false;
  }
}
