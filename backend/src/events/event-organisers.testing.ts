import type { EntityManager } from 'typeorm';
import {
  ClubMembership,
  CORE_ROLES,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';

/**
 * A stand-in for event-organisers.ts in unit tests: organisers are decided
 * by the test's own membership mock for the host club, as before co-hosting.
 *
 *   jest.mock('../events/event-organisers', () =>
 *     jest.requireActual('../events/event-organisers.testing').fakeOrganisers(),
 *   );
 *   beforeEach(() => (organiserTesting.membershipRepo = mockMembershipRepo));
 */
type FindOne = {
  findOne: (q: unknown) => Promise<{ role: MembershipRole } | null>;
};

export const organiserTesting: { membershipRepo: FindOne | null } = {
  membershipRepo: null,
};

function repoFor(manager: EntityManager | undefined): FindOne {
  const fromManager =
    typeof manager?.getRepository === 'function'
      ? (manager.getRepository(ClubMembership) as unknown as FindOne)
      : null;
  const repo = fromManager ?? organiserTesting.membershipRepo;
  if (!repo) throw new Error('Set organiserTesting.membershipRepo in the test');
  return repo;
}

export function fakeOrganisers() {
  return {
    isEventOrganiser: async (
      manager: EntityManager,
      event: { id: string; club_id: string },
      userId: string,
      roles: MembershipRole[] = CORE_ROLES,
    ) => {
      const m = await repoFor(manager).findOne({
        where: { club_id: event.club_id, user_id: userId },
      });
      return !!m && roles.includes(m.role);
    },
    isEventClubMember: async (
      manager: EntityManager,
      event: { id: string; club_id: string },
      userId: string,
    ) =>
      !!(await repoFor(manager).findOne({
        where: { club_id: event.club_id, user_id: userId },
      })),
    organiserClubIds: (_m: unknown, event: { club_id: string }) =>
      Promise.resolve([event.club_id]),
  };
}
