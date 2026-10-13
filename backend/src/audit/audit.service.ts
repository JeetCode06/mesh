import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';

export interface AuditParams {
  actorId: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
  ip?: string | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepo: Repository<AuditLog>,
  ) {}

  // Fire-and-forget — NEVER throws. Audit failure must never block the main flow.
  log(params: AuditParams): void {
    const entry = this.auditRepo.create({
      actor_id: params.actorId,
      actor_role: params.actorRole,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId,
      before_json: params.before ?? null,
      after_json: params.after ?? null,
      ip_address: params.ip ?? null,
    });

    this.auditRepo.save(entry).catch((err) => {
      // Log the failure but never propagate — audit writes are best-effort
      this.logger.error(
        `Audit write failed [${params.action}]: ${err.message}`,
      );
    });
  }

  async getAuditLogs(entityId: string): Promise<AuditLog[]> {
    return this.auditRepo.find({
      where: { entity_id: entityId },
      order: { created_at: 'DESC' },
    });
  }

  async getUserAuditLogs(userId: string): Promise<AuditLog[]> {
    return this.auditRepo.find({
      where: { actor_id: userId },
      order: { created_at: 'DESC' },
    });
  }
}
