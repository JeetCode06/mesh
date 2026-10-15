import { EntityManager } from 'typeorm';
import {
  ClubMembership,
  CORE_ROLES,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';

/**
 * Whether someone helps run an event: they hold one of `roles` in the host
 * club or in a club that accepted an invitation to co-host it. Organiser
 * checks across modules go through here so co-hosting works everywhere.
 */
export function isEventOrganiser(
  manager: EntityManager,
  event: { id: string; club_id: string },
  userId: string,
  roles: MembershipRole[] = CORE_ROLES,
): Promise<boolean> {
  return manager
    .getRepository(ClubMembership)
    .createQueryBuilder('m')
    .where('m.user_id = :userId', { userId })
    .andWhere('m.deleted_at IS NULL')
    .andWhere('m.role IN (:...roles)', { roles })
    .andWhere(
      `(m.club_id = :host OR m.club_id IN (
         SELECT c.club_id FROM event_cohosts c
          WHERE c.event_id = :eventId AND c.status = 'accepted'))`,
      { host: event.club_id, eventId: event.id },
    )
    .getExists();
}

/** Whether someone belongs, in any role, to the host club or a co-host. */
export function isEventClubMember(
  manager: EntityManager,
  event: { id: string; club_id: string },
  userId: string,
): Promise<boolean> {
  return isEventOrganiser(
    manager,
    event,
    userId,
    Object.values(MembershipRole),
  );
}

/** The host club and every club that accepted co-hosting. */
export async function organiserClubIds(
  manager: EntityManager,
  event: { id: string; club_id: string },
): Promise<string[]> {
  const rows: Array<{ club_id: string }> = await manager.query(
    `SELECT club_id FROM event_cohosts WHERE event_id = $1 AND status = 'accepted'`,
    [event.id],
  );
  return [event.club_id, ...rows.map((r) => r.club_id)];
}
