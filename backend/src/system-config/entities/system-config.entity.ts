import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * Mirrors the system_config table created by migration
 * 1773900000004-CreateSystemConfig.
 *
 * key is the primary key — we always look up by key, never by surrogate id.
 * value is TEXT so the caller decides how to parse it (boolean string, semver,
 * JSON, etc.) — avoids Postgres casting complexity.
 *
 * Pre-seeded rows:
 *   maintenance_mode  → 'false'
 *   min_app_version   → '1.0.0'
 */
@Entity('system_config')
export class SystemConfig {
  @PrimaryColumn({ length: 100 })
  key: string;

  @Column({ type: 'text' })
  value: string;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
