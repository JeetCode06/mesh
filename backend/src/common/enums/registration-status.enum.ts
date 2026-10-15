// Single source of truth for registration status strings.
// Import this enum everywhere instead of using hardcoded strings.
// This fixes the critical bug where scan.service used lowercase
// but registrations were stored as uppercase, breaking all QR scans.
export enum RegistrationStatus {
  PENDING = 'PENDING', // paid event: waiting for a Razorpay payment
  AWAITING_APPROVAL = 'AWAITING_APPROVAL', // event requires organiser approval
  REJECTED = 'REJECTED', // organiser declined the registration
  PENDING_PAYMENT = 'PENDING_PAYMENT', // seat held while a direct UPI payment is checked
  CONFIRMED = 'CONFIRMED',
  ATTENDED = 'ATTENDED',
  NO_SHOW = 'NO_SHOW', // Block 2: no-show cron sets this
  CANCELLED = 'CANCELLED',
}
