import { BadRequestException } from '@nestjs/common';

/** Optional parts of Mesh a club can switch on or off for itself. */
export enum ClubModule {
  RECRUITMENT = 'recruitment',
  POLLS = 'polls',
  VOLUNTEERS = 'volunteers',
  CERTIFICATES = 'certificates',
  PHOTOS = 'photos',
  FUNDS = 'funds',
  PAPERWORK = 'paperwork',
}

/** Modules on by default for a new club. */
export const DEFAULT_MODULES: Record<ClubModule, boolean> = {
  [ClubModule.RECRUITMENT]: true,
  [ClubModule.POLLS]: true,
  [ClubModule.VOLUNTEERS]: true,
  [ClubModule.CERTIFICATES]: true,
  [ClubModule.PHOTOS]: false,
  [ClubModule.FUNDS]: false,
  [ClubModule.PAPERWORK]: true,
};

export interface ClubLink {
  label: string;
  url: string;
}

/** Per-club configuration, stored as JSON on the club. */
export interface ClubSettings {
  modules?: Partial<Record<ClubModule, boolean>>;
  tagline?: string;
  /** Accent colour, #rrggbb. */
  color?: string;
  banner_url?: string;
  links?: ClubLink[];
  /** UPI address registration fees are paid to (see club funds). */
  upi_id?: string;
}

/** Whether a module is on for a club, falling back to the defaults. */
export function isModuleEnabled(
  settings: ClubSettings | null | undefined,
  module: ClubModule,
): boolean {
  return settings?.modules?.[module] ?? DEFAULT_MODULES[module];
}

const MODULE_NAMES: Record<ClubModule, string> = {
  [ClubModule.RECRUITMENT]: 'recruitment',
  [ClubModule.POLLS]: 'polls',
  [ClubModule.VOLUNTEERS]: 'volunteer stations',
  [ClubModule.CERTIFICATES]: 'certificates',
  [ClubModule.PHOTOS]: 'photos',
  [ClubModule.FUNDS]: 'club funds',
  [ClubModule.PAPERWORK]: 'paperwork',
};

/** Refuses the request when the club has switched the module off. */
export function assertModuleEnabled(
  settings: ClubSettings | null | undefined,
  module: ClubModule,
): void {
  if (!isModuleEnabled(settings, module)) {
    throw new BadRequestException(
      `This club has ${MODULE_NAMES[module]} turned off.`,
    );
  }
}
