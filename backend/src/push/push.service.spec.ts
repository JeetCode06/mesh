import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import { PushService } from './push.service';

jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(),
}));

const send = webpush.sendNotification as jest.Mock;

function make(keys = true) {
  const repo = {
    upsert: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    find: jest.fn().mockResolvedValue([
      {
        id: 's1',
        user_id: 'a',
        endpoint: 'https://push/1',
        p256dh: 'p',
        auth: 'x',
      },
      {
        id: 's2',
        user_id: 'b',
        endpoint: 'https://push/2',
        p256dh: 'p',
        auth: 'x',
      },
    ]),
  };
  const env: Record<string, string> = keys
    ? {
        VAPID_PUBLIC_KEY: 'pub',
        VAPID_PRIVATE_KEY: 'priv',
        VAPID_EMAIL: 'ops@nitc.ac.in',
      }
    : {};
  const config = { get: (k: string) => env[k] } as unknown as ConfigService;
  return { service: new PushService(repo as never, config), repo };
}

describe('PushService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('is off without VAPID keys', async () => {
    const { service, repo } = make(false);
    expect(service.getPublicKey()).toBeNull();
    await service.send(['a'], { title: 'T' });
    expect(repo.find).not.toHaveBeenCalled();
  });

  it('uses a mailto: contact', () => {
    make();
    expect(webpush.setVapidDetails).toHaveBeenCalledWith(
      'mailto:ops@nitc.ac.in',
      'pub',
      'priv',
    );
  });

  it('sends the message to every registered browser', async () => {
    const { service } = make();
    send.mockResolvedValue({});
    await service.send(['a', 'b'], { title: 'Moved', link: '/events/1' });
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toEqual({
      endpoint: 'https://push/1',
      keys: { p256dh: 'p', auth: 'x' },
    });
    expect(JSON.parse(send.mock.calls[0][1] as string)).toEqual({
      title: 'Moved',
      link: '/events/1',
    });
  });

  it('forgets browsers that are gone, keeps the rest', async () => {
    const { service, repo } = make();
    send
      .mockRejectedValueOnce({ statusCode: 410 })
      .mockRejectedValueOnce({ statusCode: 500 });
    await expect(
      service.send(['a', 'b'], { title: 'T' }),
    ).resolves.toBeUndefined();
    expect(repo.delete).toHaveBeenCalledTimes(1);
    expect(repo.delete).toHaveBeenCalledWith({ id: 's1' });
  });

  it('gives a browser to whoever subscribed from it last', async () => {
    const { service, repo } = make();
    await service.subscribe('b', {
      endpoint: 'https://push/1',
      keys: { p256dh: 'p', auth: 'x' },
    });
    expect(repo.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'b', endpoint: 'https://push/1' }),
      ['endpoint'],
    );
  });

  it('only removes the caller’s own subscription', async () => {
    const { service, repo } = make();
    await service.unsubscribe('a', 'https://push/2');
    expect(repo.delete).toHaveBeenCalledWith({
      user_id: 'a',
      endpoint: 'https://push/2',
    });
  });
});
