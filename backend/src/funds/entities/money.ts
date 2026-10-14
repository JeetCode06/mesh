import type { ValueTransformer } from 'typeorm';

/** bigint paise columns arrive from Postgres as strings; amounts stay well within 2^53. */
export const paise: ValueTransformer = {
  to: (v: number | null | undefined) => v,
  from: (v: string | null) => (v === null ? null : Number(v)),
};

export type MoneyKind = 'income' | 'expense';
