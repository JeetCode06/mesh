import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { OperatorsService } from './operators.service';
import { OperatorGuard } from './operator.guard';
import { User } from '../users/entities/user.entity';
import { AuditService } from '../audit/audit.service';

describe('OperatorsService', () => {
  let service: OperatorsService;
  let users: { findOne: jest.Mock; update: jest.Mock };
  let audit: { log: jest.Mock };

  beforeEach(async () => {
    users = { findOne: jest.fn(), update: jest.fn() };
    audit = { log: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OperatorsService,
        OperatorGuard,
        {
          provide: ConfigService,
          useValue: {
            get: () => ' Ops@Example.edu , second@example.edu,, ',
          },
        },
        { provide: getRepositoryToken(User), useValue: users },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = module.get(OperatorsService);
  });

  it('reads the operator list case-insensitively, ignoring blanks', () => {
    expect(service.isOperator('ops@example.edu')).toBe(true);
    expect(service.isOperator('SECOND@example.edu')).toBe(true);
    expect(service.isOperator('student@example.edu')).toBe(false);
    expect(service.isOperator('')).toBe(false);
    expect(service.isOperator(undefined)).toBe(false);
  });

  it('revokes sessions by bumping the token version', async () => {
    users.findOne.mockResolvedValue({ id: 'u1', token_version: 4 });
    await service.revokeSessions('u1', 'op-1');
    expect(users.update).toHaveBeenCalledWith('u1', {
      token_version: 5,
      refreshTokenHash: null,
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'tokens.revoked', actorId: 'op-1' }),
    );
  });

  it('reports an unknown user', async () => {
    users.findOne.mockResolvedValue(null);
    await expect(service.revokeSessions('nope', 'op-1')).rejects.toThrow(
      NotFoundException,
    );
  });

  describe('OperatorGuard', () => {
    const contextFor = (email?: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => (email ? { user: { email } } : {}),
        }),
      }) as never;

    it('admits operators and refuses everyone else', () => {
      const guard = new OperatorGuard(service);
      expect(guard.canActivate(contextFor('ops@example.edu'))).toBe(true);
      expect(() => guard.canActivate(contextFor('x@example.edu'))).toThrow(
        ForbiddenException,
      );
    });
  });
});
