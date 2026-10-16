/**
 * Email providers anyone can sign up with. Addresses on these never make or
 * join a college; their owners can still register for events as guests.
 */
const PERSONAL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.in',
  'ymail.com',
  'outlook.com',
  'outlook.in',
  'hotmail.com',
  'live.com',
  'live.in',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'rediffmail.com',
  'zoho.com',
  'zohomail.in',
  'yandex.com',
  'gmx.com',
  'mail.com',
  'tutanota.com',
  'fastmail.com',
]);

export function isPersonalDomain(domain: string): boolean {
  return PERSONAL_DOMAINS.has(domain.toLowerCase());
}
