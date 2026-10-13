import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { AuditService } from '../audit/audit.service';

/**
 * Instance operators: the people who run a Mesh deployment, listed by email
 * in MESH_OPERATORS. They are not administrators of clubs or students; they
 * can only verify clubs, act on reports and revoke a user's sessions.
 */
@Injectable()
export class OperatorsService {
  private readonly emailSet: Set<string>;

  constructor(
    configService: ConfigService,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly auditService: AuditService,
  ) {
    this.emailSet = new Set(
      (configService.get<string>('MESH_OPERATORS') ?? '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    );
  }

  /** The configured operator addresses. */
  get emails(): string[] {
    return [...this.emailSet];
  }

  isOperator(email: string | null | undefined): boolean {
    return !!email && this.emailSet.has(email.toLowerCase());
  }

  /** Signs a user out everywhere by invalidating every token they hold. */
  async revokeSessions(userId: string, operatorId: string, ip?: string) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const before = user.token_version ?? 0;
    await this.userRepo.update(userId, {
      token_version: before + 1,
      refreshTokenHash: null,
    });

    this.auditService.log({
      actorId: operatorId,
      actorRole: 'operator',
      action: 'tokens.revoked',
      entityType: 'User',
      entityId: userId,
      before: { token_version: before },
      after: { token_version: before + 1 },
      ip: ip ?? null,
    });

    return { revoked: true };
  }
}
