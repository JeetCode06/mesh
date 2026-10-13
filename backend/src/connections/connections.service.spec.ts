import { InboxService } from '../inbox/inbox.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConnectionsService } from './connections.service';
import { Connection, ConnectionStatus } from './entities/connection.entity';
import { User } from '../users/entities/user.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';

type Row = Pick<
  Connection,
  'requester_id' | 'addressee_id' | 'status' | 'responded_at'
>;

const person = (id: string, extra: Partial<User> = {}) =>
  ({
    id,
    name: id.toUpperCase(),
    email: `${id}@test.edu`,
    phone: '+911234567890',
    show_phone: false,
    ...extra,
  }) as User;

describe('ConnectionsService', () => {
  let service: ConnectionsService;
  let rows: Row[];
  let people: Record<string, User>;

  const matches = (r: Row, w: Partial<Row>) =>
    Object.entries(w).every(([k, v]) => r[k as keyof Row] === v);

  beforeEach(async () => {
    rows = [];
    people = {
      ana: person('ana'),
      ben: person('ben', { show_phone: true }),
      cy: person('cy'),
    };

    const connections = {
      findOne: jest.fn(({ where }: { where: Partial<Row> | Partial<Row>[] }) =>
        Promise.resolve(
          rows.find((r) =>
            (Array.isArray(where) ? where : [where]).some((w) => matches(r, w)),
          ) ?? null,
        ),
      ),
      create: jest.fn((v: Partial<Row>) => ({
        status: ConnectionStatus.PENDING,
        responded_at: null,
        ...v,
      })),
      save: jest.fn((r: Row) => {
        if (!rows.includes(r)) rows.push(r);
        return Promise.resolve(r);
      }),
      remove: jest.fn((r: Row) => {
        rows = rows.filter((x) => x !== r);
        return Promise.resolve(r);
      }),
    };
    const profileQuery = (id: () => string) => ({
      addSelect: () => profileQuery(id),
      where: (_: string, p: { personId: string }) =>
        profileQuery(() => p.personId),
      getOne: () => Promise.resolve(people[id()] ?? null),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConnectionsService,
        { provide: InboxService, useValue: { notify: jest.fn() } },
        { provide: getRepositoryToken(Connection), useValue: connections },
        {
          provide: getRepositoryToken(User),
          useValue: {
            findOne: ({ where }: { where: { id: string } }) =>
              Promise.resolve(people[where.id] ?? null),
            createQueryBuilder: () => profileQuery(() => ''),
          },
        },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: { find: jest.fn().mockResolvedValue([]) },
        },
      ],
    }).compile();

    service = module.get(ConnectionsService);
  });

  it('sends a request, then the other person accepts it', async () => {
    expect(await service.request('ana', 'ben')).toBe('requested');
    expect((await service.profile('ben', 'ana')).connection).toBe('requested');
    expect((await service.profile('ana', 'ben')).connection).toBe('incoming');

    expect(await service.accept('ben', 'ana')).toBe('connected');
    expect((await service.profile('ben', 'ana')).connection).toBe('connected');
  });

  it('accepts instead of duplicating when both people ask', async () => {
    await service.request('ana', 'ben');
    expect(await service.request('ben', 'ana')).toBe('connected');
    expect(rows).toHaveLength(1);
  });

  it('hides contact details until connected', async () => {
    await service.request('ana', 'ben');
    expect((await service.profile('ben', 'ana')).contact).toBeNull();
  });

  it('shows email to connections, and phone only if allowed', async () => {
    await service.request('ana', 'ben');
    await service.accept('ben', 'ana');

    // Ben allows his phone to be shown; Ana does not.
    expect((await service.profile('ben', 'ana')).contact).toEqual({
      email: 'ben@test.edu',
      phone: '+911234567890',
    });
    expect((await service.profile('ana', 'ben')).contact).toEqual({
      email: 'ana@test.edu',
      phone: null,
    });
  });

  it('always shows people their own details', async () => {
    const me = await service.profile('ana', 'ana');
    expect(me.connection).toBe('self');
    expect(me.contact?.phone).toBe('+911234567890');
  });

  it('removes a connection from either side', async () => {
    await service.request('ana', 'ben');
    await service.accept('ben', 'ana');
    expect(await service.remove('ben', 'ana')).toBe('none');
    expect((await service.profile('ben', 'ana')).connection).toBe('none');
  });

  it('only accepts requests that exist', async () => {
    await expect(service.accept('ana', 'cy')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('refuses connecting with yourself or with nobody', async () => {
    await expect(service.request('ana', 'ana')).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.request('ana', 'ghost')).rejects.toThrow(
      NotFoundException,
    );
  });
});
