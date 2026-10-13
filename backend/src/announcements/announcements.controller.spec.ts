import { Test, TestingModule } from '@nestjs/testing';
import { AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';

describe('AnnouncementsController', () => {
  let controller: AnnouncementsController;
  let service: Record<string, jest.Mock>;
  const req = { user: { id: 'user-1' } } as never;

  beforeEach(async () => {
    service = {
      findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }),
      findOne: jest.fn().mockResolvedValue({ id: 'ann-1' }),
      create: jest.fn().mockResolvedValue({ id: 'ann-1' }),
      update: jest.fn().mockResolvedValue({ id: 'ann-1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnnouncementsController],
      providers: [{ provide: AnnouncementsService, useValue: service }],
    }).compile();

    controller = module.get(AnnouncementsController);
  });

  it('caps the page size', () => {
    void controller.findAll('club-1', '2', '5000');
    expect(service.findAll).toHaveBeenCalledWith('club-1', 2, 100);
  });

  it('passes the caller to create, update and remove', () => {
    const dto = { title: 'Hi', club_id: 'club-1' };
    void controller.create(dto, req);
    void controller.update('ann-1', { title: 'Hi again' }, req);
    void controller.remove('ann-1', req);

    expect(service.create).toHaveBeenCalledWith(dto, 'user-1');
    expect(service.update).toHaveBeenCalledWith(
      'ann-1',
      { title: 'Hi again' },
      'user-1',
    );
    expect(service.remove).toHaveBeenCalledWith('ann-1', 'user-1');
  });
});
