import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  BadGatewayException,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, FindOptionsRelations, FindOptionsWhere, In } from 'typeorm';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { CreateUserByAdminDto } from './dto/create-user-by-admin.dto';
import { CreateEnterpriseWithManagerDto } from '../auth/dto/create-enterprise-with-manager.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { RolesService } from '../roles/roles.service';
import { OrganizationsService } from '../../organizations/organizations.service';
import { ProjetsService } from '../../projets/projets.service';
import { PasswordHasherService } from '../../../infrastructure/security/password-hasher.service';
import { PasswordHashService } from '../../../infrastructure/security/password-hash.service';
import { PasswordGeneratorService } from '../../../infrastructure/security/password-generator.service';
import { TiersDolibarrService } from '../../dolibarr/application/tiers-dolibarr.service';
import { AuditService } from '../../audit/audit.service';
import { AbonnementsService } from '../../abonnements/abonnements/abonnements.service';
import { Abonnement } from '../../abonnements/entities/abonnement.entity';
import { MailService } from '../../mail/mail.service';
import { DolibarrService } from '../../dolibarr/dolibarr/dolibarr.service';
import { LotProduit } from '../../products/entities/lot-produit.entity';
import { Produit } from '../../products/entities/produit.entity';
import {
  RoleName,
  OrganizationType,
  AgentType,
  AuditAction,
  StatutValidationCompte,
} from '../../../common/enums';
import { Organization } from '../../organizations/entities/organization.entity';
import { MinistryProfile } from '../../organizations/entities/ministry-profile.entity';
import { DonorProfile } from '../../organizations/entities/donor-profile.entity';
import { UserSession } from '../sessions/entities/user-session.entity';
import { AuditLog } from '../../audit/entities/audit-log.entity';
import { Projet } from '../../projets/entities/projet.entity';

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
    private readonly projetsService: ProjetsService,
    private readonly auditService: AuditService,
    private readonly dataSource: DataSource,
    private readonly abonnementsService: AbonnementsService,
    private readonly eventEmitter: EventEmitter2,
    @Optional()
    private readonly mailService?: MailService,
    @Optional()
    private readonly dolibarrService?: DolibarrService,
  ) {}

  private async rattacherLotEtDolibarrSiResponsable(
    roleName: string,
    organization: Organization | undefined,
    responsableNom: string,
    lotId?: string,
  ): Promise<void> {
    if (roleName !== RoleName.RESPONSABLE_ENTREPRISE || !organization || !lotId) return;
    const lotRepo = this.dataSource.getRepository(LotProduit);
    const lot = await lotRepo.findOne({ where: { id: lotId } });
    if (!lot) return;

    if (!organization.dolibarrTiersId || !this.dolibarrService) {
      throw new BadGatewayException(
        'Le rattachement produit requiert un ID d’entreprise Dolibarr et le service de synchronisation.',
      );
    }

    const produits = await this.dataSource.getRepository(Produit).find({
      where: { lot_produit_id: lot.id },
    });
    if (produits.length > 0) {
      await this.dolibarrService.rattacherEntrepriseEtResponsableAuLot(produits, {
        entrepriseNom: organization.name,
        responsableNom,
        dolibarrTiersId: organization.dolibarrTiersId,
        lotCode: lot.code_lot,
      });
    }
    await lotRepo.update(lot.id, { id_entreprise_ref: organization.id });
  }

  /**
   * Persiste un utilisateur et, si son rôle est éligible (RESPONSABLE_ENTREPRISE, BAILLEUR, MINISTERE),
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
    const role = await this.rolesService.findById(dto.roleId);
    const telephone = (dto.telephone || dto.phoneNumber)?.trim() || undefined;

    if (telephone) {
      const existingTel = await this.userRepository.findOne({
        where: [{ telephone }, { phoneNumber: telephone }],
      });
      if (existingTel) {
        throw new ConflictException(`Le numéro de téléphone "${telephone}" est déjà utilisé.`);
      }
    }

    const baseDigits = telephone ? telephone.replace(/\D/g, '') : '';
    const username =
      dto.username?.trim() ||
      (baseDigits ? `agent_${baseDigits}` : `user_${Date.now()}`);
    const email = dto.email?.trim() || `${username}@phaos.local`;

    // 1. Unicité username & email
    const existingUsername = await this.userRepository.findOne({ where: { username } });
    if (existingUsername) {
      throw new ConflictException(`Le nom d'utilisateur "${username}" est déjà utilisé.`);
    }
    const existingEmail = await this.userRepository.findOne({ where: { email } });
    if (existingEmail) {
      throw new ConflictException(`L'adresse email "${email}" est déjà utilisée.`);
    }

    const agentType =
      role.name === RoleName.AGENT_TERRAIN && !dto.agentType
        ? AgentType.INTERNE
        : dto.agentType;

    // 3. Validation de l'organisation et cohérence métier
    let organization: Organization | null = null;
    if (dto.organizationId) {
      organization = await this.organizationsService.findById(dto.organizationId);
    }
    this.validateRoleAndOrganizationCoherence(role.name, organization, agentType);

    // 4. Synchronisation Dolibarr (non bloquante).
    // Pour un Ministère/Bailleur, la liaison institutionnelle est privilégiée et
    // le nom de l'organisation sert de raison sociale par défaut.
    const estInstitution =
      role.name === RoleName.MINISTERE || role.name === RoleName.BAILLEUR;
    // Validation anticipée : aucun utilisateur n'est créé si un projet
    // sélectionné n'existe pas.
    if (estInstitution && dto.projet_ids !== undefined) {
      await this.projetsService.verifierProjetsExistants(dto.projet_ids);
    }
    // Un agent terrain n'est ni un client ni un prospect : aucune
    // synchronisation Dolibarr et aucun ID tiers, quel que soit son type.
    const estAgentTerrain = role.name === RoleName.AGENT_TERRAIN;
    const nomTiers = estAgentTerrain
      ? undefined
      : dto.nomTiers?.trim() ||
        (estInstitution ? organization?.name?.trim() : undefined);

    let dolibarrTiersId: string | undefined = estAgentTerrain
      ? undefined
      : dto.dolibarrTiersId;
    if (nomTiers) {
      try {
        if (estInstitution) {
          const tiers = await this.tiersDolibarrService.recupererOuLierTiersProjet({
            typeTiers:
              role.name === RoleName.MINISTERE ? 'ministere' : 'bailleur',
            nom: nomTiers,
            identifiantPhaos: organization?.id,
            projetIds: dto.projet_ids,
          });
          dolibarrTiersId = String(tiers.id);
        } else {
          const idTiers = await this.tiersDolibarrService.synchroniserTiers(
            nomTiers,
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
        }
        this.logger.log(
          `Tiers Dolibarr ${dolibarrTiersId} lié à l'utilisateur ${dto.username}`,
        );

        // Conserve la liaison Dolibarr sur l'organisation institutionnelle.
        if (estInstitution && organization && dolibarrTiersId) {
          try {
            await this.organizationsService.enregistrerTiersDolibarr(
              organization.id,
              dolibarrTiersId,
            );
            organization.dolibarrTiersId = dolibarrTiersId;
          } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            this.logger.warn(
              `ID tiers Dolibarr non enregistré sur l'organisation ${organization.id} : ${message}`,
            );
          }
        }
      } catch (err: unknown) {
        // La synchronisation Dolibarr est non-bloquante : on avertit mais on ne lève pas
        const message = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `Synchronisation Dolibarr échouée pour "${nomTiers}" — le compte sera créé sans ID tiers. Erreur : ${message}`,
        );
      }
    }

    // 5. Génération du mot de passe temporaire (CSPRNG, 16 caractères, 4 classes)
    const motDePasseTemporaire = this.passwordGeneratorService.genererMotDePasse({ length: 16 });

    // 6. Hachage bcrypt ($2b$12$...)
    const passwordHash = await this.passwordHashService.hacherMotDePasse(motDePasseTemporaire);
    const codePinHash = dto.code_pin
      ? await this.passwordHashService.hacherMotDePasse(dto.code_pin.trim())
      : null;

    // 7. Création atomique de l'utilisateur + activation abonnement 1 mois si rôle éligible
    const utilisateur = await this.persisterUtilisateurAvecAbonnement({
      userData: {
        username,
        email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phoneNumber: telephone ?? dto.phoneNumber,
        telephone: telephone ?? null,
        code_pin_hash: codePinHash,
        address: dto.address,
        roleId: dto.roleId,
        organizationId: dto.organizationId || undefined,
        agentType,
        subRole: dto.subRole,
        dolibarrTiersId: estAgentTerrain ? null : dolibarrTiersId || undefined,
        isActive: true,
        isSuspended: false,
      },
      roleName: role.name,
      authorId,
      auditDetails: {
        username,
        email,
        telephone,
        roleName: role.name,
        agentType,
        dolibarrTiersId: estAgentTerrain ? null : dolibarrTiersId || undefined,
        createdBySuperAdmin: true,
      },
    });

    // 8. Rattachement des projets au compte Ministère/Bailleur.
    if (estInstitution && organization && dto.projet_ids !== undefined) {
      const typeOrganisation =
        role.name === RoleName.MINISTERE
          ? OrganizationType.MINISTERE
          : OrganizationType.BAILLEUR;
      await this.projetsService.lierProjetsAOrganisation(
        organization.id,
        typeOrganisation,
        dto.projet_ids,
        organization.name,
      );
    }

    const lotId = dto.lotProduitId || dto.lot_id;
    if (lotId) {
      await this.rattacherLotEtDolibarrSiResponsable(
        role.name,
        organization ?? undefined,
        `${dto.firstName} ${dto.lastName}`.trim(),
        lotId,
      );
    }

    // Le mot de passe temporaire est retourné une seule fois — JAMAIS journalisé
    return {
      utilisateur: await this.findById(utilisateur.id),
      motDePasseTemporaire,
    };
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
      : await this.rolesService.findByName(RoleName.RESPONSABLE_ENTREPRISE);
    if (!role || role.name !== RoleName.RESPONSABLE_ENTREPRISE) {
      throw new BadRequestException(
        "Le responsable d'une entreprise doit impérativement avoir le rôle RESPONSABLE_ENTREPRISE.",
      );
    }

    if (dto.type !== OrganizationType.ENTREPRISE) {
      throw new BadRequestException(
        "Une entreprise doit être créée avec le type d'organisation ENTREPRISE.",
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
        dolibarrTiersId:
          role.name === RoleName.AGENT_TERRAIN
            ? null
            : dto.dolibarrTiersId || dto.dolibarr_tiers_id,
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
      case RoleName.SUPERADMIN:
        break;

      case RoleName.RESPONSABLE_ENTREPRISE:
        if (!organization) {
          throw new BadRequestException(
            "Un responsable d'entreprise (RESPONSABLE_ENTREPRISE) doit obligatoirement être rattaché à une organisation.",
          );
        }
        if (organization.type !== OrganizationType.ENTREPRISE) {
          throw new BadRequestException(
            `Un RESPONSABLE_ENTREPRISE ne peut être rattaché qu'à une organisation de type ENTREPRISE (actuel : ${organization.type}).`,
          );
        }
        break;

      case RoleName.RESPONSABLE_STOCK:
        if (!organization) {
          throw new BadRequestException(
            "Le gestionnaire de stock (RESPONSABLE_STOCK) doit être rattaché à l'organisation interne PHAOS.",
          );
        }
        if (organization.type !== OrganizationType.PHAOS) {
          throw new BadRequestException(
            `Le rôle RESPONSABLE_STOCK est réservé à l'organisation interne PHAOS (actuel : ${organization.type}).`,
          );
        }
        break;

      case RoleName.AGENT_TERRAIN:
        if (!agentType) {
          throw new BadRequestException(
            "Un agent terrain (AGENT_TERRAIN) doit spécifier son type d'agent (INTERNE, REVENDEUR, DISTRIBUTEUR).",
          );
        }
        // L'organisation est facultative pour tout agent terrain (INTERNE, REVENDEUR, DISTRIBUTEUR).
        break;

      case RoleName.MINISTERE:
        if (!organization) {
          throw new BadRequestException(
            "Un représentant ministériel (MINISTERE) doit être rattaché à une organisation.",
          );
        }
        if (organization.type !== OrganizationType.MINISTERE) {
          throw new BadRequestException(
            `Un représentant ministériel doit appartenir à une organisation de type MINISTERE (actuel : ${organization.type}).`,
          );
        }
        break;

      case RoleName.BAILLEUR:
        if (!organization) {
          throw new BadRequestException(
            "Un bailleur de fonds (BAILLEUR) doit être rattaché à une organisation.",
          );
        }
        if (organization.type !== OrganizationType.BAILLEUR) {
          throw new BadRequestException(
            `Un bailleur de fonds doit appartenir à une organisation de type BAILLEUR (actuel : ${organization.type}).`,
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
      .leftJoinAndSelect('organization.ministryProfile', 'ministryProfile')
      .leftJoinAndSelect('organization.donorProfile', 'donorProfile')
      .orderBy('user.createdAt', 'DESC');

    if (organizationId) {
      qb.where('user.organizationId = :organizationId', { organizationId });
    }

    const utilisateurs = await qb.getMany();
    await Promise.all(
      utilisateurs.map((utilisateur) =>
        this.enrichirCompteInstitutionnel(utilisateur),
      ),
    );
    return utilisateurs;
  }

  async findById(id: string): Promise<User> {
    const where: FindOptionsWhere<User> = { id };
    const relations: FindOptionsRelations<User> = {
      role: {
        rolePermissions: {
          permission: true,
        },
      },
      organization: {
        ministryProfile: true,
        donorProfile: true,
      },
      abonnement: true,
    };
    const user = await this.userRepository.findOne({ where, relations });
    if (!user) {
      throw new NotFoundException(`Utilisateur avec l'ID "${id}" introuvable.`);
    }
    return this.enrichirCompteInstitutionnel(user);
  }

  /**
   * Complète un compte Ministère/Bailleur avec les projets qu'il porte,
   * l'union des régions correspondantes et son statut de validation.
   *
   * Aucun champ n'est persisté sur `users` : la relation est déduite des
   * colonnes `projets.ministere_id` / `projets.bailleur_id` et le statut est
   * lu dans le `metadata` du profil de l'organisation.
   */
  private async enrichirCompteInstitutionnel(user: User): Promise<User> {
    const roleName = user.role?.name;
    if (
      !roleName ||
      (roleName !== RoleName.MINISTERE && roleName !== RoleName.BAILLEUR)
    ) {
      return user;
    }
    if (!user.organizationId) {
      user.projet_ids = [];
      user.regions = [];
      user.statut_validation = StatutValidationCompte.EN_ATTENTE;
      user.valide_par = null;
      user.date_validation = null;
      user.motif_rejet = null;
      return user;
    }

    const typeOrganisation =
      roleName === RoleName.MINISTERE
        ? OrganizationType.MINISTERE
        : OrganizationType.BAILLEUR;

    try {
      const projets = await this.projetsService.listerParOrganisation(
        user.organizationId,
        typeOrganisation,
      );
      user.projet_ids = projets.map((projet) => projet.id);
      user.regions = [
        ...new Set(projets.flatMap((projet) => projet.regions ?? [])),
      ].sort((a, b) => a.localeCompare(b, 'fr'));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Projets du compte ${user.id} indisponibles : ${message}`,
      );
      user.projet_ids = user.projet_ids ?? [];
      user.regions = user.regions ?? [];
    }

    const metadata =
      (typeOrganisation === OrganizationType.MINISTERE
        ? user.organization?.ministryProfile?.metadata
        : user.organization?.donorProfile?.metadata) ?? {};
    user.statut_validation =
      (metadata.statutValidation as StatutValidationCompte) ??
      StatutValidationCompte.EN_ATTENTE;
    user.valide_par = (metadata.validePar as string) ?? null;
    user.date_validation = (metadata.dateValidation as string) ?? null;
    user.motif_rejet = (metadata.motifRejet as string) ?? null;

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

  async findByTelephone(telephone: string): Promise<User | null> {
    const clean = telephone.trim();
    return this.userRepository.findOne({
      where: [{ telephone: clean }, { phoneNumber: clean }],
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

    if (user.role?.name === RoleName.AGENT_TERRAIN) {
      user.dolibarrTiersId = null;
    } else if (dto.dolibarrTiersId !== undefined || dto.dolibarr_tiers_id !== undefined) {
      user.dolibarrTiersId = dto.dolibarrTiersId ?? dto.dolibarr_tiers_id;
    }

    if (dto.organizationId !== undefined) {
      user.organizationId = dto.organizationId ?? undefined;
    }

    if (dto.agentType !== undefined) {
      user.agentType = dto.agentType;
    }

    // Validation de cohérence si organisation ou rôle a changé
    if (
      dto.roleId ||
      dto.organizationId !== undefined ||
      dto.agentType !== undefined
    ) {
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

    // Validation anticipée des projets institutionnels avant toute écriture.
    if (
      dto.projet_ids !== undefined &&
      (roleName === RoleName.MINISTERE || roleName === RoleName.BAILLEUR)
    ) {
      await this.projetsService.verifierProjetsExistants(dto.projet_ids);
    }

    await this.userRepository.save(user);

    // Mise à jour de la liste des projets portés par un compte institutionnel.
    if (
      dto.projet_ids !== undefined &&
      user.organizationId &&
      (roleName === RoleName.MINISTERE || roleName === RoleName.BAILLEUR)
    ) {
      const organisation = await this.organizationsService.findById(
        user.organizationId,
      );
      await this.projetsService.lierProjetsAOrganisation(
        organisation.id,
        roleName === RoleName.MINISTERE
          ? OrganizationType.MINISTERE
          : OrganizationType.BAILLEUR,
        dto.projet_ids,
        organisation.name,
      );
    }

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

  /**
   * Tâche 2.2C — Génère un nouveau mot de passe temporaire pour chaque compte
   * Ministère / Bailleur, persiste le hash en base (sans altérer dolibarrTiersId),
   * active l'utilisateur et l'abonnement si nécessaire, puis déclenche l'envoi
   * d'e-mail via MailService sans interrompre le lot en cas d'échec unitaire.
   */
  async genererMotsDePasseInstitutionnelsEnMasse(
    options?: { type?: 'ALL' | 'BAILLEUR' | 'MINISTERE'; userIds?: string[] },
    authorId?: string,
  ) {
    const rolesCibles: RoleName[] =
      options?.type === 'BAILLEUR'
        ? [RoleName.BAILLEUR]
        : options?.type === 'MINISTERE'
          ? [RoleName.MINISTERE]
          : [RoleName.MINISTERE, RoleName.BAILLEUR];

    const qb = this.userRepository
      .createQueryBuilder('user')
      .leftJoinAndSelect('user.role', 'role')
      .leftJoinAndSelect('user.organization', 'organization')
      .leftJoinAndSelect('user.abonnement', 'abonnement')
      .where('role.name IN (:...roles)', { roles: rolesCibles });

    if (options?.userIds && options.userIds.length > 0) {
      qb.andWhere('user.id IN (:...userIds)', { userIds: options.userIds });
    }

    const utilisateurs = await qb.orderBy('user.createdAt', 'DESC').getMany();

    const resultats: {
      user_id: string;
      organization_id: string | null;
      nom_organisation: string;
      type: 'BAILLEUR' | 'MINISTERE';
      email: string;
      username: string;
      mot_de_passe_genere: string;
      dolibarr_tiers_id: string | null;
      email_envoye: boolean;
      erreur_email?: string;
    }[] = [];

    let succesEnvoiEmail = 0;
    let echecsEnvoiEmail = 0;

    for (const user of utilisateurs) {
      const motDePasseClair = this.passwordGeneratorService.generate();
      const motDePasseHash = await this.passwordHasher.hash(motDePasseClair);

      // Mise à jour ciblée : ne touche jamais à dolibarrTiersId
      await this.userRepository.update(user.id, {
        passwordHash: motDePasseHash,
        isActive: true,
      });

      if (!user.abonnement && this.abonnementsService.estRoleEligible(user.role.name)) {
        try {
          await this.abonnementsService.activerAbonnementInitial(user.id, {
            dateDebut: new Date(),
          });
        } catch (err) {
          this.logger.warn(
            `Activation abonnement ignorée pour ${user.email} : ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      const estBailleur = user.role?.name === RoleName.BAILLEUR;
      const roleLabel = estBailleur ? 'Bailleur' : 'Ministère';
      const nomOrganisation = user.organization?.name || `${user.firstName} ${user.lastName}`.trim();
      const dolibarrTiersId = user.dolibarrTiersId || user.organization?.dolibarrTiersId || null;

      let emailEnvoye = false;
      let erreurEmail: string | undefined;

      if (!this.mailService) {
        erreurEmail = 'Service mail non disponible.';
        echecsEnvoiEmail++;
      } else {
        try {
          await this.mailService.sendInstitutionalCredentials({
            name: `${user.firstName} ${user.lastName}`.trim() || nomOrganisation,
            email: user.email,
            username: user.username,
            password: motDePasseClair,
            roleLabel,
            organisationNom: nomOrganisation,
            dolibarrTiersId,
          });
          emailEnvoye = true;
          succesEnvoiEmail++;
        } catch (err) {
          erreurEmail = err instanceof Error ? err.message : 'Échec d’envoi SMTP';
          echecsEnvoiEmail++;
          this.logger.warn(
            `[Génération masse] Échec e-mail pour ${user.email} : ${erreurEmail}`,
          );
        }
      }

      await this.auditService.log({
        userId: authorId,
        action: AuditAction.PASSWORD_CHANGE,
        entity: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        details: {
          bulkGeneration: true,
          emailEnvoye,
          ...(erreurEmail ? { erreurEmail } : {}),
        },
      });

      resultats.push({
        user_id: user.id,
        organization_id: user.organizationId ?? null,
        nom_organisation: nomOrganisation,
        type: estBailleur ? 'BAILLEUR' : 'MINISTERE',
        email: user.email,
        username: user.username,
        mot_de_passe_genere: motDePasseClair,
        dolibarr_tiers_id: dolibarrTiersId,
        email_envoye: emailEnvoye,
        ...(erreurEmail ? { erreur_email: erreurEmail } : {}),
      });
    }

    return {
      total: utilisateurs.length,
      succes_generation: resultats.length,
      succes_envoi_email: succesEnvoiEmail,
      echecs_envoi_email: echecsEnvoiEmail,
      resultats,
    };
  }

  /**
   * Tâche 2.5 — Supprime les comptes et organisations Bailleur / Ministère importés
   * (avec abonnements, sessions et détachement des projets) dans une transaction TypeORM.
   */
  async supprimerComptesInstitutionnelsImportes(): Promise<{
    organisations_supprimees: number;
    utilisateurs_supprimes: number;
  }> {
    return this.dataSource.transaction(async (manager) => {
      const orgRepo = manager.getRepository(Organization);
      const userRepo = manager.getRepository(User);
      const projetRepo = manager.getRepository(Projet);

      const orgs = await orgRepo.find({
        where: { type: In([OrganizationType.MINISTERE, OrganizationType.BAILLEUR]) },
      });
      const orgIds = orgs.map((o) => o.id);

      if (orgIds.length > 0) {
        await projetRepo
          .createQueryBuilder()
          .update(Projet)
          .set({ ministere_id: null, nom_ministere: null })
          .where('ministere_id IN (:...ids)', { ids: orgIds })
          .execute();
        await projetRepo
          .createQueryBuilder()
          .update(Projet)
          .set({ bailleur_id: null, nom_bailleur: null })
          .where('bailleur_id IN (:...ids)', { ids: orgIds })
          .execute();
      }

      const users = await userRepo
        .createQueryBuilder('user')
        .leftJoin('user.role', 'role')
        .where('role.name IN (:...roles)', { roles: [RoleName.MINISTERE, RoleName.BAILLEUR] })
        .orWhere(orgIds.length > 0 ? 'user.organizationId IN (:...orgIds)' : '1 = 0', { orgIds })
        .getMany();
      const userIds = users.map((u) => u.id);

      if (userIds.length > 0) {
        await manager.getRepository(Abonnement).delete({ utilisateur_id: In(userIds) });
        await manager.getRepository(UserSession).delete({ userId: In(userIds) });
        await manager
          .getRepository(AuditLog)
          .createQueryBuilder()
          .update(AuditLog)
          .set({ userId: () => 'NULL' })
          .where('userId IN (:...userIds)', { userIds })
          .execute();
        await userRepo.delete({ id: In(userIds) });
      }

      if (orgIds.length > 0) {
        await manager.getRepository(MinistryProfile).delete({ organizationId: In(orgIds) });
        await manager.getRepository(DonorProfile).delete({ organizationId: In(orgIds) });
        await orgRepo.delete({ id: In(orgIds) });
      }

      return {
        organisations_supprimees: orgIds.length,
        utilisateurs_supprimes: userIds.length,
      };
    });
  }
}
