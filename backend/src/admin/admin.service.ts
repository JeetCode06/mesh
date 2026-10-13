import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFDocument = require('pdfkit') as typeof import('pdfkit');
import { Injectable, Req } from '@nestjs/common';
import type { Request } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { Event } from '../events/entities/event.entity';
import { Club } from '../clubs/entities/club.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { User } from '../users/entities/user.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(Event) private eventRepo: Repository<Event>,
    @InjectRepository(Club) private clubRepo: Repository<Club>,
    @InjectRepository(ClubMembership)
    private membershipRepo: Repository<ClubMembership>,
    @InjectRepository(Registration)
    private registrationRepo: Repository<Registration>,
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async getMasterCalendar(collegeId?: string) {
    const qb = this.eventRepo
      .createQueryBuilder('event')
      .leftJoinAndSelect('event.club', 'club')
      .leftJoinAndSelect('event.category', 'category')
      .orderBy('event.start_time', 'ASC');

    if (collegeId) qb.where('club.college_id = :collegeId', { collegeId });

    const events = await qb.getMany();

    const clashQuery = `
      SELECT
        a.title  AS title1,
        b.title  AS title2,
        a.venue  AS venue
      FROM events a
      JOIN events b
        ON  a.venue       =  b.venue
        AND a.id          <  b.id
        AND a.start_time  <  b.end_time
        AND b.start_time  <  a.end_time
      JOIN clubs ca ON ca.id = a.club_id
      JOIN clubs cb ON cb.id = b.club_id
      WHERE a.deleted_at IS NULL
        AND b.deleted_at IS NULL
        AND a.venue IS NOT NULL
        ${collegeId ? 'AND ca.college_id = $1 AND cb.college_id = $1' : ''}
    `;

    const clashRows: Array<{ title1: string; title2: string; venue: string }> =
      await this.dataSource.query(clashQuery, collegeId ? [collegeId] : []);

    const clash_warnings = clashRows.map((row) => ({
      event1: row.title1,
      event2: row.title2,
      reason: `Venue clash at '${row.venue}'`,
    }));

    return { events, clash_warnings };
  }

  // accept collegeId to scope club directory
  async getClubDirectory(collegeId?: string) {
    const where: any = {};
    if (collegeId) where.college_id = collegeId;

    const clubs = await this.clubRepo.find({
      where,
      relations: ['memberships', 'memberships.user'],
    });
    return clubs.map((club) => ({
      id: club.id,
      name: club.name,
      description: club.description,
      member_count: club.memberships.length,
      leads: club.memberships
        .filter((m) => m.role === MembershipRole.LEAD)
        .map((m) => ({
          id: m.user.id,
          name: m.user.name,
          email: m.user.email,
        })),
    }));
  }

  // accept collegeId to verify students only within the caller's college
  async verifyStudent(
    rollNumber: string,
    actorId: string,
    ip?: string,
    collegeId?: string,
  ) {
    const where: any = { roll_number: rollNumber };
    if (collegeId) where.college_id = collegeId;

    const user = await this.userRepo.findOne({ where });
    if (!user)
      return {
        verified: false,
        message: 'No user found with this roll number',
      };
    const before = { is_verified: user.is_verified };
    user.is_verified = true;
    await this.userRepo.save(user);
    this.auditService.log({
      actorId,
      actorRole: 'admin',
      action: 'student.verified',
      entityType: 'User',
      entityId: user.id,
      before,
      after: { is_verified: true },
      ip: ip ?? null,
    });
    return {
      verified: true,
      user: { id: user.id, name: user.name, email: user.email },
    };
  }

  // accept collegeId to scope exported events
  async exportData(
    format: 'csv' | 'json' = 'json',
    year?: number,
    collegeId?: string,
  ) {
    const qb = this.eventRepo
      .createQueryBuilder('event')
      .leftJoinAndSelect('event.club', 'club')
      .leftJoinAndSelect('event.category', 'category')
      .leftJoinAndSelect('event.registrations', 'registrations');

    if (year) {
      qb.andWhere('event.start_time BETWEEN :start AND :end', {
        start: new Date(`${year}-01-01T00:00:00Z`),
        end: new Date(`${year}-12-31T23:59:59Z`),
      });
    }
    if (collegeId) {
      qb.andWhere('club.college_id = :collegeId', { collegeId });
    }

    const events = await qb.getMany();

    const rows = events.map((event) => ({
      event_title: event.title,
      club: event.club?.name ?? '',
      category: event.category?.name ?? '',
      venue: event.venue ?? '',
      date: event.start_time,
      capacity: event.capacity,
      registrations: event.registrations.length,
      attended: event.registrations.filter(
        (r) => r.status === RegistrationStatus.ATTENDED,
      ).length,
      revenue:
        event.registrations.filter(
          (r) =>
            r.status === RegistrationStatus.CONFIRMED ||
            r.status === RegistrationStatus.ATTENDED,
        ).length * Number(event.price),
    }));

    if (format === 'csv') {
      if (rows.length === 0) return '';
      // properly escape CSV fields containing commas, quotes, or newlines
      const escapeCsv = (val: unknown): string => {
        const str = String(val ?? '');
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };
      const headers = Object.keys(rows[0]).map(escapeCsv).join(',');
      const csvRows = rows.map((r) =>
        Object.values(r).map(escapeCsv).join(','),
      );
      return `${headers}\n${csvRows.join('\n')}`;
    }
    return { total_events: rows.length, data: rows };
  }

  // 4.5 — Dashboard aggregates
  async getDashboard(collegeId?: string) {
    // Build param array once — shared across all 6 queries.
    const params: string[] = collegeId ? [collegeId] : [];
    const cf = collegeId ? `AND c.college_id = $1` : '';
    const clubJoin = `LEFT JOIN clubs c ON c.id = e.club_id`;

    const [clubs, events, regs, certs, disputes, topStudents] =
      await Promise.all([
        this.dataSource.query(
          `SELECT COUNT(*) FROM clubs c WHERE 1=1 ${cf}`,
          params,
        ),
        this.dataSource.query(
          `SELECT COUNT(*) FROM events e ${clubJoin} WHERE e.deleted_at IS NULL ${cf}`,
          params,
        ),
        this.dataSource.query(
          `SELECT COUNT(*) FROM registrations r
       JOIN events e ON e.id = r.event_id ${clubJoin}
       WHERE r.status = 'CONFIRMED' ${cf}`,
          params,
        ),
        this.dataSource.query(
          `SELECT COUNT(*) FROM certificates cert
       JOIN registrations r ON r.id = cert.registration_id
       JOIN events e ON e.id = r.event_id ${clubJoin}
       WHERE 1=1 ${cf}`,
          params,
        ),
        this.dataSource.query(
          `SELECT COUNT(*) FROM point_disputes pd
       JOIN users u ON u.id = pd.user_id
       WHERE pd.status = 'PENDING'
       AND u.college_id ${collegeId ? `= $1` : `IS NOT NULL`}`,
          params,
        ),
        this.dataSource.query(
          `SELECT u.id, u.name, u.department,
              SUM(COALESCE(pd.override_points, r.points)) AS total_points
       FROM point_disputes pd
       JOIN activity_point_rules r ON r.activity_type = pd.claimed_activity_type
       JOIN users u ON u.id = pd.user_id
       WHERE pd.status = 'APPROVED'
       ${collegeId ? `AND u.college_id = $1` : ''}
       GROUP BY u.id, u.name, u.department
       ORDER BY total_points DESC
       LIMIT 10`,
          params,
        ),
      ]);

    // PostgreSQL COUNT returns string — parse to integers
    return {
      clubs: parseInt(clubs[0]?.count ?? '0', 10),
      events: parseInt(events[0]?.count ?? '0', 10),
      regs: parseInt(regs[0]?.count ?? '0', 10),
      certs: parseInt(certs[0]?.count ?? '0', 10),
      disputes: parseInt(disputes[0]?.count ?? '0', 10),
      topStudents,
    };
  }

  // 4.4 — NAAC Criterion 5.3 PDF
  async generateNaacPdf(collegeId: string, year: number): Promise<Buffer> {
    const startDate = `${year}-06-01`;
    const endDate = `${year + 1}-05-31`;

    // Add collegeId to params for college-scoped filtering
    const naacParams = [collegeId, startDate, endDate];

    const [summaryRows, categoryRows, levelRows, topEvents, awardRows] =
      await Promise.all([
        this.dataSource.query(
          `SELECT
           COUNT(DISTINCT e.id) AS total_events,
           COUNT(DISTINCT r.user_id) AS unique_participants,
           COUNT(DISTINCT CASE WHEN r.status = 'ATTENDED' THEN r.user_id END) AS actual_attendees
         FROM events e
         JOIN clubs c ON c.id = e.club_id
         LEFT JOIN registrations r ON r.event_id = e.id
         WHERE e.deleted_at IS NULL
           AND c.college_id = $1
           AND e.start_time BETWEEN $2 AND $3`,
          naacParams,
        ),
        this.dataSource.query(
          `SELECT cat.name AS category, COUNT(DISTINCT e.id) AS events, COUNT(DISTINCT r.user_id) AS participants
         FROM events e
         JOIN clubs c ON c.id = e.club_id
         JOIN categories cat ON cat.id = e.category_id
         LEFT JOIN registrations r ON r.event_id = e.id AND r.status IN ('CONFIRMED','ATTENDED')
         WHERE e.deleted_at IS NULL
           AND c.college_id = $1
           AND e.start_time BETWEEN $2 AND $3
         GROUP BY cat.name ORDER BY events DESC`,
          naacParams,
        ),
        this.dataSource.query(
          `SELECT
           CASE
             WHEN LOWER(cat.name) LIKE '%national%' THEN 'National'
             WHEN LOWER(cat.name) LIKE '%state%' THEN 'State'
             ELSE 'College'
           END AS level,
           COUNT(DISTINCT e.id) AS events,
           COUNT(DISTINCT r.user_id) AS participants
         FROM events e
         JOIN clubs c ON c.id = e.club_id
         JOIN categories cat ON cat.id = e.category_id
         LEFT JOIN registrations r ON r.event_id = e.id AND r.status IN ('CONFIRMED','ATTENDED')
         WHERE e.deleted_at IS NULL
           AND c.college_id = $1
           AND e.start_time BETWEEN $2 AND $3
         GROUP BY level ORDER BY events DESC`,
          naacParams,
        ),
        this.dataSource.query(
          `SELECT e.title, COUNT(r.id) AS attendee_count, e.start_time
         FROM events e
         JOIN clubs c ON c.id = e.club_id
         LEFT JOIN registrations r ON r.event_id = e.id AND r.status = 'ATTENDED'
         WHERE e.deleted_at IS NULL
           AND c.college_id = $1
           AND e.start_time BETWEEN $2 AND $3
         GROUP BY e.id, e.title, e.start_time
         ORDER BY attendee_count DESC LIMIT 10`,
          naacParams,
        ),
        this.dataSource.query(
          `SELECT COUNT(*) AS count FROM point_disputes pd
         JOIN users u ON u.id = pd.user_id
         WHERE pd.status = 'APPROVED'
           AND u.college_id = $1
           AND pd.claimed_activity_type LIKE 'won%'
           AND pd.created_at BETWEEN $2 AND $3`,
          naacParams,
        ),
      ]);

    const summary = summaryRows[0] ?? {};
    return this._buildNaacPdf({
      year,
      totalEvents: parseInt(summary.total_events ?? '0', 10),
      uniqueParticipants: parseInt(summary.unique_participants ?? '0', 10),
      actualAttendees: parseInt(summary.actual_attendees ?? '0', 10),
      awards: parseInt(awardRows[0]?.count ?? '0', 10),
      categoryRows,
      levelRows,
      topEvents,
    });
  }

  private _buildNaacPdf(data: {
    year: number;
    totalEvents: number;
    uniqueParticipants: number;
    actualAttendees: number;
    awards: number;
    categoryRows: any[];
    levelRows: any[];
    topEvents: any[];
  }): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const BLUE = '#1a3a5c';
      const LIGHT_BLUE = '#d0e4f7';
      const GRAY = '#555555';
      const PAGE_WIDTH = doc.page.width - 100;

      doc.rect(0, 0, doc.page.width, 80).fill(BLUE);
      doc
        .fillColor('white')
        .fontSize(20)
        .font('Helvetica-Bold')
        .text('NAAC Self-Study Report', 50, 20, { width: PAGE_WIDTH });
      doc
        .fontSize(12)
        .font('Helvetica')
        .text('Criterion 5.3 — Student Participation and Activities', 50, 46, {
          width: PAGE_WIDTH,
        });
      doc.moveDown(3);

      doc
        .fillColor(GRAY)
        .fontSize(10)
        .text(
          `Academic Year: ${data.year}–${data.year + 1}  |  Generated: ${new Date().toLocaleDateString('en-IN')}`,
          { align: 'right' },
        );
      doc.moveDown(1);

      doc
        .fillColor(BLUE)
        .fontSize(14)
        .font('Helvetica-Bold')
        .text('5.3.1  Summary Metrics');
      doc.moveDown(0.5);
      const metrics = [
        { label: 'Total Events Organised', value: String(data.totalEvents) },
        {
          label: 'Unique Student Participants',
          value: String(data.uniqueParticipants),
        },
        {
          label: 'Total Attendances Recorded',
          value: String(data.actualAttendees),
        },
        { label: 'Awards / Distinctions Claimed', value: String(data.awards) },
      ];
      const boxW = PAGE_WIDTH / 2 - 10;
      metrics.forEach((m, i) => {
        const x = 50 + (i % 2) * (boxW + 20);
        if (i === 2) doc.moveDown(0.3);
        doc.rect(x, doc.y, boxW, 55).fill(LIGHT_BLUE).stroke(BLUE);
        doc
          .fillColor(BLUE)
          .fontSize(22)
          .font('Helvetica-Bold')
          .text(m.value, x + 10, doc.y + 8, {
            width: boxW - 20,
            align: 'center',
          });
        doc
          .fillColor(GRAY)
          .fontSize(9)
          .font('Helvetica')
          .text(m.label, x + 10, doc.y + 4, {
            width: boxW - 20,
            align: 'center',
          });
        if (i % 2 === 1) doc.moveDown(4.2);
      });
      doc.moveDown(2);

      doc
        .fillColor(BLUE)
        .fontSize(14)
        .font('Helvetica-Bold')
        .text('5.3.2  Events by Category');
      doc.moveDown(0.5);
      this._drawTable(
        doc,
        PAGE_WIDTH,
        ['Category', 'Events', 'Participants'],
        BLUE,
        LIGHT_BLUE,
        data.categoryRows.map((r) => [
          r.category,
          String(r.events),
          String(r.participants),
        ]),
      );
      doc.moveDown(1.5);

      doc
        .fillColor(BLUE)
        .fontSize(14)
        .font('Helvetica-Bold')
        .text('5.3.3  Events by Level');
      doc.moveDown(0.5);
      this._drawTable(
        doc,
        PAGE_WIDTH,
        ['Level', 'Events', 'Participants'],
        BLUE,
        LIGHT_BLUE,
        data.levelRows.map((r) => [
          r.level,
          String(r.events),
          String(r.participants),
        ]),
      );
      doc.moveDown(1.5);

      if (doc.y > 650) doc.addPage();
      doc
        .fillColor(BLUE)
        .fontSize(14)
        .font('Helvetica-Bold')
        .text('5.3.4  Top Events by Attendance');
      doc.moveDown(0.5);
      this._drawTable(
        doc,
        PAGE_WIDTH,
        ['Event Title', 'Date', 'Attendees'],
        BLUE,
        LIGHT_BLUE,
        data.topEvents.map((r) => [
          r.title,
          new Date(r.start_time).toLocaleDateString('en-IN'),
          String(r.attendee_count),
        ]),
      );

      const footerY = doc.page.height - 60;
      doc
        .moveTo(50, footerY)
        .lineTo(doc.page.width - 50, footerY)
        .stroke(BLUE);
      doc
        .fillColor(GRAY)
        .fontSize(8)
        .text(
          'This report was auto-generated by Mesh. Data sourced from verified event registrations and approved activity claims.',
          50,
          footerY + 8,
          { width: PAGE_WIDTH, align: 'center' },
        );

      doc.end();
    });
  }

  private _drawTable(
    doc: PDFKit.PDFDocument,
    width: number,
    headers: string[],
    headerBg: string,
    rowBg: string,
    rows: string[][],
  ) {
    const colW = width / headers.length;
    const ROW_H = 22;

    doc.rect(50, doc.y, width, ROW_H).fill(headerBg);
    headers.forEach((h, i) => {
      doc
        .fillColor('white')
        .fontSize(9)
        .font('Helvetica-Bold')
        .text(h, 50 + i * colW + 5, doc.y + 6, { width: colW - 10 });
    });
    doc.moveDown(1.4);

    rows.forEach((row, ri) => {
      const bg = ri % 2 === 0 ? '#ffffff' : rowBg;
      doc.rect(50, doc.y, width, ROW_H).fill(bg).stroke('#cccccc');
      row.forEach((cell, ci) => {
        doc
          .fillColor('#333333')
          .fontSize(9)
          .font('Helvetica')
          .text(cell, 50 + ci * colW + 5, doc.y + 6, { width: colW - 10 });
      });
      doc.moveDown(1.4);
    });

    if (rows.length === 0) {
      doc
        .fillColor('#555555')
        .fontSize(9)
        .text('No data available for this period.', 50, doc.y + 5);
      doc.moveDown(1.5);
    }
  }

  async revokeAllTokens(targetUserId: string, actorId: string, ip?: string) {
    const user = await this.userRepo.findOne({ where: { id: targetUserId } });
    if (!user) throw new Error('User not found');

    const prevVersion = user.token_version;
    await this.userRepo.update(targetUserId, {
      token_version: prevVersion + 1,
      refreshTokenHash: null,
    });

    this.auditService.log({
      actorId,
      actorRole: 'admin',
      action: 'tokens.revoked',
      entityType: 'User',
      entityId: targetUserId,
      before: { token_version: prevVersion },
      after: { token_version: prevVersion + 1 },
      ip: ip ?? null,
    });

    return {
      message: `All sessions for user ${targetUserId} have been revoked.`,
      new_token_version: prevVersion + 1,
    };
  }

  // Get event's college for scope validation
  async getEventCollege(
    eventId: string,
  ): Promise<{ college_id: string } | null> {
    return this.eventRepo.findOne({
      where: { id: eventId },
      select: ['college_id'],
    });
  }
}
