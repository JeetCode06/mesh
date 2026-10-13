import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, IsNull, Repository } from 'typeorm';
import { Connection, ConnectionStatus } from './entities/connection.entity';
import { User } from '../users/entities/user.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { InboxService } from '../inbox/inbox.service';

/** How the viewer relates to a person. */
export type ConnectionState =
  | 'self'
  | 'none'
  | 'requested' // the viewer asked, waiting on them
  | 'incoming' // they asked, waiting on the viewer
  | 'connected';

/** Public fields of a person, safe to show anyone signed in. */
export interface PersonSummary {
  id: string;
  name: string;
  avatar_url: string | null;
  department: string | null;
  programme: string | null;
  batch_year: number | null;
}

const summarise = (u: User): PersonSummary => ({
  id: u.id,
  name: u.name,
  avatar_url: u.avatar_url ?? null,
  department: u.department ?? null,
  programme: u.programme ?? null,
  batch_year: u.batch_year ?? null,
});

@Injectable()
export class ConnectionsService {
  constructor(
    @InjectRepository(Connection)
    private readonly connections: Repository<Connection>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(ClubMembership)
    private readonly memberships: Repository<ClubMembership>,
    private readonly inbox: InboxService,
  ) {}

  /** Finds people by name or roll number. */
  async search(query: string, viewerId: string): Promise<PersonSummary[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const found = await this.users
      .createQueryBuilder('u')
      .where('u.id <> :viewerId', { viewerId })
      .andWhere('u.is_verified = true')
      .andWhere(
        new Brackets((w) =>
          w
            .where('u.name ILIKE :like', { like })
            .orWhere('u.roll_number ILIKE :like', { like }),
        ),
      )
      .orderBy('u.name', 'ASC')
      .limit(20)
      .getMany();
    return found.map(summarise);
  }

  /**
   * A person's profile as the viewer may see it. Email is shown to
   * connections; phone only to connections and only if the person allows it.
   */
  async profile(personId: string, viewerId: string) {
    const person = await this.users
      .createQueryBuilder('u')
      .addSelect('u.phone')
      .where('u.id = :personId', { personId })
      .getOne();
    if (!person) throw new NotFoundException('Person not found');

    const state = await this.stateBetween(viewerId, personId);
    const clubs = await this.memberships.find({
      where: { user_id: personId, deleted_at: IsNull() },
      relations: ['club'],
    });
    const visible = state === 'connected' || state === 'self';

    return {
      ...summarise(person),
      connection: state,
      clubs: clubs
        .filter((m) => m.club)
        .map((m) => ({
          id: m.club.id,
          name: m.club.name,
          role: m.role,
          position: m.position,
        })),
      contact: visible
        ? {
            email: person.email,
            phone: person.show_phone || state === 'self' ? person.phone : null,
          }
        : null,
    };
  }

  /**
   * Asks to connect. If they had already asked the viewer, this accepts
   * their request instead.
   */
  async request(viewerId: string, personId: string): Promise<ConnectionState> {
    if (viewerId === personId) {
      throw new BadRequestException('You cannot connect with yourself');
    }
    const person = await this.users.findOne({ where: { id: personId } });
    if (!person) throw new NotFoundException('Person not found');

    const existing = await this.findPair(viewerId, personId);
    if (!existing) {
      await this.connections.save(
        this.connections.create({
          requester_id: viewerId,
          addressee_id: personId,
        }),
      );
      const viewer = await this.users.findOne({ where: { id: viewerId } });
      void this.inbox.notify(personId, {
        kind: 'connection_request',
        title: `${viewer?.name ?? 'Someone'} wants to connect`,
        link: `/people/${viewerId}`,
      });
      return 'requested';
    }
    if (
      existing.status === ConnectionStatus.PENDING &&
      existing.addressee_id === viewerId
    ) {
      return this.accept(viewerId, personId);
    }
    return this.stateOf(existing, viewerId);
  }

  /** Accepts a pending request the person sent the viewer. */
  async accept(viewerId: string, personId: string): Promise<ConnectionState> {
    const pending = await this.connections.findOne({
      where: {
        requester_id: personId,
        addressee_id: viewerId,
        status: ConnectionStatus.PENDING,
      },
    });
    if (!pending) throw new NotFoundException('No request from this person');
    pending.status = ConnectionStatus.ACCEPTED;
    pending.responded_at = new Date();
    await this.connections.save(pending);
    const viewer = await this.users.findOne({ where: { id: viewerId } });
    void this.inbox.notify(personId, {
      kind: 'connection_accepted',
      title: `${viewer?.name ?? 'Someone'} accepted your request`,
      body: 'You can now see each other’s contact details.',
      link: `/people/${viewerId}`,
    });
    return 'connected';
  }

  /** Declines, cancels or removes, whichever applies. */
  async remove(viewerId: string, personId: string): Promise<ConnectionState> {
    const existing = await this.findPair(viewerId, personId);
    if (existing) await this.connections.remove(existing);
    return 'none';
  }

  async listConnected(viewerId: string): Promise<PersonSummary[]> {
    const rows = await this.connections.find({
      where: [
        { requester_id: viewerId, status: ConnectionStatus.ACCEPTED },
        { addressee_id: viewerId, status: ConnectionStatus.ACCEPTED },
      ],
      relations: ['requester', 'addressee'],
      order: { responded_at: 'DESC' },
    });
    return rows.map((c) =>
      summarise(c.requester_id === viewerId ? c.addressee : c.requester),
    );
  }

  /** Requests waiting on the viewer. */
  async listIncoming(viewerId: string): Promise<PersonSummary[]> {
    const rows = await this.connections.find({
      where: { addressee_id: viewerId, status: ConnectionStatus.PENDING },
      relations: ['requester'],
      order: { created_at: 'DESC' },
    });
    return rows.map((c) => summarise(c.requester));
  }

  private async stateBetween(
    viewerId: string,
    personId: string,
  ): Promise<ConnectionState> {
    if (viewerId === personId) return 'self';
    const pair = await this.findPair(viewerId, personId);
    return pair ? this.stateOf(pair, viewerId) : 'none';
  }

  private stateOf(c: Connection, viewerId: string): ConnectionState {
    if (c.status === ConnectionStatus.ACCEPTED) return 'connected';
    return c.requester_id === viewerId ? 'requested' : 'incoming';
  }

  private findPair(a: string, b: string): Promise<Connection | null> {
    return this.connections.findOne({
      where: [
        { requester_id: a, addressee_id: b },
        { requester_id: b, addressee_id: a },
      ],
    });
  }
}
