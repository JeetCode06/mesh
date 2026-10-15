import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

/**
 * S.7 — RazorpayIpGuard
 *
 * Defence-in-depth for POST /payments/razorpay/webhook. The HMAC signature check is the
 * primary security control; this guard is a secondary layer that rejects
 * requests that don't originate from Razorpay's published IP ranges before the
 * HMAC computation is even attempted.
 *
 * Benefits:
 *   - Prevents unknown parties from probing the webhook endpoint
 *   - Eliminates timing-attack surface on the HMAC comparison for non-Razorpay sources
 *   - Provides a clear log entry when unexpected IPs hit the webhook
 *
 * Configuration:
 *   Set RAZORPAY_WEBHOOK_IPS in .env as a comma-separated list of allowed CIDRs
 *   or exact IPs from Razorpay's published ranges:
 *   https://razorpay.com/docs/webhooks/
 *
 *   Example:
 *     RAZORPAY_WEBHOOK_IPS=52.76.117.248,52.76.117.0/24
 *
 *   If RAZORPAY_WEBHOOK_IPS is not set, the guard logs a warning and allows
 *   the request through (fail-open for dev environments where Razorpay IPs
 *   are not configured). In production, always set this env var.
 *
 * Important: This guard reads X-Forwarded-For when present (set by load
 * balancers / reverse proxies). Ensure your proxy is configured to set this
 * header correctly and strip any client-supplied X-Forwarded-For headers.
 */
@Injectable()
export class RazorpayIpGuard implements CanActivate {
  private readonly logger = new Logger(RazorpayIpGuard.name);
  private readonly allowedRanges: string[];

  constructor(private readonly configService: ConfigService) {
    const raw = this.configService.get<string>('RAZORPAY_WEBHOOK_IPS') ?? '';
    this.allowedRanges = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  canActivate(context: ExecutionContext): boolean {
    // If no IPs are configured, warn and allow through (dev/test convenience).
    // In production this env var must always be set.
    if (this.allowedRanges.length === 0) {
      this.logger.warn(
        'RAZORPAY_WEBHOOK_IPS not configured — skipping IP check. ' +
          'Set this env var in production to restrict webhook access to Razorpay IPs only.',
      );
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    const remoteIp = this.extractIp(req);

    if (!remoteIp) {
      this.logger.warn(
        'Webhook request has no detectable source IP — rejecting',
      );
      throw new ForbiddenException(
        'Webhook source IP could not be determined.',
      );
    }

    const allowed = this.isAllowed(remoteIp);

    if (!allowed) {
      this.logger.warn(
        `Webhook request from unauthorised IP: ${remoteIp}. ` +
          `Allowed ranges: ${this.allowedRanges.join(', ')}`,
      );
      throw new ForbiddenException(
        'Webhook request from unauthorised IP address.',
      );
    }

    return true;
  }

  /**
   * Extracts the real client IP. Checks X-Forwarded-For first (set by
   * ALB / nginx / Cloudflare), falls back to socket remoteAddress.
   *
   * Only trust X-Forwarded-For from known proxy IPs to prevent spoofing.
   */
  private extractIp(req: Request): string | undefined {
    const remoteAddr = req.socket?.remoteAddress;
    const forwarded = req.headers['x-forwarded-for'];

    // Only trust X-Forwarded-For if it comes from a trusted proxy (127.0.0.1, ::1, or private IPs)
    const isTrustedProxy =
      remoteAddr &&
      (remoteAddr === '127.0.0.1' ||
        remoteAddr === '::1' ||
        remoteAddr === '::ffff:127.0.0.1' ||
        remoteAddr.startsWith('10.') ||
        remoteAddr.startsWith('172.') ||
        remoteAddr.startsWith('192.168.'));

    if (forwarded && isTrustedProxy) {
      // X-Forwarded-For can be a comma-separated chain — the leftmost is the
      // original client, which is what we want.
      const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
        .split(',')[0]
        ?.trim();
      if (first) return first;
    }

    // If X-Forwarded-For came from untrusted source, use direct connection IP
    return remoteAddr;
  }

  /**
   * Checks whether `ip` is in `allowedRanges`.
   * Supports both exact IP matches and simple /N prefix-length CIDRs.
   */
  private isAllowed(ip: string): boolean {
    // Normalise IPv6-mapped IPv4 addresses (::ffff:1.2.3.4 → 1.2.3.4)
    const normalised = ip.startsWith('::ffff:') ? ip.slice(7) : ip;

    return this.allowedRanges.some((range) => {
      if (range.includes('/')) {
        return this.ipInCidr(normalised, range);
      }
      return normalised === range;
    });
  }

  /**
   * Returns true if `ip` falls within the given `cidr` (e.g. "52.76.0.0/16").
   * Only supports IPv4 CIDRs. IPv6 ranges are not needed for Razorpay.
   */
  private ipInCidr(ip: string, cidr: string): boolean {
    const [rangePart, bitsPart] = cidr.split('/');
    if (!rangePart || !bitsPart) return false;

    const bits = parseInt(bitsPart, 10);
    if (isNaN(bits) || bits < 0 || bits > 32) return false;

    const ipInt = this.ipv4ToInt(ip);
    const netInt = this.ipv4ToInt(rangePart);

    if (ipInt === null || netInt === null) return false;

    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (ipInt & mask) === (netInt & mask);
  }

  private ipv4ToInt(ip: string): number | null {
    const parts = ip.split('.');
    if (parts.length !== 4) return null;
    let result = 0;
    for (const part of parts) {
      const n = parseInt(part, 10);
      if (isNaN(n) || n < 0 || n > 255) return null;
      result = ((result << 8) | n) >>> 0;
    }
    return result;
  }
}
