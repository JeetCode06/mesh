/**
 * single source of truth for certificate-related TTL constants.
 *
 * Previously EMAIL_CERT_URL_TTL_SECONDS was defined in certificates.service.ts
 * and EMAIL_CERT_TTL_SECONDS (same value, different name) was defined in
 * certificate.processor.ts. Both are now removed in favour of this export.
 *
 * Import in both files:
 *   import { EMAIL_CERT_URL_TTL_SECONDS } from './certificates.constants';
 */

/** TTL for signed certificate URLs sent in emails. 7 days. */
export const EMAIL_CERT_URL_TTL_SECONDS = 7 * 24 * 60 * 60; // 604800
