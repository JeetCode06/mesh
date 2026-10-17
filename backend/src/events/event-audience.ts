import { ForbiddenException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/** Who can come to an event. */
export enum EventAudience {
  /** Students of the host college (and of co-hosting clubs' colleges). */
  COLLEGE = 'college',
  /** Those, plus the colleges listed on the event. */
  COLLEGES = 'colleges',
  /** Anyone on Mesh. */
  OPEN = 'open',
}

type AudienceEvent = {
  id: string;
  college_id: string;
  audience: EventAudience;
  audience_college_ids: string[];
};

/**
 * The colleges whose students may come, or null when everyone may. A club
 * that co-hosts brings its college along.
 */
export async function audienceCollegeIds(
  manager: EntityManager,
  event: AudienceEvent,
): Promise<string[] | null> {
  if (event.audience === EventAudience.OPEN) return null;
  const rows: Array<{ college_id: string }> = await manager.query(
    `SELECT DISTINCT c.college_id FROM event_cohosts ec JOIN clubs c ON c.id = ec.club_id
      WHERE ec.event_id = $1 AND ec.status = 'accepted'`,
    [event.id],
  );
  const ids = new Set([event.college_id, ...rows.map((r) => r.college_id)]);
  if (event.audience === EventAudience.COLLEGES) {
    for (const id of event.audience_college_ids ?? []) ids.add(id);
  }
  return [...ids];
}

/** Whether someone may register: by their college, or anyone for open events. */
export async function canAttend(
  manager: EntityManager,
  event: AudienceEvent,
  userId: string,
): Promise<boolean> {
  const allowed = await audienceCollegeIds(manager, event);
  if (allowed === null) return true;
  const rows: Array<{ college_id: string | null }> = await manager.query(
    `SELECT college_id FROM users WHERE id = $1`,
    [userId],
  );
  const collegeId = rows[0]?.college_id;
  return !!collegeId && allowed.includes(collegeId);
}

export async function assertCanAttend(
  manager: EntityManager,
  event: AudienceEvent,
  userId: string,
): Promise<void> {
  if (!(await canAttend(manager, event, userId))) {
    throw new ForbiddenException(
      event.audience === EventAudience.COLLEGE
        ? "This event is only for its own college's students."
        : 'This event is not open to students of your college.',
    );
  }
}

/**
 * A SQL condition for lists: events the student of college `:viewerCollege`
 * may come to. `e` is the events alias.
 */
export function attendableBy(e: string): string {
  return `(${e}.audience = 'open'
    OR ${e}.college_id = :viewerCollege
    OR (${e}.audience = 'colleges' AND :viewerCollege = ANY(${e}.audience_college_ids))
    OR ${e}.id IN (SELECT ec.event_id FROM event_cohosts ec JOIN clubs cc ON cc.id = ec.club_id
                    WHERE ec.status = 'accepted' AND cc.college_id = :viewerCollege))`;
}
