import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Organization } from './entities/organization.entity';
import { CompanyProfile } from './entities/company-profile.entity';
import { MinistryProfile } from './entities/ministry-profile.entity';
import { DonorProfile } from './entities/donor-profile.entity';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationType, AuditAction } from '../../common/enums';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class OrganizationsService {
  constructor(
    @InjectRepository(Organization)
    private readonly orgRepository: Repository<Organization>,
    @InjectRepository(CompanyProfile)
    private readonly companyProfileRepository: Repository<CompanyProfile>,
    @InjectRepository(MinistryProfile)
    private readonly ministryProfileRepository: Repository<MinistryProfile>,
    @InjectRepository(DonorProfile)
    private readonly donorProfileRepository: Repository<DonorProfile>,
    private readonly auditService: AuditService,
  ) {}

  async create(dto: CreateOrganizationDto, authorId?: string): Promise<Organization> {
    const existing = await this.orgRepository.findOne({
      where: [{ name: dto.name }, { code: dto.code }],
    });
    if (existing) {
      throw new ConflictException(
        `Une organisation avec ce nom (${dto.name}) ou ce code (${dto.code}) existe déjà.`,
      );
    }

    const org = this.orgRepository.create({
      name: dto.name,
      code: dto.code,
      type: dto.type,
      email: dto.email,
      phone: dto.phone,
      address: dto.address,
    });

    const savedOrg = await this.orgRepository.save(org);

    // Création conditionnelle des profils selon le type
    if (dto.type === OrganizationType.COMPANY && dto.companyProfile) {
      const profile = this.companyProfileRepository.create({
        ...dto.companyProfile,
        organizationId: savedOrg.id,
      });
      await this.companyProfileRepository.save(profile);
    } else if (dto.type === OrganizationType.MINISTRY && dto.ministryProfile) {
      const profile = this.ministryProfileRepository.create({
        ...dto.ministryProfile,
        organizationId: savedOrg.id,
      });
      await this.ministryProfileRepository.save(profile);
    } else if (dto.type === OrganizationType.DONOR && dto.donorProfile) {
      const profile = this.donorProfileRepository.create({
        ...dto.donorProfile,
        organizationId: savedOrg.id,
      });
      await this.donorProfileRepository.save(profile);
    }

    await this.auditService.log({
      userId: authorId,
      action: AuditAction.ORGANIZATION_CREATE,
      entity: 'Organization',
      entityId: savedOrg.id,
      organizationId: savedOrg.id,
      details: { name: savedOrg.name, code: savedOrg.code, type: savedOrg.type },
    });

    return this.findById(savedOrg.id);
  }

  async findAll(type?: OrganizationType): Promise<Organization[]> {
    const qb = this.orgRepository.createQueryBuilder('org')
      .leftJoinAndSelect('org.companyProfile', 'companyProfile')
      .leftJoinAndSelect('org.ministryProfile', 'ministryProfile')
      .leftJoinAndSelect('org.donorProfile', 'donorProfile')
      .leftJoinAndSelect('org.subscriptions', 'subscriptions')
      .orderBy('org.createdAt', 'DESC');

    if (type) {
      qb.where('org.type = :type', { type });
    }

    return qb.getMany();
  }

  async findById(id: string): Promise<Organization> {
    const org = await this.orgRepository.findOne({
      where: { id },
      relations: {
        companyProfile: true,
        ministryProfile: true,
        donorProfile: true,
        subscriptions: {
          plan: {
            planFeatures: {
              feature: true,
            },
          },
        },
      },
    });
    if (!org) {
      throw new NotFoundException(`Organisation avec l'identifiant "${id}" introuvable.`);
    }
    return org;
  }

  async findByCode(code: string): Promise<Organization | null> {
    return this.orgRepository.findOne({
      where: { code },
      relations: {
        companyProfile: true,
        ministryProfile: true,
        donorProfile: true,
      },
    });
  }

  async update(id: string, dto: UpdateOrganizationDto, authorId?: string): Promise<Organization> {
    const org = await this.findById(id);

    if (dto.name && dto.name !== org.name) {
      const existing = await this.orgRepository.findOne({ where: { name: dto.name } });
      if (existing) {
        throw new ConflictException(`Le nom "${dto.name}" est déjà utilisé.`);
      }
      org.name = dto.name;
    }

    if (dto.email !== undefined) org.email = dto.email;
    if (dto.phone !== undefined) org.phone = dto.phone;
    if (dto.address !== undefined) org.address = dto.address;
    if (dto.isActive !== undefined) org.isActive = dto.isActive;

    await this.orgRepository.save(org);

    // Mise à jour des profils liés
    if (org.type === OrganizationType.COMPANY && dto.companyProfile) {
      let profile = await this.companyProfileRepository.findOne({ where: { organizationId: id } });
      if (!profile) {
        profile = this.companyProfileRepository.create({ ...dto.companyProfile, organizationId: id });
      } else {
        Object.assign(profile, dto.companyProfile);
      }
      await this.companyProfileRepository.save(profile);
    } else if (org.type === OrganizationType.MINISTRY && dto.ministryProfile) {
      let profile = await this.ministryProfileRepository.findOne({ where: { organizationId: id } });
      if (!profile) {
        profile = this.ministryProfileRepository.create({ ...dto.ministryProfile, organizationId: id });
      } else {
        Object.assign(profile, dto.ministryProfile);
      }
      await this.ministryProfileRepository.save(profile);
    } else if (org.type === OrganizationType.DONOR && dto.donorProfile) {
      let profile = await this.donorProfileRepository.findOne({ where: { organizationId: id } });
      if (!profile) {
        profile = this.donorProfileRepository.create({ ...dto.donorProfile, organizationId: id });
      } else {
        Object.assign(profile, dto.donorProfile);
      }
      await this.donorProfileRepository.save(profile);
    }

    await this.auditService.log({
      userId: authorId,
      action: AuditAction.ORGANIZATION_UPDATE,
      entity: 'Organization',
      entityId: org.id,
      organizationId: org.id,
      details: dto,
    });

    return this.findById(id);
  }
}
