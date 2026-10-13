import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { InboxService } from './inbox.service';
import { InboxItem } from './entities/inbox-item.entity';
import { UsersService } from '../users/users.service';
import { FirebaseService } from '../firebase/firebase.service';

describe('InboxService', () => {
  let service: InboxService;
  let items: Record<string, jest.Mock>;
  let users: { findFcmTokensForUsers: jest.Mock };
  let firebase: { sendToMany: jest.Mock };

  beforeEach(async () => {
    items = {
      insert: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue(undefined),
      count: jest.fn().mockResolvedValue(3),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    users = { findFcmTokensForUsers: jest.fn().mockResolvedValue(['t1']) };
    firebase = { sendToMany: jest.fn().mockResolvedValue(undefined) };
    const module = await Test.createTestingModule({
      providers: [
        InboxService,
        { provide: getRepositoryToken(InboxItem), useValue: items },
        { provide: UsersService, useValue: users },
        { provide: FirebaseService, useValue: firebase },
      ],
    }).compile();
    service = module.get(InboxService);
  });

  it('adds one item per person, once each, and pushes', async () => {
    await service.notify(['a', 'b', 'a'], {
      kind: 'announcement',
      title: 'Hello',
      link: '/clubs/1',
    });
    const rows = items.insert.mock.calls[0][0] as Array<{ user_id: string }>;
    expect(rows.map((r) => r.user_id)).toEqual(['a', 'b']);
    expect(firebase.sendToMany).toHaveBeenCalledWith(['t1'], 'Hello', '', {
      kind: 'announcement',
      link: '/clubs/1',
    });
  });

  it('can skip the push', async () => {
    await service.notify('a', { kind: 'x', title: 'Quiet' }, { push: false });
    expect(items.insert).toHaveBeenCalled();
    expect(firebase.sendToMany).not.toHaveBeenCalled();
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
