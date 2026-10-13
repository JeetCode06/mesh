import { lookup } from 'dns/promises';
import { isIPv4, isIPv6 } from 'net';
import { BadRequestException } from '@nestjs/common';
import { publicFilesBase } from '../../upload/upload.service';
import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
  isURL,
} from 'class-validator';

// ---------------------------------------------------------------------------
// Private / reserved IPv4 CIDR ranges that must never be fetched
// These cover the AWS EC2 instance metadata endpoint (169.254.169.254),
// all RFC-1918 private ranges, loopback, and other reserved blocks.
// ---------------------------------------------------------------------------
const BLOCKED_IPV4_CIDRS: Array<{ network: number; mask: number }> = [
  '127.0.0.0/8', // Loopback
  '10.0.0.0/8', // RFC-1918 private
  '172.16.0.0/12', // RFC-1918 private
  '192.168.0.0/16', // RFC-1918 private
  '169.254.0.0/16', // Link-local — AWS/GCP/Azure metadata service
  '100.64.0.0/10', // Carrier-grade NAT (RFC 6598)
  '0.0.0.0/8', // "This" network
  '192.0.0.0/24', // IETF Protocol Assignments
  '192.0.2.0/24', // TEST-NET-1 (documentation)
  '198.51.100.0/24', // TEST-NET-2 (documentation)
  '203.0.113.0/24', // TEST-NET-3 (documentation)
  '224.0.0.0/4', // Multicast
  '240.0.0.0/4', // Reserved (future use)
  '255.255.255.255/32', // Broadcast
].map((cidr) => {
  const [rangePart, bitsPart] = cidr.split('/');
  const bits = parseInt(bitsPart, 10);
  return {
    network: ipv4ToInt(rangePart),
    // Unsigned right-shift produces a 32-bit unsigned mask
    mask: bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0,
  };
});

// ---------------------------------------------------------------------------
// IPv6 prefixes that must never be fetched
// ---------------------------------------------------------------------------
const BLOCKED_IPV6_PREFIXES = [
  '::1', // Loopback
  '::ffff:', // IPv4-mapped addresses (covers all IPv4 ranges above)
  'fc', // Unique local (fc00::/7)
  'fd', // Unique local (fd00::/8)
  'fe80', // Link-local (fe80::/10)
  'fe90', // Link-local
  'fea0', // Link-local
  'feb0', // Link-local
];

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function ipv4ToInt(ip: string): number {
  return ip
    .split('.')
    .reduce((acc, octet) => ((acc << 8) | parseInt(octet, 10)) >>> 0, 0);
}

function isBlockedIPv4(ip: string): boolean {
  if (!isIPv4(ip)) return false;
  const int = ipv4ToInt(ip);
  return BLOCKED_IPV4_CIDRS.some(
    ({ network, mask }) => (int & mask) === (network & mask),
  );
}

function isBlockedIPv6(ip: string): boolean {
  if (!isIPv6(ip)) return false;
  const lower = ip.toLowerCase();
  // ::1 exact match for loopback
  if (lower === '::1') return true;
  // IPv4-mapped: ::ffff:10.x.x.x etc — block all of them
  if (lower.startsWith('::ffff:')) return true;
  // Check prefix-based blocks
  return BLOCKED_IPV6_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function isBlockedIp(ip: string): boolean {
  return isBlockedIPv4(ip) || isBlockedIPv6(ip);
}

// ---------------------------------------------------------------------------
// Synchronous URL structure validation (for DTO decorators)
//
// Checks that:
//   1. The URL is syntactically valid
//   2. The protocol is https:
//   3. The hostname does not look like a bare IP in a blocked range
//      (full DNS resolution happens at fetch time — see validateBeforeFetch)
// ---------------------------------------------------------------------------

/**
 * Returns true if the URL passes basic SSRF safety checks.
 * This is intentionally conservative — if anything looks wrong, it returns false.
 */
export function isSafeHttpsUrl(raw: string): boolean {
  // Files Mesh itself serves are always fine, wherever it runs.
  if (raw.startsWith(publicFilesBase())) return true;

  // Must pass class-validator's own URL check with https-only
  if (
    !isURL(raw, {
      protocols: ['https'],
      require_protocol: true,
      require_tld: true, // blocks bare IPs (they have no TLD)
      allow_underscores: false,
    })
  ) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;

  const host = parsed.hostname;

  // If the hostname is already a bare IP, block it if it's in a blocked range.
  // isURL with require_tld:true would have caught most raw IPs, but an attacker
  // might try to use a domain that resolves to a private IP — that case is
  // caught by validateBeforeFetch() at request time.
  if (isIPv4(host) && isBlockedIPv4(host)) return false;
  if (isIPv6(host) && isBlockedIPv6(host)) return false;

  return true;
}

// ---------------------------------------------------------------------------
// Async pre-fetch DNS resolution check
//
// Call this immediately before any server-side HTTP request to a user-supplied
// URL. It resolves the hostname to an IP and verifies the IP is not in any
// blocked range. This catches the "domain that resolves to 169.254.169.254"
// attack vector which the synchronous check cannot catch.
//
// Usage:
//   await validateBeforeFetch(url);  // throws BadRequestException if unsafe
//   const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
// ---------------------------------------------------------------------------

/**
 * Resolves the URL's hostname to an IP address and throws BadRequestException
 * if the resolved IP is in any blocked range. Returns the resolved IP for use
 * in DNS pinning during the actual fetch (prevents DNS-rebinding attacks).
 *
 * @throws BadRequestException if the URL is structurally unsafe or resolves
 *         to a private/reserved IP address.
 * @returns The resolved IP address for DNS pinning
 */
export async function validateBeforeFetch(raw: string): Promise<string> {
  // First run the synchronous structural check
  if (!isSafeHttpsUrl(raw)) {
    throw new BadRequestException(
      'URL must be a valid HTTPS address pointing to a publicly accessible host.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new BadRequestException('Invalid URL.');
  }

  const hostname = parsed.hostname;

  // If it's already a bare IP (should be rare given require_tld:true above,
  // but defensive), check it directly without a DNS round-trip.
  if (isIPv4(hostname) || isIPv6(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new BadRequestException(
        'URL resolves to a private or reserved IP address.',
      );
    }
    return hostname;
  }

  // Resolve the hostname. Use a single lookup (family: 0 = any).
  // A 2-second timeout prevents the server from hanging on a slow DNS server.
  let resolvedIp: string;
  try {
    const result = await Promise.race<{ address: string }>([
      lookup(hostname, { family: 0 }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('DNS lookup timed out')), 2_000),
      ),
    ]);
    resolvedIp = result.address;
  } catch {
    // DNS failure (NXDOMAIN, timeout, etc.) — refuse the request.
    // Better to fail safe than to allow an unresolvable host through.
    throw new BadRequestException(
      'URL hostname could not be resolved. Ensure the URL points to a publicly accessible server.',
    );
  }

  if (isBlockedIp(resolvedIp)) {
    throw new BadRequestException(
      'URL resolves to a private or reserved IP address.',
    );
  }

  // Return resolved IP for DNS pinning to prevent rebinding attacks
  return resolvedIp;
}

// ---------------------------------------------------------------------------
// Custom class-validator decorator: @IsSafeHttpsUrl()
//
// Apply this to any DTO field that will be stored and potentially fetched
// server-side (posterUrl, proofUrl, template image URLs).
//
// This performs the SYNCHRONOUS check only. The async DNS check must be
// performed explicitly at fetch time via validateBeforeFetch().
// ---------------------------------------------------------------------------

/**
 * Validates that the field is a syntactically valid HTTPS URL that does not
 * point directly to a private/reserved IP address.
 *
 * For fields where the server will fetch the URL (e.g. certificate template
 * images), also call validateBeforeFetch(url) before the actual fetch call.
 */
export function IsSafeHttpsUrl(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string): void {
    registerDecorator({
      name: 'isSafeHttpsUrl',
      target: (object as { constructor: new (...args: any[]) => object })
        .constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown, _args: ValidationArguments): boolean {
          if (typeof value !== 'string') return false;
          return isSafeHttpsUrl(value);
        },
        defaultMessage(_args: ValidationArguments): string {
          return 'URL must be a valid, publicly accessible HTTPS URL.';
        },
      },
    });
  };
}
