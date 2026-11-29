import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadGatewayException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Repository,
  FindOptionsRelations,
  FindOptionsWhere,
} from 'typeorm';
import { Organization } from './entities/organization.entity';
import { CompanyProfile } from './entities/company-profile.entity';
import { MinistryProfile } from './entities/ministry-profile.entity';
import { DonorProfile } from './entities/donor-profile.entity';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UpdateOrganizationDto } from './dto/update-organization.dto';
import { OrganizationType, AuditAction } from '../../common/enums';
import { AuditService } from '../audit/audit.service';
import { TiersDolibarrService } from '../dolibarr/application/tiers-dolibarr.service';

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
    private readonly tiersDolibarrService: TiersDolibarrService,
  ) {}

  /** Relations chargées systématiquement lors d'une lecture d'organisation. */
  private readonly lectureRelations: FindOptionsRelations<Organization> = {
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
  };

  async create(dto: CreateOrganizationDto, authorId?: string): Promise<Organization> {
    const where: FindOptionsWhere<Organization>[] = [
      { name: dto.name },
      { code: dto.code },
    ];
    const existing = await this.orgRepository.findOne({ where });
    if (existing) {
      throw new ConflictException(
        `Une organisation avec ce nom (${dto.name}) ou ce code (${dto.code}) existe déjà.`,
      );
    }

    // Synchronisation Dolibarr (/thirdparties) avant l'écriture en base afin de
    // persister directement l'identifiant du tiers sur l'entreprise.
    let dolibarrTiersId = dto.dolibarrTiersId;
    if (dto.synchroniserDolibarr === true && !dolibarrTiersId) {
      try {
        dolibarrTiersId = await this.tiersDolibarrService.synchroniserEntreprise({
          nom: dto.name,
          formeJuridique: dto.formeJuridique,
          siegeSocial: dto.address,
          activite: dto.activite,
          responsableNom: dto.responsableNom,
          contactResponsable: dto.contactResponsable,
          email: dto.email,
          typeClient: dto.typeClient,
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        throw new BadGatewayException(
          `Synchronisation Dolibarr impossible pour l'entreprise « ${dto.name} » : ${message}`,
        );
      }
    }

    const org = this.orgRepository.create({
      name: dto.name,
      code: dto.code,
      type: dto.type,
      email: dto.email,
      phone: dto.phone ?? dto.contactResponsable,
      address: dto.address,
      formeJuridique: dto.formeJuridique,
      activite: dto.activite,
      responsableNom: dto.responsableNom,
      contactResponsable: dto.contactResponsable,
      dolibarrTiersId,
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
      details: {
        name: savedOrg.name,
        code: savedOrg.code,
        type: savedOrg.type,
        dolibarrTiersId: savedOrg.dolibarrTiersId,
      },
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
    const where: FindOptionsWhere<Organization> = { id };
    const org = await this.orgRepository.findOne({
      where,
      relations: this.lectureRelations,
    });
    if (!org) {
      throw new NotFoundException(`Organisation avec l'identifiant "${id}" introuvable.`);
    }
    return org;
  }

  async findByCode(code: string): Promise<Organization | null> {
    const where: FindOptionsWhere<Organization> = { code };
    const relations: FindOptionsRelations<Organization> = {
      companyProfile: true,
      ministryProfile: true,
      donorProfile: true,
    };
    return this.orgRepository.findOne({ where, relations });
  }

  /**
   * Suppression logique utilisée pour compenser une création couplée
   * entreprise + responsable lorsque la création du compte échoue.
   */
  async deleteById(id: string): Promise<void> {
    await this.orgRepository.softDelete({ id });
    await this.auditService.log({
      action: AuditAction.ORGANIZATION_UPDATE,
      entity: 'Organization',
      entityId: id,
      organizationId: id,
      details: { suppressionCompensation: true },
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
    if (dto.formeJuridique !== undefined) org.formeJuridique = dto.formeJuridique;
    if (dto.activite !== undefined) org.activite = dto.activite;
    if (dto.responsableNom !== undefined) org.responsableNom = dto.responsableNom;
    if (dto.contactResponsable !== undefined) org.contactResponsable = dto.contactResponsable;
    if (dto.dolibarrTiersId !== undefined) org.dolibarrTiersId = dto.dolibarrTiersId;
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
