import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, FindOptionsRelations, FindOptionsWhere } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { CreateUserByAdminDto } from './dto/create-user-by-admin.dto';
import { CreateEnterpriseWithManagerDto } from '../auth/dto/create-enterprise-with-manager.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { RolesService } from '../roles/roles.service';
import { OrganizationsService } from '../../organizations/organizations.service';
import { PasswordHasherService } from '../../../infrastructure/security/password-hasher.service';
import { PasswordHashService } from '../../../infrastructure/security/password-hash.service';
import { PasswordGeneratorService } from '../../../infrastructure/security/password-generator.service';
import { TiersDolibarrService } from '../../dolibarr/application/tiers-dolibarr.service';
import { AuditService } from '../../audit/audit.service';
import { AbonnementsService } from '../../abonnements/abonnements/abonnements.service';
import { Abonnement } from '../../abonnements/entities/abonnement.entity';
import { RoleName, OrganizationType, AgentType, AuditAction } from '../../../common/enums';
import { Organization } from '../../organizations/entities/organization.entity';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly rolesService: RolesService,
    private readonly organizationsService: OrganizationsService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly passwordHashService: PasswordHashService,
    private readonly passwordGeneratorService: PasswordGeneratorService,
    private readonly tiersDolibarrService: TiersDolibarrService,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
    private readonly abonnementsService: AbonnementsService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Persiste un utilisateur et, si son rôle est éligible (COMPANY_MANAGER, DONOR, MINISTRY),
   * active automatiquement son abonnement initial d'un mois dans une transaction atomique.
   * Si l'activation de l'abonnement échoue, la création de l'utilisateur est annulée (rollback).
   */
  private async persisterUtilisateurAvecAbonnement(params: {
    userData: Partial<User>;
    roleName: RoleName | string;
    authorId?: string;
    auditDetails: Record<string, unknown>;
  }): Promise<User> {
    const { savedUser, abonnementCree } = await this.dataSource.transaction(
      async (manager) => {
        const userRepo = manager.getRepository(User);
        const entiteUtilisateur = userRepo.create(params.userData);
        const saved = await userRepo.save(entiteUtilisateur);

        let abonnement: Abonnement | undefined;
        if (this.abonnementsService.estRoleEligible(params.roleName)) {
          const dateCreationCompte = saved.createdAt ?? new Date();
          abonnement = await this.abonnementsService.activerAbonnementInitial(
            saved.id,
            {
              dateDebut: dateCreationCompte,
              manager,
            },
          );
        }

        return { savedUser: saved, abonnementCree: abonnement };
      },
    );

    // Journal d'audit création utilisateur (sans mot de passe en clair)
    await this.auditService.log({
      userId: params.authorId,
      action: AuditAction.USER_CREATE,
      entity: 'User',
      entityId: savedUser.id,
      organizationId: savedUser.organizationId,
      details: {
        ...params.auditDetails,
        abonnementId: abonnementCree?.id,
      },
    });

    // Émission de l'événement interne uniquement après commit transactionnel réussi
    if (abonnementCree) {
      this.eventEmitter.emit('user.client.created', {
        utilisateurId: savedUser.id,
        abonnementId: abonnementCree.id,
        role: params.roleName,
        organizationId: savedUser.organizationId,
        authorId: params.authorId,
        dateDebut: abonnementCree.date_debut,
        dateExpiration: abonnementCree.date_expiration,
        pourcentageRestant: abonnementCree.pourcentage_restant,
        statut: abonnementCree.statut,
      });
    }

    return this.findById(savedUser.id);
  }

  /**
   * Crée un compte utilisateur à l'initiative du Superadmin.
   * Le mot de passe temporaire est auto-généré (CSPRNG 16 caractères) et retourné
   * en clair une seule fois dans la réponse HTTP — il n'est JAMAIS journalisé.
   *
   * @param dto       Données de création (sans champ password)
   * @param authorId  UUID du Superadmin effectuant la création
   * @returns         L'utilisateur créé + le mot de passe temporaire en clair
   */
  async createByAdmin(
    dto: CreateUserByAdminDto,
    authorId: string,
  ): Promise<{ utilisateur: User; motDePasseTemporaire: string }> {
    // 1. Unicité username & email
    const existingUsername = await this.userRepository.findOne({ where: { username: dto.username } });
    if (existingUsername) {
      throw new ConflictException(`Le nom d'utilisateur "${dto.username}" est déjà utilisé.`);
    }
    const existingEmail = await this.userRepository.findOne({ where: { email: dto.email } });
    if (existingEmail) {
      throw new ConflictException(`L'adresse email "${dto.email}" est déjà utilisée.`);
    }

    // 2. Validation du rôle
    const role = await this.rolesService.findById(dto.roleId);

    // 3. Validation de l'organisation et cohérence métier
    let organization: Organization | null = null;
    if (dto.organizationId) {
      organization = await this.organizationsService.findById(dto.organizationId);
    }
    this.validateRoleAndOrganizationCoherence(role.name, organization, dto.agentType);

    // 4. Synchronisation Dolibarr (si nom du tiers fourni)
    let dolibarrTiersId: string | undefined = dto.dolibarrTiersId;
    if (dto.nomTiers) {
      try {
        const idTiers = await this.tiersDolibarrService.synchroniserTiers(
          dto.nomTiers,
          dto.typeClient ?? 'client',
          {
            email: dto.emailTiers,
            phone: dto.phoneTiers,
            address: dto.adresse,
            zip: dto.codePostal,
            town: dto.ville,
          },
        );
        dolibarrTiersId = String(idTiers);
        this.logger.log(`Tiers Dolibarr créé avec l'ID ${dolibarrTiersId} pour l'utilisateur ${dto.username}`);
      } catch (err: unknown) {
        // La synchronisation Dolibarr est non-bloquante : on avertit mais on ne lève pas
        const message = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `Synchronisation Dolibarr échouée pour "${dto.nomTiers}" — le compte sera créé sans ID tiers. Erreur : ${message}`,
        );
      }
    }

    // 5. Génération du mot de passe temporaire (CSPRNG, 16 caractères, 4 classes)
    const motDePasseTemporaire = this.passwordGeneratorService.genererMotDePasse({ length: 16 });

    // 6. Hachage bcrypt ($2b$12$...)
    const passwordHash = await this.passwordHashService.hacherMotDePasse(motDePasseTemporaire);

    // 7. Création atomique de l'utilisateur + activation abonnement 1 mois si rôle éligible
    const utilisateur = await this.persisterUtilisateurAvecAbonnement({
      userData: {
        username: dto.username,
        email: dto.email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phoneNumber: dto.phoneNumber,
        address: dto.address,
        roleId: dto.roleId,
        organizationId: dto.organizationId || undefined,
        agentType: dto.agentType,
        subRole: dto.subRole,
        dolibarrTiersId: dolibarrTiersId || undefined,
        isActive: true,
        isSuspended: false,
      },
      roleName: role.name,
      authorId,
      auditDetails: {
        username: dto.username,
        email: dto.email,
        roleName: role.name,
        agentType: dto.agentType,
        dolibarrTiersId: dolibarrTiersId || undefined,
        createdBySuperAdmin: true,
      },
    });

    // Le mot de passe temporaire est retourné une seule fois — JAMAIS journalisé
    return { utilisateur, motDePasseTemporaire };
  }

  /**
   * Crée en une seule opération une entreprise (synchronisée dans le module
   * Tiers Dolibarr) et le compte de son responsable, rattaché à cette
   * entreprise. Si la création du compte échoue, l'entreprise est annulée.
   */
  async createEnterpriseWithManager(
    dto: CreateEnterpriseWithManagerDto,
    authorId: string,
  ): Promise<{
    organisation: Organization;
    utilisateur: User;
    motDePasseTemporaire: string;
  }> {
    const existingUsername = await this.userRepository.findOne({
      where: { username: dto.responsable.username },
    });
    if (existingUsername) {
      throw new ConflictException(
        `Le nom d'utilisateur "${dto.responsable.username}" est déjà utilisé.`,
      );
    }
    const existingEmail = await this.userRepository.findOne({
      where: { email: dto.responsable.email },
    });
    if (existingEmail) {
      throw new ConflictException(
        `L'adresse email "${dto.responsable.email}" est déjà utilisée.`,
      );
    }

    const role = dto.responsable.roleId
      ? await this.rolesService.findById(dto.responsable.roleId)
      : await this.rolesService.findByName(RoleName.COMPANY_MANAGER);
    if (!role || role.name !== RoleName.COMPANY_MANAGER) {
      throw new BadRequestException(
        "Le responsable d'une entreprise doit impérativement avoir le rôle COMPANY_MANAGER.",
      );
    }

    if (dto.type !== OrganizationType.COMPANY) {
      throw new BadRequestException(
        "Une entreprise doit être créée avec le type d'organisation COMPANY.",
      );
    }

    const organisationDto = {
      ...dto,
      email: dto.email ?? dto.responsable.email,
      address: dto.address ?? dto.responsable.address,
      responsableNom:
        dto.responsableNom ??
        `${dto.responsable.firstName} ${dto.responsable.lastName}`.trim(),
      contactResponsable: dto.contactResponsable ?? dto.responsable.phoneNumber,
      synchroniserDolibarr: true,
    };

    const organisation = await this.organizationsService.create(
      organisationDto,
      authorId,
    );

    try {
      const result = await this.createByAdmin(
        {
          username: dto.responsable.username,
          email: dto.responsable.email,
          firstName: dto.responsable.firstName,
          lastName: dto.responsable.lastName,
          phoneNumber: dto.responsable.phoneNumber,
          address: dto.responsable.address ?? dto.address,
          roleId: role.id,
          organizationId: organisation.id,
          dolibarrTiersId: organisation.dolibarrTiersId,
        },
        authorId,
      );

      return {
        organisation,
        utilisateur: result.utilisateur,
        motDePasseTemporaire: result.motDePasseTemporaire,
      };
    } catch (error: unknown) {
      // Compensation : on ne garde pas une entreprise orpheline de responsable.
      await this.organizationsService.deleteById(organisation.id);
      throw error;
    }
  }

  async create(dto: CreateUserDto, authorId?: string): Promise<User> {
    // 1. Unicité du username et de l'email
    const existingUsername = await this.userRepository.findOne({ where: { username: dto.username } });
    if (existingUsername) {
      throw new ConflictException(`Le nom d'utilisateur "${dto.username}" est déjà utilisé.`);
    }

    const existingEmail = await this.userRepository.findOne({ where: { email: dto.email } });
    if (existingEmail) {
      throw new ConflictException(`L'adresse email "${dto.email}" est déjà utilisée.`);
    }

    // 2. Validation du rôle
    const role = await this.rolesService.findById(dto.roleId);

    // 3. Validation de l'organisation et cohérence métier
    let organization: Organization | null = null;
    if (dto.organizationId) {
      organization = await this.organizationsService.findById(dto.organizationId);
    }

    // Règles métier strictes selon le rôle et le type d'organisation
    this.validateRoleAndOrganizationCoherence(role.name, organization, dto.agentType);

    // 4. Hachage du mot de passe avec Argon2id
    const passwordHash = await this.passwordHasher.hash(dto.password);

    // 5. Création atomique de l'utilisateur + activation abonnement 1 mois si rôle éligible
    return this.persisterUtilisateurAvecAbonnement({
      userData: {
        username: dto.username,
        email: dto.email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phoneNumber: dto.phoneNumber,
        roleId: dto.roleId,
        organizationId: dto.organizationId || undefined,
        agentType: dto.agentType,
        subRole: dto.subRole || dto.sous_role,
        dolibarrTiersId: dto.dolibarrTiersId || dto.dolibarr_tiers_id,
        isActive: true,
        isSuspended: false,
      },
      roleName: role.name,
      authorId,
      auditDetails: {
        username: dto.username,
        email: dto.email,
        roleName: role.name,
        agentType: dto.agentType,
      },
    });
  }

  private validateRoleAndOrganizationCoherence(
    roleName: RoleName,
    organization: Organization | null,
    agentType?: AgentType,
  ) {
    switch (roleName) {
      case RoleName.SUPER_ADMIN:
        break;

      case RoleName.COMPANY_MANAGER:
        if (!organization) {
          throw new BadRequestException(
            "Un responsable d'entreprise (COMPANY_MANAGER) doit obligatoirement être rattaché à une organisation.",
          );
        }
        if (organization.type !== OrganizationType.COMPANY) {
          throw new BadRequestException(
            `Un COMPANY_MANAGER ne peut être rattaché qu'à une organisation de type COMPANY (actuel : ${organization.type}).`,
          );
        }
        break;

      case RoleName.STOCK_MANAGER:
        if (!organization) {
          throw new BadRequestException(
            "Le gestionnaire de stock (STOCK_MANAGER) doit être rattaché à l'organisation interne PHAOS.",
          );
        }
        if (organization.type !== OrganizationType.PHAOS) {
          throw new BadRequestException(
            `Le rôle STOCK_MANAGER est réservé à l'organisation interne PHAOS (actuel : ${organization.type}).`,
          );
        }
        break;

      case RoleName.FIELD_AGENT:
        if (!agentType) {
          throw new BadRequestException(
            "Un agent terrain (FIELD_AGENT) doit spécifier son type d'agent (INTERNAL, RESELLER, DISTRIBUTOR).",
          );
        }
        if (agentType === AgentType.INTERNAL) {
          if (organization && organization.type !== OrganizationType.PHAOS) {
            throw new BadRequestException(
              "Un agent terrain interne (INTERNAL) doit être rattaché à l'organisation PHAOS.",
            );
          }
        } else if (agentType === AgentType.RESELLER) {
          if (!organization || organization.type !== OrganizationType.RESELLER) {
            throw new BadRequestException(
              "Un agent revendeur (RESELLER) doit être rattaché à une organisation de type RESELLER.",
            );
          }
        } else if (agentType === AgentType.DISTRIBUTOR) {
          if (!organization || organization.type !== OrganizationType.DISTRIBUTOR) {
            throw new BadRequestException(
              "Un agent distributeur (DISTRIBUTOR) doit être rattaché à une organisation de type DISTRIBUTOR.",
            );
          }
        }
        break;

      case RoleName.MINISTRY:
        if (!organization) {
          throw new BadRequestException(
            "Un représentant ministériel (MINISTRY) doit être rattaché à une organisation.",
          );
        }
        if (organization.type !== OrganizationType.MINISTRY) {
          throw new BadRequestException(
            `Un représentant ministériel doit appartenir à une organisation de type MINISTRY (actuel : ${organization.type}).`,
          );
        }
        break;

      case RoleName.DONOR:
        if (!organization) {
          throw new BadRequestException(
            "Un bailleur de fonds (DONOR) doit être rattaché à une organisation.",
          );
        }
        if (organization.type !== OrganizationType.DONOR) {
          throw new BadRequestException(
            `Un bailleur de fonds doit appartenir à une organisation de type DONOR (actuel : ${organization.type}).`,
          );
        }
        break;

      default:
        break;
    }
  }

  async findAll(organizationId?: string): Promise<User[]> {
    const qb = this.userRepository.createQueryBuilder('user')
      .leftJoinAndSelect('user.role', 'role')
      .leftJoinAndSelect('user.organization', 'organization')
      .orderBy('user.createdAt', 'DESC');

    if (organizationId) {
      qb.where('user.organizationId = :organizationId', { organizationId });
    }

    return qb.getMany();
  }

  async findById(id: string): Promise<User> {
    const where: FindOptionsWhere<User> = { id };
    const relations: FindOptionsRelations<User> = {
      role: {
        rolePermissions: {
          permission: true,
        },
      },
      organization: true,
      abonnement: true,
    };
    const user = await this.userRepository.findOne({ where, relations });
    if (!user) {
      throw new NotFoundException(`Utilisateur avec l'ID "${id}" introuvable.`);
    }
    return user;
  }

  async findByUsername(username: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { username },
      relations: {
        role: {
          rolePermissions: {
            permission: true,
          },
        },
        organization: true,
      },
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userRepository.findOne({
      where: { email },
      relations: {
        role: {
          rolePermissions: {
            permission: true,
          },
        },
        organization: true,
      },
    });
  }

  async update(id: string, dto: UpdateUserDto, authorId?: string): Promise<User> {
    const user = await this.findById(id);

    if (dto.email && dto.email !== user.email) {
      const existingEmail = await this.userRepository.findOne({ where: { email: dto.email } });
      if (existingEmail) {
        throw new ConflictException(`L'email "${dto.email}" est déjà utilisé.`);
      }
      user.email = dto.email;
    }

    if (dto.firstName) user.firstName = dto.firstName;
    if (dto.lastName) user.lastName = dto.lastName;
    if (dto.phoneNumber !== undefined) user.phoneNumber = dto.phoneNumber;

    let roleName = user.role.name;
    if (dto.roleId && dto.roleId !== user.roleId) {
      const newRole = await this.rolesService.findById(dto.roleId);
      user.roleId = dto.roleId;
      user.role = newRole;
      roleName = newRole.name;

      await this.auditService.log({
        userId: authorId,
        action: AuditAction.ROLE_ASSIGN,
        entity: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        details: { oldRoleId: user.roleId, newRoleId: dto.roleId, roleName },
      });
    }

    if (dto.subRole !== undefined || dto.sous_role !== undefined) {
      user.subRole = dto.subRole ?? dto.sous_role;
    }

    if (dto.dolibarrTiersId !== undefined || dto.dolibarr_tiers_id !== undefined) {
      user.dolibarrTiersId = dto.dolibarrTiersId ?? dto.dolibarr_tiers_id;
    }

    if (dto.organizationId !== undefined) {
      user.organizationId = dto.organizationId;
    }

    if (dto.agentType !== undefined) {
      user.agentType = dto.agentType;
    }

    // Validation de cohérence si organisation ou rôle a changé
    if (dto.roleId || dto.organizationId || dto.agentType !== undefined) {
      let org: Organization | null = null;
      if (user.organizationId) {
        org = await this.organizationsService.findById(user.organizationId);
      }
      this.validateRoleAndOrganizationCoherence(roleName, org, user.agentType);
    }

    if (dto.isActive !== undefined) {
      user.isActive = dto.isActive;
      await this.auditService.log({
        userId: authorId,
        action: AuditAction.USER_STATUS_CHANGE,
        entity: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        details: { isActive: dto.isActive },
      });
    }

    if (dto.isSuspended !== undefined) {
      user.isSuspended = dto.isSuspended;
      await this.auditService.log({
        userId: authorId,
        action: AuditAction.USER_STATUS_CHANGE,
        entity: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        details: { isSuspended: dto.isSuspended },
      });
    }

    await this.userRepository.save(user);

    await this.auditService.log({
      userId: authorId,
      action: AuditAction.USER_UPDATE,
      entity: 'User',
      entityId: user.id,
      organizationId: user.organizationId,
      details: dto,
    });

    return this.findById(id);
  }

  async updatePassword(userId: string, newPasswordHash: string): Promise<void> {
    await this.userRepository.update(userId, { passwordHash: newPasswordHash });
  }

  async updateLastLogin(userId: string): Promise<void> {
    await this.userRepository.update(userId, { lastLoginAt: new Date() });
  }

  async delete(id: string, authorId?: string): Promise<void> {
    const user = await this.findById(id);
    await this.userRepository.softDelete(id);

    await this.auditService.log({
      userId: authorId,
      action: 'USER_DELETE',
      entity: 'User',
      entityId: id,
      organizationId: user.organizationId,
      details: { username: user.username, email: user.email },
    });
  }
}
