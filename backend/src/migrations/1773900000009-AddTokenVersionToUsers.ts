import { MigrationInterface } from 'typeorm';

/**
 * Intentionally empty. token_version is added by
 * AddTokenVersionToUsers1773318021995; this duplicate stays so databases that
 * already recorded it keep a consistent migration history, and so reverting
 * it no longer drops a column the earlier migration owns.
 */
export class AddTokenVersionToUsers1773900000009 implements MigrationInterface {
  name = 'AddTokenVersionToUsers1773900000009';

  public async up(): Promise<void> {}

  public async down(): Promise<void> {}
}
