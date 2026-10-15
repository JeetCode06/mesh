import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { InboxService } from './inbox.service';
import { InboxItem } from './entities/inbox-item.entity';
import { PushService } from '../push/push.service';

describe('InboxService', () => {
  let service: InboxService;
  let items: Record<string, jest.Mock>;
  let push: { send: jest.Mock };

  beforeEach(async () => {
    items = {
      insert: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue(undefined),
      count: jest.fn().mockResolvedValue(3),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    push = { send: jest.fn().mockResolvedValue(undefined) };
    const module = await Test.createTestingModule({
      providers: [
        InboxService,
        { provide: getRepositoryToken(InboxItem), useValue: items },
        { provide: PushService, useValue: push },
      ],
    }).compile();
    service = module.get(InboxService);
  });

  it('adds one item per person, once each', async () => {
    await service.notify(['a', 'b', 'a'], {
      kind: 'announcement',
      title: 'Hello',
      link: '/clubs/1',
    });
    const rows = items.insert.mock.calls[0][0] as Array<{ user_id: string }>;
    expect(rows.map((r) => r.user_id)).toEqual(['a', 'b']);
    expect(rows[0]).toMatchObject({
      kind: 'announcement',
      title: 'Hello',
      link: '/clubs/1',
    });
  });

  it('pushes the note to the same people', async () => {
    await service.notify(['a', 'b'], {
      kind: 'event_changed',
      title: 'Moved',
      body: 'Now at 5 pm',
      link: '/events/1',
    });
    expect(push.send).toHaveBeenCalledWith(['a', 'b'], {
      title: 'Moved',
      body: 'Now at 5 pm',
      link: '/events/1',
    });
  });

  it('does not push when the note could not be saved', async () => {
    items.insert.mockRejectedValue(new Error('database down'));
    await service.notify('a', { kind: 'x', title: 'T' });
    expect(push.send).not.toHaveBeenCalled();
  });

  it('never throws, so the action that caused it still succeeds', async () => {
    items.insert.mockRejectedValue(new Error('database down'));
    await expect(
      service.notify('a', { kind: 'x', title: 'T' }),
    ).resolves.toBeUndefined();
  });

  it('does nothing for nobody', async () => {
    await service.notify([], { kind: 'x', title: 'T' });
    expect(items.insert).not.toHaveBeenCalled();
  });

  it('only marks the caller’s own items read', async () => {
    await service.markRead('me', ['i1']);
    expect(items.update.mock.calls[0][0]).toMatchObject({ user_id: 'me' });
  });
});
