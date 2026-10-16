import type { CollegeProfile } from './colleges.service';

/**
 * A stand-in for CollegesService in unit tests: every user, club and email
 * belongs to one college with the given details.
 *
 *   { provide: CollegesService, useValue: fakeColleges({ departments: {...} }) }
 */
// Loose on purpose: tests set only the parts they're about.
export function fakeColleges(
  overrides: Partial<Record<keyof CollegeProfile, unknown>> = {},
) {
  const profile: CollegeProfile = {
    id: 'college-1',
    slug: 'test',
    name: 'Test College',
    short_name: 'TC',
    timezone: 'Asia/Kolkata',
    is_verified: true,
    email_domains: ['example.edu'],
    roll_number_pattern: null,
    programmes: {},
    departments: {},
    paperwork_kits: [],
    activity_points: null,
    ...(overrides as Partial<CollegeProfile>),
  };
  return {
    profile: jest.fn().mockResolvedValue(profile),
    forClub: jest.fn().mockResolvedValue(profile),
    forUser: jest.fn().mockResolvedValue(profile),
    forEmail: jest.fn((email: string) =>
      Promise.resolve(
        profile.email_domains.includes(email.split('@').pop() ?? '')
          ? profile
          : null,
      ),
    ),
    bySlug: jest.fn().mockResolvedValue(null),
    addForDomain: jest.fn((domain: string, details: { name: string }) =>
      Promise.resolve({
        ...profile,
        id: 'college-new',
        name: details.name,
        email_domains: [domain],
        is_verified: false,
      }),
    ),
    setCreatorIfUnset: jest.fn().mockResolvedValue(undefined),
    bootCollegeId: profile.id,
  };
}
