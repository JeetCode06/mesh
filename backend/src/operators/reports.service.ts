import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { EventReport } from './entities/event-report.entity';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';
import { InboxService } from '../inbox/inbox.service';
import { OperatorsService } from './operators.service';

/**
 * Anyone can report an event that should not be on Mesh; the people who
 * run the deployment are told and decide what to do.
 */
@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(EventReport)
    private readonly reports: Repository<EventReport>,
    @InjectRepository(Event)
    private readonly events: Repository<Event>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly operators: OperatorsService,
    private readonly inbox: InboxService,
  ) {}

  async report(eventId: string, reporterId: string, reason: string) {
    const event = await this.events.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    const existing = await this.reports.findOne({
      where: { event_id: eventId, reporter_id: reporterId },
    });
    if (existing) {
      throw new ConflictException('You have already reported this event.');
    }
    const saved = await this.reports.save(
      this.reports.create({
        event_id: eventId,
        reporter_id: reporterId,
        reason: reason.trim(),
      }),
    );

    const operatorUsers = await this.users.find({
      where: { email: In(this.operators.emails) },
      select: ['id'],
    });
    void this.inbox.notify(
      operatorUsers.map((u) => u.id),
      {
        kind: 'event_reported',
        title: `Event reported: ${event.title}`,
        body: reason.trim().slice(0, 200),
        link: '/operators',
      },
    );
    return { id: saved.id };
  }

  listOpen() {
    return this.reports
      .find({
        where: { resolved_at: IsNull() },
        relations: ['event', 'event.club', 'reporter'],
        order: { created_at: 'ASC' },
      })
      .then((rows) =>
        rows.map((r) => ({
          id: r.id,
          reason: r.reason,
          created_at: r.created_at,
          event: r.event
            ? {
                id: r.event.id,
                title: r.event.title,
                status: r.event.status,
                club: r.event.club?.name ?? null,
              }
            : null,
          reporter: r.reporter
            ? {
                id: r.reporter.id,
                name: r.reporter.name,
                email: r.reporter.email,
              }
            : null,
        })),
      );
  }

  async resolve(reportId: string, operatorId: string) {
    const report = await this.reports.findOne({ where: { id: reportId } });
    if (!report) throw new NotFoundException('Report not found');
    report.resolved_at = new Date();
    report.resolved_by = operatorId;
    await this.reports.save(report);
    return { resolved: true };
  }
}
