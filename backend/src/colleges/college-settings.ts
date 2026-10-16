import type { CollegeConfig } from './college-config.schema';

/**
 * What differs between colleges beyond their name and domains. Every part is
 * optional: a college a student just added has none of it, and Mesh works.
 */
export type CollegeSettings = Partial<
  Pick<
    CollegeConfig,
    'programmes' | 'departments' | 'paperwork_kits' | 'activity_points'
  >
>;

/** A college's settings with the empty defaults filled in. */
export function settingsOf(settings: CollegeSettings | null | undefined) {
  return {
    programmes: settings?.programmes ?? {},
    departments: settings?.departments ?? {},
    paperwork_kits: settings?.paperwork_kits ?? [],
    activity_points: settings?.activity_points ?? null,
  };
}
