import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';

export interface CreateAuditLogParams {
  userId?: string;
  action: string;
  entity: string;
  entityId?: string;
  organizationId?: string;
  ipAddress?: string;
  userAgent?: string;
  details?: Record<string, any>;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,
  ) {}

  async log(params: CreateAuditLogParams): Promise<AuditLog> {
    const log = this.auditRepository.create(params);
    return this.auditRepository.save(log);
  }

  async findAll(limit = 100, offset = 0, organizationId?: string): Promise<[AuditLog[], number]> {
    const qb = this.auditRepository.createQueryBuilder('audit')
      .leftJoinAndSelect('audit.user', 'user')
      .orderBy('audit.createdAt', 'DESC')
      .take(limit)
      .skip(offset);

    if (organizationId) {
      qb.where('audit.organizationId = :organizationId', { organizationId });
    }

    return qb.getManyAndCount();
  }
}
