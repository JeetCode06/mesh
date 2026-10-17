import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { publicFilesBase, UploadService } from '../upload/upload.service';

/**
 * What a person's data export holds: one section per place Mesh keeps
 * something about them. `source` names the table columns that point at
 * the person; the API tests check that every reference to `users` is either
 * here or in NOT_EXPORTED, so new tables can't be forgotten.
 */
export const PERSONAL_DATA: Array<{
  name: string;
  source: string;
  sql: string;
}> = [
  {
    name: 'interests',
    source: 'user_interest_categories.user_id',
    sql: `SELECT c.name FROM user_interest_categories u JOIN categories c ON c.id = u.category_id WHERE u.user_id = $1`,
  },
  {
    name: 'club_memberships',
    source: 'club_memberships.user_id',
    sql: `SELECT c.name AS club, m.* FROM club_memberships m JOIN clubs c ON c.id = m.club_id WHERE m.user_id = $1`,
  },
  {
    name: 'clubs_followed',
    source: 'club_follows.user_id',
    sql: `SELECT c.name AS club, f.* FROM club_follows f JOIN clubs c ON c.id = f.club_id WHERE f.user_id = $1`,
  },
  {
    name: 'registrations',
    source: 'registrations.user_id',
    sql: `SELECT e.title AS event, e.start_time AS event_start, r.* FROM registrations r JOIN events e ON e.id = r.event_id WHERE r.user_id = $1 ORDER BY r.registered_at`,
  },
  {
    name: 'certificates',
    source: 'certificates.registration_id',
    sql: `SELECT e.title AS event, c.* FROM certificates c JOIN registrations r ON r.id = c.registration_id JOIN events e ON e.id = r.event_id WHERE r.user_id = $1`,
  },
  {
    name: 'payments',
    source: 'transactions.user_id',
    sql: `SELECT * FROM transactions WHERE user_id = $1 ORDER BY created_at`,
  },
  {
    name: 'waitlists',
    source: 'waitlist.user_id',
    sql: `SELECT e.title AS event, w.* FROM waitlist w JOIN events e ON e.id = w.event_id WHERE w.user_id = $1`,
  },
  {
    name: 'series_registrations',
    source: 'series_registrations.user_id',
    sql: `SELECT * FROM series_registrations WHERE user_id = $1`,
  },
  {
    name: 'saved_events',
    source: 'saved_events.user_id',
    sql: `SELECT e.title AS event, s.* FROM saved_events s JOIN events e ON e.id = s.event_id WHERE s.user_id = $1`,
  },
  {
    name: 'teams_started',
    source: 'teams.created_by',
    sql: `SELECT * FROM teams WHERE created_by = $1`,
  },
  {
    name: 'team_memberships',
    source: 'team_members.user_id',
    sql: `SELECT t.name AS team, m.* FROM team_members m JOIN teams t ON t.id = m.team_id WHERE m.user_id = $1`,
  },
  {
    name: 'competition_entries',
    source: 'submissions.submitted_by',
    sql: `SELECT * FROM submissions WHERE submitted_by = $1`,
  },
  {
    name: 'tournament_entries',
    source: 'tournament_entrants.user_id',
    sql: `SELECT e.title AS event, t.name, t.seed FROM tournament_entrants t JOIN events e ON e.id = t.event_id WHERE t.user_id = $1`,
  },
  {
    name: 'achievements',
    source: 'achievements.user_ids',
    sql: `SELECT a.title, a.rank, a.awarded_on, e.title AS event FROM achievements a LEFT JOIN events e ON e.id = a.event_id WHERE $1 = ANY(a.user_ids)`,
  },
  {
    name: 'feedback',
    source: 'event_feedback.user_id',
    sql: `SELECT e.title AS event, f.* FROM event_feedback f JOIN events e ON e.id = f.event_id WHERE f.user_id = $1`,
  },
  {
    name: 'poll_votes',
    source: 'poll_votes.user_id',
    sql: `SELECT p.question, v.* FROM poll_votes v JOIN polls p ON p.id = v.poll_id WHERE v.user_id = $1`,
  },
  {
    name: 'polls_written',
    source: 'polls.created_by',
    sql: `SELECT * FROM polls WHERE created_by = $1`,
  },
  {
    name: 'volunteering',
    source: 'volunteer_assignments.user_id',
    sql: `SELECT * FROM volunteer_assignments WHERE user_id = $1`,
  },
  {
    name: 'recruitment_applications',
    source: 'applications.user_id',
    sql: `SELECT * FROM applications WHERE user_id = $1`,
  },
  {
    name: 'activity_point_claims',
    source: 'point_disputes.user_id',
    sql: `SELECT * FROM point_disputes WHERE user_id = $1`,
  },
  {
    name: 'expense_claims',
    source: 'reimbursements.requester_id',
    sql: `SELECT * FROM reimbursements WHERE requester_id = $1`,
  },
  {
    name: 'paperwork_assigned',
    source: 'event_paperwork.assignee_id',
    sql: `SELECT * FROM event_paperwork WHERE assignee_id = $1`,
  },
  {
    name: 'connections',
    source: 'connections.requester_id connections.addressee_id',
    sql: `SELECT c.status, c.created_at, c.responded_at,
            CASE WHEN c.requester_id = $1 THEN 'you asked' ELSE 'they asked' END AS direction,
            u.name AS person
          FROM connections c
          JOIN users u ON u.id = CASE WHEN c.requester_id = $1 THEN c.addressee_id ELSE c.requester_id END
          WHERE c.requester_id = $1 OR c.addressee_id = $1`,
  },
  {
    name: 'announcements_posted',
    source: 'announcements.posted_by',
    sql: `SELECT * FROM announcements WHERE posted_by = $1`,
  },
  {
    name: 'photos_uploaded',
    source: 'event_photos.uploaded_by',
    sql: `SELECT * FROM event_photos WHERE uploaded_by = $1`,
  },
  {
    name: 'fests_started',
    source: 'fests.created_by',
    sql: `SELECT * FROM fests WHERE created_by = $1`,
  },
  {
    name: 'colleges_added',
    source: 'colleges.created_by',
    sql: `SELECT id, name, short_name, city, state, created_at FROM colleges WHERE created_by = $1`,
  },
  {
    name: 'reports_made',
    source: 'event_reports.reporter_id',
    sql: `SELECT * FROM event_reports WHERE reporter_id = $1`,
  },
  {
    name: 'inbox',
    source: 'inbox_items.user_id',
    sql: `SELECT * FROM inbox_items WHERE user_id = $1 ORDER BY created_at`,
  },
  {
    name: 'devices_with_notifications',
    source: 'push_subscriptions.user_id',
    sql: `SELECT user_agent, created_at FROM push_subscriptions WHERE user_id = $1`,
  },
];

/**
 * References to a person that aren't part of their export: sign-in secrets,
 * and records of what they did to other people's things as an organiser,
 * which belong to the club.
 */
export const NOT_EXPORTED = [
  'password_history.user_id',
  'totp_secrets.user_id',
  'verification_tokens.user_id',
  'applications.reviewed_by',
  'point_disputes.reviewed_by',
  'volunteer_assignments.assigned_by',
  'ledger_entries.created_by',
  'certificate_templates.createdById',
  'achievements.created_by',
];

/** Column names that are secrets, never exported. */
const SECRET = /password|token|hash|secret|salt|^p256dh$|^auth$|^endpoint$/i;

const ACTIVE = ['CONFIRMED', 'PENDING', 'PENDING_PAYMENT', 'AWAITING_APPROVAL'];

/**
 * A person's own data: a copy of everything Mesh holds about them, and
 * deleting their account (India's DPDP Act gives them both rights).
 */
@Injectable()
export class AccountDataService {
  private readonly logger = new Logger(AccountDataService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly uploads: UploadService,
  ) {}

  async export(userId: string) {
    const [profile] = await this.db.query<Array<Record<string, unknown>>>(
      `SELECT u.id, u.name, u.email, u.phone, u.show_phone, u.avatar_url,
              u.department, u.batch_year, u.roll_number, u.programme,
              u.role, u.is_verified, u.created_at, u.updated_at,
              u.terms_version, u.terms_accepted_at,
              c.name AS college
         FROM users u LEFT JOIN colleges c ON c.id = u.college_id
        WHERE u.id = $1`,
      [userId],
    );
    if (!profile) throw new NotFoundException('User not found');
    const sections: Record<string, Array<Record<string, unknown>>> = {};
    for (const s of PERSONAL_DATA) {
      const rows = await this.db.query<Array<Record<string, unknown>>>(s.sql, [
        userId,
      ]);
      if (rows.length) sections[s.name] = rows.map(withoutSecrets);
    }
    return {
      exported_at: new Date().toISOString(),
      about:
        'Everything Mesh holds about you. Club records you created as an organiser belong to the club and are not included.',
      profile,
      ...sections,
    };
  }

  /**
   * Deletes the account. The person's details are erased and their sign-ins
   * end. Records clubs depend on (attendance, payments, entries) stay, with
   * no name on them; anything they wrote for others to read is cleared.
   */
  async delete(userId: string): Promise<void> {
    const [user] = await this.db.query<
      Array<{ avatar_url: string | null; token_version: number }>
    >(`SELECT avatar_url, token_version FROM users WHERE id = $1`, [userId]);
    if (!user) throw new NotFoundException('User not found');
    await this.assertCanLeave(userId);

    await this.db.transaction(async (tx) => {
      const upcoming = `SELECT id FROM events WHERE end_time > now()`;
      await tx.query(
        `DELETE FROM team_members WHERE user_id = $1 AND team_id IN (SELECT id FROM teams WHERE event_id IN (${upcoming}))`,
        [userId],
      );
      for (const table of [
        'push_subscriptions',
        'club_follows',
        'club_memberships',
        'saved_events',
        'user_interest_categories',
        'inbox_items',
        'totp_secrets',
        'verification_tokens',
        'password_history',
        'password_reset_tokens',
        'waitlist',
        'series_registrations',
      ]) {
        await tx.query(`DELETE FROM "${table}" WHERE user_id = $1`, [userId]);
      }
      await tx.query(
        `DELETE FROM connections WHERE requester_id = $1 OR addressee_id = $1`,
        [userId],
      );
      await tx.query(
        `UPDATE tournament_entrants SET name = 'Deleted user' WHERE user_id = $1`,
        [userId],
      );
      // What they wrote stays countable, without the words.
      await tx.query(
        `UPDATE registrations SET answers = '{}' WHERE user_id = $1`,
        [userId],
      );
      await tx.query(
        `UPDATE applications SET answers = '{}' WHERE user_id = $1`,
        [userId],
      );
      await tx.query(
        `UPDATE event_feedback SET comment = NULL WHERE user_id = $1`,
        [userId],
      );
      await tx.query(
        `UPDATE point_disputes SET activity_details = '', proof_url = NULL WHERE user_id = $1`,
        [userId],
      );
      await tx.query(
        `UPDATE users SET
           name = 'Deleted user', email = $2, password = NULL,
           "refreshTokenHash" = NULL, phone = NULL, show_phone = false,
           avatar_url = NULL, department = NULL, batch_year = NULL,
           roll_number = NULL, programme = NULL, pending_college = NULL,
           college_id = NULL, is_verified = false,
           token_version = token_version + 1, updated_at = now()
         WHERE id = $1`,
        [userId, `deleted_${userId}@removed.mesh`],
      );
    });

    if (user.avatar_url?.startsWith(publicFilesBase())) {
      await this.uploads
        .deleteFile(user.avatar_url)
        .catch((err) =>
          this.logger.warn(`Could not delete an avatar: ${String(err)}`),
        );
    }
  }

  /** Things that would leave others stranded are handed over first. */
  private async assertCanLeave(userId: string) {
    const tickets = await this.db.query<Array<{ title: string }>>(
      `SELECT e.title FROM registrations r JOIN events e ON e.id = r.event_id
        WHERE r.user_id = $1 AND r.status = ANY($2) AND e.end_time > now()
          AND e.status <> 'cancelled' AND e.deleted_at IS NULL`,
      [userId, ACTIVE],
    );
    if (tickets.length) {
      throw new BadRequestException(
        `Cancel your registration for ${list(tickets.map((t) => t.title))} first.`,
      );
    }
    const teams = await this.db.query<Array<{ name: string }>>(
      `SELECT t.name FROM teams t JOIN events e ON e.id = t.event_id
        WHERE t.created_by = $1 AND e.end_time > now() AND e.deleted_at IS NULL`,
      [userId],
    );
    if (teams.length) {
      throw new BadRequestException(
        `You captain ${list(teams.map((t) => t.name))}. End the team first.`,
      );
    }
    const clubs = await this.db.query<Array<{ name: string }>>(
      `SELECT c.name FROM club_memberships m JOIN clubs c ON c.id = m.club_id
        WHERE m.user_id = $1 AND m.role = 'lead' AND m.deleted_at IS NULL
          AND c.deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM club_memberships o
             WHERE o.club_id = m.club_id AND o.role = 'lead'
               AND o.user_id <> $1 AND o.deleted_at IS NULL)`,
      [userId],
    );
    if (clubs.length) {
      throw new BadRequestException(
        `You are the only lead of ${list(clubs.map((c) => c.name))}. Make someone else a lead, or delete the club, first.`,
      );
    }
  }
}

function withoutSecrets(row: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => !SECRET.test(key)),
  );
}

function list(names: string[]) {
  return names.map((n) => `"${n}"`).join(', ');
}
