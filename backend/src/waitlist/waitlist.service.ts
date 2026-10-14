import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { Waitlist } from '../registrations/entities/waitlist.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { Event } from '../events/entities/event.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import {
  ClubMembership,
  CORE_ROLES,
} from '../clubs/entities/club-membership.entity';

@Injectable()
export class WaitlistService {
  constructor(
    @InjectRepository(Waitlist)
    private waitlistRepo: Repository<Waitlist>,

    @InjectRepository(Registration)
    private registrationRepo: Repository<Registration>,

    @InjectRepository(Event)
    private eventRepo: Repository<Event>,

    // inject DataSource for transactions
    @InjectDataSource()
    private dataSource: DataSource,
  ) {}

  async join(eventId: string, userId: string): Promise<Waitlist> {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');

    if (event.capacity === 0) {
      throw new BadRequestException(
        'This event has no capacity limit — register directly',
      );
    }

    const existingReg = await this.registrationRepo.findOne({
      where: { event_id: eventId, user_id: userId },
    });
    if (existingReg && existingReg.status !== RegistrationStatus.CANCELLED) {
      throw new ConflictException('You are already registered for this event');
    }

    const existingEntry = await this.waitlistRepo.findOne({
      where: { event_id: eventId, user_id: userId },
    });
    if (existingEntry) {
      throw new ConflictException(
        'You are already on the waitlist for this event',
      );
    }

    const confirmedCount = await this.registrationRepo.count({
      where: { event_id: eventId, status: RegistrationStatus.CONFIRMED },
    });
    if (confirmedCount < event.capacity) {
      throw new BadRequestException(
        'Event still has available spots — register directly instead',
      );
    }

    const lastInLine = await this.waitlistRepo.findOne({
      where: { event_id: eventId },
      order: { position: 'DESC' },
    });
    const position = lastInLine ? lastInLine.position + 1 : 1;

    const entry = this.waitlistRepo.create({
      event_id: eventId,
      user_id: userId,
      position,
    });

    return this.waitlistRepo.save(entry);
  }

  // wrap remove + position re-sequencing in a transaction
  async leave(id: string, userId: string): Promise<{ message: string }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const waitlistRepo = queryRunner.manager.getRepository(Waitlist);

      const entry = await waitlistRepo.findOne({ where: { id } });
      if (!entry) throw new NotFoundException('Waitlist entry not found');
      if (entry.user_id !== userId) {
        throw new ForbiddenException(
          'You cannot remove someone else from the waitlist',
        );
      }

      const removedPosition = entry.position;
      const eventId = entry.event_id;

      await waitlistRepo.remove(entry);

      // Shift everyone behind the removed entry up by one position
      await waitlistRepo
        .createQueryBuilder()
        .update(Waitlist)
        .set({ position: () => 'position - 1' })
        .where('event_id = :eventId AND position > :removedPosition', {
          eventId,
          removedPosition,
        })
        .execute();

      await queryRunner.commitTransaction();
      return { message: 'You have been removed from the waitlist' };
    } catch (err: unknown) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  /** Where the caller is in the queue, or null when they aren't waiting. */
  async getMyPosition(eventId: string, userId: string) {
    const entry = await this.waitlistRepo.findOne({
      where: { event_id: eventId, user_id: userId },
    });
    if (!entry) return null;
    return {
      id: entry.id,
      position: entry.position,
      total_ahead: entry.position - 1,
    };
  }

  async getWaitlistForEvent(
    eventId: string,
    requesterId: string,
    page: number = 1,
    limit: number = 50,
  ) {
    const event = await this.eventRepo.findOne({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Event not found');
    const lead = await this.dataSource.getRepository(ClubMembership).findOne({
      where: {
        club_id: event.club_id,
        user_id: requesterId,
        role: In(CORE_ROLES),
      },
    });
    if (!lead) {
      throw new ForbiddenException(
        'Only the club leads and core team can see the waitlist.',
      );
    }

    const skip = (page - 1) * limit;
    const [data, total] = await this.waitlistRepo.findAndCount({
      where: { event_id: eventId },
      relations: ['user'],
      order: { position: 'ASC' },
      skip,
      take: limit,
    });

    return {
      data: data.map((w) => ({
        id: w.id,
        position: w.position,
        joined_at: w.joined_at,
        user: w.user
          ? {
              id: w.user.id,
              name: w.user.name,
              email: w.user.email,
              roll_number: w.user.roll_number,
            }
          : null,
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    };
  }
}
