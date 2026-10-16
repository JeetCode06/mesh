import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import { FundsService } from './funds.service';
import { LedgerEntry } from './entities/ledger-entry.entity';
import { BudgetLine } from './entities/budget-line.entity';
import { Reimbursement } from './entities/reimbursement.entity';
import { Club } from '../clubs/entities/club.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { User } from '../users/entities/user.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';
import { RegistrationsService } from '../registrations/registrations.service';
import { InboxService } from '../inbox/inbox.service';
import { CollegesService } from '../colleges/colleges.service';
import { fakeColleges } from '../colleges/colleges.testing';

describe('FundsService', () => {
  let service: FundsService;
  let members: Record<
    string,
    { role: MembershipRole; can_manage_funds?: boolean }
  >;
  let ledger: Record<string, jest.Mock>;
  let claims: Record<string, jest.Mock>;
  let budget: Record<string, jest.Mock>;
  let txRegs: Record<string, jest.Mock>;
  let registrations: { stampTicket: jest.Mock; deliverTicket: jest.Mock };
  let inbox: { notify: jest.Mock };
  let club: { id: string; name: string; settings: object };

  const event = { id: 'e1', club_id: 'c1', title: 'Hack Night', price: 150 };

  beforeEach(async () => {
    members = {
      lead: { role: MembershipRole.LEAD },
      treasurer: { role: MembershipRole.CORE, can_manage_funds: true },
      core: { role: MembershipRole.CORE },
      member: { role: MembershipRole.MEMBER },
    };
    club = {
      id: 'c1',
      name: 'Robotics',
      settings: { modules: { funds: true }, upi_id: 'robo@okbank' },
    };
    ledger = {
      save: jest.fn((v: unknown) => Promise.resolve(v)),
      create: jest.fn((v: object) => ({ ...v })),
      findOne: jest.fn(),
      delete: jest.fn(),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        addGroupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([
          { kind: 'expense', category: 'Food', total: '120000' },
          { kind: 'expense', category: 'Printing', total: '30000' },
          { kind: 'income', category: 'Registration fees', total: '450000' },
        ]),
      })),
    };
    claims = {
      save: jest.fn((v: unknown) => Promise.resolve(v)),
      create: jest.fn((v: object) => ({ status: 'pending', ...v })),
      findOne: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    };
    budget = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'b1',
          kind: 'expense',
          category: 'food',
          planned_paise: 100000,
          note: null,
        },
      ]),
    };
    txRegs = {
      findOne: jest.fn(),
      save: jest.fn((v: unknown) => Promise.resolve(v)),
    };
    registrations = {
      stampTicket: jest.fn((r: Registration) => {
        r.status = RegistrationStatus.CONFIRMED;
        r.qr_code_hash = 'hash';
      }),
      deliverTicket: jest.fn(),
    };
    inbox = { notify: jest.fn() };

    const manager = {
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Registration) return txRegs;
        if (entity === Event)
          return { findOne: jest.fn().mockResolvedValue(event) };
        if (entity === User)
          return {
            findOne: jest.fn().mockResolvedValue({ id: 'u1', name: 'Asha' }),
          };
        if (entity === LedgerEntry) return ledger;
        if (entity === Reimbursement) return claims;
        if (entity === BudgetLine)
          return {
            delete: jest.fn(),
            save: jest.fn(),
            create: jest.fn((v) => v),
          };
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FundsService,
        { provide: getRepositoryToken(LedgerEntry), useValue: ledger },
        { provide: getRepositoryToken(BudgetLine), useValue: budget },
        { provide: getRepositoryToken(Reimbursement), useValue: claims },
        {
          provide: getRepositoryToken(ClubMembership),
          useValue: {
            findOne: jest.fn(({ where }: { where: { user_id: string } }) =>
              Promise.resolve(members[where.user_id] ?? null),
            ),
            find: jest
              .fn()
              .mockResolvedValue([
                { user_id: 'lead' },
                { user_id: 'treasurer' },
              ]),
          },
        },
        {
          provide: getRepositoryToken(Club),
          useValue: { findOne: jest.fn(() => Promise.resolve(club)) },
        },
        {
          provide: getRepositoryToken(Event),
          useValue: { findOne: jest.fn().mockResolvedValue(event) },
        },
        {
          provide: getRepositoryToken(Registration),
          useValue: { findOne: jest.fn(), update: jest.fn() },
        },
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: jest.fn((cb: (m: typeof manager) => unknown) =>
              cb(manager),
            ),
          },
        },
        { provide: RegistrationsService, useValue: registrations },
        { provide: InboxService, useValue: inbox },
        {
          provide: CollegesService,
          useValue: fakeColleges({ timezone: 'Asia/Kolkata' }),
        },
        { provide: 'PinoLogger:FundsService', useValue: { error: jest.fn() } },
      ],
    }).compile();

    service = module.get(FundsService);
  });

  describe('confirmPayments', () => {
    const waiting = () => ({
      id: 'r1',
      user_id: 'u1',
      event_id: 'e1',
      status: RegistrationStatus.PENDING_PAYMENT,
      payment_method: 'UPI',
      payment_ref: 'MSH-ABC234',
      payment_utr: '412356789012',
      price_at_registration: 150,
    });

    it('issues the ticket, posts the income once and tells the payer', async () => {
      txRegs.findOne.mockResolvedValue(waiting());
      const out = await service.confirmPayments(
        'c1',
        ['r1', 'r1'],
        'treasurer',
      );
      expect(out).toEqual({ confirmed: 1, skipped: [] });
      expect(registrations.stampTicket).toHaveBeenCalled();
      expect(ledger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'income',
          amount_paise: 15000,
          source: 'registration',
          source_id: 'r1',
          event_id: 'e1',
        }),
      );
      expect(registrations.deliverTicket).toHaveBeenCalled();
      expect(inbox.notify).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({
          kind: 'payment_confirmed',
          link: '/tickets/r1',
        }),
      );
    });

    it('skips anything not waiting for a UPI payment', async () => {
      txRegs.findOne.mockResolvedValue({
        ...waiting(),
        status: RegistrationStatus.CONFIRMED,
      });
      expect(await service.confirmPayments('c1', ['r1'], 'lead')).toEqual({
        confirmed: 0,
        skipped: ['r1'],
      });
      expect(ledger.create).not.toHaveBeenCalled();
    });

    it('is for leads and treasurers only', async () => {
      await expect(
        service.confirmPayments('c1', ['r1'], 'core'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('reimbursements', () => {
    it('any member can claim, and treasurers hear about it', async () => {
      await service.requestReimbursement(
        'c1',
        {
          amount_paise: 25000,
          category: 'Food',
          description: 'Snacks for volunteers',
        },
        'member',
      );
      expect(inbox.notify).toHaveBeenCalledWith(
        ['lead', 'treasurer'],
        expect.objectContaining({ title: 'Expense claim: ₹250' }),
      );
    });

    it('paying a claim posts the expense with its receipt', async () => {
      claims.findOne.mockResolvedValue({
        id: 'x1',
        club_id: 'c1',
        event_id: 'e1',
        requester_id: 'member',
        amount_paise: 25000,
        category: 'Food',
        description: 'Snacks',
        receipt_url: 'r.pdf',
        status: 'approved',
      });
      await service.decideReimbursement('x1', { status: 'paid' }, 'treasurer');
      expect(ledger.create).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'expense',
          amount_paise: 25000,
          source: 'reimbursement',
          source_id: 'x1',
          receipt_url: 'r.pdf',
          description: 'Reimbursed Asha: Snacks',
        }),
      );
    });

    it('a rejected claim cannot be paid', async () => {
      claims.findOne.mockResolvedValue({
        id: 'x1',
        club_id: 'c1',
        status: 'rejected',
      });
      await expect(
        service.decideReimbursement('x1', { status: 'paid' }, 'lead'),
      ).rejects.toThrow(BadRequestException);
    });

    it('another treasurer settles your own claim', async () => {
      claims.findOne.mockResolvedValue({
        id: 'x1',
        club_id: 'c1',
        requester_id: 'treasurer',
        status: 'pending',
      });
      await expect(
        service.decideReimbursement('x1', { status: 'approved' }, 'treasurer'),
      ).rejects.toThrow('Another treasurer');
    });

    it('needs the funds module on', async () => {
      club.settings = { modules: { funds: false } };
      await expect(
        service.requestReimbursement(
          'c1',
          { amount_paise: 100, category: 'Food', description: 'x' },
          'member',
        ),
      ).rejects.toThrow('turned off');
    });
  });

  describe('budget', () => {
    it('compares plan to actual, case-insensitively, and lists unplanned money', async () => {
      const b = await service.getBudget('e1', 'core');
      expect(b.lines[0]).toMatchObject({
        category: 'food',
        planned_paise: 100000,
        actual_paise: 120000,
      });
      expect(b.unplanned.map((u) => u.category)).toEqual([
        'Printing',
        'Registration fees',
      ]);
      expect(b.totals).toEqual({
        planned_income: 0,
        planned_expense: 100000,
        actual_income: 450000,
        actual_expense: 150000,
      });
    });

    it('is hidden from plain members', async () => {
      await expect(service.getBudget('e1', 'member')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('treasurers', () => {
    it('only leads choose them, from the core team', async () => {
      await expect(
        service.setTreasurer('c1', 'core', true, 'treasurer'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.setTreasurer('c1', 'member', true, 'lead'),
      ).rejects.toThrow('core team first');
    });
  });
});
