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
import { CreateAgentTerrainDto } from './dto/create-agent-terrain.dto';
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
import { randomUUID } from 'crypto';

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

  /** Résout le rôle cible à partir de son nom français ou de son UUID. */
  private async resoudreRole(role?: string, idRole?: string) {
    if (role) {
      const roleTrouve = await this.rolesService.findByName(role as RoleName);
      if (!roleTrouve) {
        throw new NotFoundException(`Rôle "${role}" introuvable.`);
      }
      return roleTrouve;
    }
    if (idRole) {
      return this.rolesService.findById(idRole);
    }
    throw new BadRequestException("Le rôle de l'utilisateur est obligatoire.");
  }

  /**
   * Garde explicite : seuls BAILLEUR, MINISTERE et RESPONSABLE_ENTREPRISE
   * peuvent être synchronisés comme tiers Dolibarr. Un AGENT_TERRAIN reste
   * exclusivement local à la base PostgreSQL PHAOS.
   */
  private estRoleSynchronisableDolibarr(roleName: string): boolean {
    const decisionDolibarr = this.dolibarrService?.peutSynchroniserTiers(roleName);
    if (decisionDolibarr !== undefined) return decisionDolibarr;
    return (
      roleName === RoleName.BAILLEUR ||
      roleName === RoleName.MINISTERE ||
      roleName === RoleName.RESPONSABLE_ENTREPRISE
    );
  }

  /**
   * Crée un Agent terrain (AGENT_TERRAIN) uniquement dans la base PHAOS.
   * Contrat strict : nom, prénoms, téléphone et code PIN à 4 chiffres.
   */
  async creerAgentTerrain(
    dto: CreateAgentTerrainDto,
    authorId: string,
  ): Promise<User> {
    const { utilisateur } = await this.createByAdmin(
      {
        role: RoleName.AGENT_TERRAIN,
        nom: dto.nom.trim(),
        prenoms: dto.prenoms.trim(),
        telephone: dto.telephone.trim(),
        code_pin: dto.code_pin.trim(),
        type_agent: AgentType.INTERNE,
      },
      authorId,
    );
    return utilisateur;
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
    const role = await this.resoudreRole(dto.role, dto.id_role);
    const telephone = dto.telephone?.trim() || undefined;
    const prenoms = (dto.prenoms ?? dto.prenom ?? '').trim();
    const estAgentTerrain = role.name === RoleName.AGENT_TERRAIN;

    if (!prenoms) {
      throw new BadRequestException('Les prénoms sont obligatoires.');
    }

    if (estAgentTerrain) {
      if (!telephone) {
        throw new BadRequestException(
          "Le numéro de téléphone est obligatoire pour un Agent terrain.",
        );
      }
      if (!dto.code_pin || !/^\d{4}$/.test(dto.code_pin.trim())) {
        throw new BadRequestException(
          'Le code PIN doit contenir exactement 4 chiffres.',
        );
      }
    }

    if (telephone) {
      const existingTel = await this.userRepository.findOne({
        where: [{ telephone }, { phoneNumber: telephone }],
      });
      if (existingTel) {
        throw new ConflictException(`Le numéro de téléphone "${telephone}" est déjà utilisé.`);
      }
    }

    const baseDigits = telephone ? telephone.replace(/\D/g, '') : '';
    const identifiantTechnique = `agent_${baseDigits || randomUUID().slice(0, 8)}_${randomUUID().slice(0, 4)}`;
    const username = estAgentTerrain
      ? identifiantTechnique
      : dto.nom_utilisateur?.trim() ||
        (baseDigits ? `user_${baseDigits}` : `user_${Date.now()}`);
    const email = estAgentTerrain
      ? `${username}@phaos.local`
      : dto.email?.trim() || `${username}@phaos.local`;

    // 1. Unicité username & email
    const existingUsername = await this.userRepository.findOne({ where: { username } });
    if (existingUsername) {
      throw new ConflictException(`Le nom d'utilisateur "${username}" est déjà utilisé.`);
    }
    const existingEmail = await this.userRepository.findOne({ where: { email } });
    if (existingEmail) {
      throw new ConflictException(`L'adresse email "${email}" est déjà utilisée.`);
    }

    const agentType = estAgentTerrain
      ? dto.type_agent ?? AgentType.INTERNE
      : dto.type_agent;

    // 3. Validation de l'organisation et cohérence métier
    let organization: Organization | null = null;
    if (dto.id_organisation) {
      organization = await this.organizationsService.findById(dto.id_organisation);
    }
    this.validateRoleAndOrganizationCoherence(role.name, organization);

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
    // synchronisation Dolibarr et aucun ID tiers. La synchronisation est
    // réservée aux profils BAILLEUR, MINISTERE et RESPONSABLE_ENTREPRISE.
    const synchronisationDolibarrAutorisee =
      this.estRoleSynchronisableDolibarr(role.name);
    const nomTiers = synchronisationDolibarrAutorisee
      ? dto.nom_tiers?.trim() ||
        (estInstitution ? organization?.name?.trim() : undefined)
      : undefined;

    let dolibarrTiersId: string | undefined = synchronisationDolibarrAutorisee
      ? dto.dolibarr_tiers_id
      : undefined;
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
            dto.type_client ?? 'client',
            {
              email: dto.email_tiers,
              phone: dto.telephone_tiers,
              address: dto.adresse,
              zip: dto.code_postal,
              town: dto.ville,
            },
          );
          dolibarrTiersId = String(idTiers);
        }
        this.logger.log(
          `Tiers Dolibarr ${dolibarrTiersId} lié à l'utilisateur ${username}`,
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
        firstName: prenoms,
        lastName: dto.nom.trim(),
        phoneNumber: telephone,
        telephone: telephone ?? null,
        code_pin_hash: codePinHash,
        address: dto.adresse,
        roleId: role.id,
        organizationId: dto.id_organisation || undefined,
        agentType,
        subRole: dto.sous_role,
        dolibarrTiersId: synchronisationDolibarrAutorisee
          ? dolibarrTiersId || undefined
          : null,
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
        dolibarrTiersId: synchronisationDolibarrAutorisee
          ? dolibarrTiersId || undefined
          : null,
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

    const lotId = dto.lot_produit_id || dto.lot_id;
    if (lotId) {
      await this.rattacherLotEtDolibarrSiResponsable(
        role.name,
        organization ?? undefined,
        `${prenoms} ${dto.nom}`.trim(),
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
      where: { username: dto.responsable.nom_utilisateur },
    });
    if (existingUsername) {
      throw new ConflictException(
        `Le nom d'utilisateur "${dto.responsable.nom_utilisateur}" est déjà utilisé.`,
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

    const role = dto.responsable.id_role
      ? await this.rolesService.findById(dto.responsable.id_role)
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
      address: dto.address ?? dto.responsable.adresse,
      responsableNom:
        dto.responsableNom ??
        `${dto.responsable.prenom} ${dto.responsable.nom}`.trim(),
      contactResponsable: dto.contactResponsable ?? dto.responsable.telephone,
      synchroniserDolibarr: true,
    };

    const organisation = await this.organizationsService.create(
      organisationDto,
      authorId,
    );

    try {
      const result = await this.createByAdmin(
        {
          nom_utilisateur: dto.responsable.nom_utilisateur,
          email: dto.responsable.email,
          prenom: dto.responsable.prenom,
          nom: dto.responsable.nom,
          telephone: dto.responsable.telephone,
          adresse: dto.responsable.adresse ?? dto.address,
          id_role: role.id,
          id_organisation: organisation.id,
          dolibarr_tiers_id: organisation.dolibarrTiersId,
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
    // 1. Résolution du rôle (nom français ou UUID)
    const role = await this.resoudreRole(dto.role, dto.id_role);
    const estAgentTerrain = role.name === RoleName.AGENT_TERRAIN;
    const prenoms = (dto.prenoms ?? dto.prenom ?? '').trim();
    const telephone = dto.telephone?.trim() || undefined;

    if (!prenoms) {
      throw new BadRequestException('Les prénoms sont obligatoires.');
    }

    if (estAgentTerrain) {
      if (!telephone) {
        throw new BadRequestException(
          'Le numéro de téléphone est obligatoire pour un Agent terrain.',
        );
      }
      if (!dto.code_pin || !/^\d{4}$/.test(dto.code_pin.trim())) {
        throw new BadRequestException(
          'Le code PIN doit contenir exactement 4 chiffres.',
        );
      }
    }

    if (telephone) {
      const existingTel = await this.userRepository.findOne({
        where: [{ telephone }, { phoneNumber: telephone }],
      });
      if (existingTel) {
        throw new ConflictException(
          `Le numéro de téléphone "${telephone}" est déjà utilisé.`,
        );
      }
    }

    const baseDigits = telephone ? telephone.replace(/\D/g, '') : '';
    const username = estAgentTerrain
      ? `agent_${baseDigits || randomUUID().slice(0, 8)}_${randomUUID().slice(0, 4)}`
      : dto.nom_utilisateur?.trim() || `user_${Date.now()}`;
    const email = estAgentTerrain
      ? `${username}@phaos.local`
      : dto.email?.trim() || `${username}@phaos.local`;

    // 2. Unicité du username et de l'email
    const existingUsername = await this.userRepository.findOne({ where: { username } });
    if (existingUsername) {
      throw new ConflictException(`Le nom d'utilisateur "${username}" est déjà utilisé.`);
    }

    const existingEmail = await this.userRepository.findOne({ where: { email } });
    if (existingEmail) {
      throw new ConflictException(`L'adresse email "${email}" est déjà utilisée.`);
    }

    // 3. Validation de l'organisation et cohérence métier
    let organization: Organization | null = null;
    if (dto.id_organisation) {
      organization = await this.organizationsService.findById(dto.id_organisation);
    }

    const agentType = estAgentTerrain
      ? dto.type_agent ?? AgentType.INTERNE
      : dto.type_agent;

    // Règles métier strictes selon le rôle et le type d'organisation
    this.validateRoleAndOrganizationCoherence(role.name, organization);

    // 4. Hachage du mot de passe avec Argon2id
    const motDePasse =
      dto.mot_de_passe ??
      this.passwordGeneratorService.genererMotDePasse({ length: 16 });
    const passwordHash = await this.passwordHasher.hash(motDePasse);
    const codePinHash = dto.code_pin
      ? await this.passwordHashService.hacherMotDePasse(dto.code_pin.trim())
      : null;

    // 5. Création atomique de l'utilisateur + activation abonnement 1 mois si rôle éligible
    return this.persisterUtilisateurAvecAbonnement({
      userData: {
        username,
        email,
        passwordHash,
        firstName: prenoms,
        lastName: dto.nom.trim(),
        phoneNumber: telephone,
        telephone: telephone ?? null,
        code_pin_hash: codePinHash,
        roleId: role.id,
        organizationId: dto.id_organisation || undefined,
        agentType,
        subRole: dto.sous_role,
        dolibarrTiersId: this.estRoleSynchronisableDolibarr(role.name)
          ? dto.dolibarr_tiers_id
          : null,
        isActive: true,
        isSuspended: false,
      },
      roleName: role.name,
      authorId,
      auditDetails: {
        username,
        email,
        roleName: role.name,
        agentType,
      },
    });
  }

  private validateRoleAndOrganizationCoherence(
    roleName: RoleName,
    organization: Organization | null,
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
        // Le sous-type est automatiquement INTERNE ; l'organisation reste facultative.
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

    if (dto.prenom) user.firstName = dto.prenom;
    if (dto.nom) user.lastName = dto.nom;
    if (dto.telephone !== undefined) user.phoneNumber = dto.telephone;

    let roleName = user.role.name;
    if (dto.id_role && dto.id_role !== user.roleId) {
      const newRole = await this.rolesService.findById(dto.id_role);
      user.roleId = dto.id_role;
      user.role = newRole;
      roleName = newRole.name;

      await this.auditService.log({
        userId: authorId,
        action: AuditAction.ROLE_ASSIGN,
        entity: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        details: { oldRoleId: user.roleId, newRoleId: dto.id_role, roleName },
      });
    }

    if (dto.sous_role !== undefined) {
      user.subRole = dto.sous_role;
    }

    if (user.role?.name === RoleName.AGENT_TERRAIN) {
      user.dolibarrTiersId = null;
    } else if (dto.dolibarr_tiers_id !== undefined) {
      user.dolibarrTiersId = dto.dolibarr_tiers_id;
    }

    if (dto.id_organisation !== undefined) {
      user.organizationId = dto.id_organisation ?? undefined;
    }

    if (dto.type_agent !== undefined) {
      user.agentType = dto.type_agent;
    }

    // Validation de cohérence si organisation ou rôle a changé
    if (
      dto.id_role ||
      dto.id_organisation !== undefined ||
      dto.type_agent !== undefined
    ) {
      let org: Organization | null = null;
      if (user.organizationId) {
        org = await this.organizationsService.findById(user.organizationId);
      }
      this.validateRoleAndOrganizationCoherence(roleName, org);
    }

    if (dto.est_actif !== undefined) {
      user.isActive = dto.est_actif;
      await this.auditService.log({
        userId: authorId,
        action: AuditAction.USER_STATUS_CHANGE,
        entity: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        details: { isActive: dto.est_actif },
      });
    }

    if (dto.est_suspendu !== undefined) {
      user.isSuspended = dto.est_suspendu;
      await this.auditService.log({
        userId: authorId,
        action: AuditAction.USER_STATUS_CHANGE,
        entity: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        details: { isSuspended: dto.est_suspendu },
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
      id_utilisateur: string;
      id_organisation: string | null;
      nom_organisation: string;
      type: 'BAILLEUR' | 'MINISTERE';
      email: string;
      nom_utilisateur: string;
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
        id_utilisateur: user.id,
        id_organisation: user.organizationId ?? null,
        nom_organisation: nomOrganisation,
        type: estBailleur ? 'BAILLEUR' : 'MINISTERE',
        email: user.email,
        nom_utilisateur: user.username,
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
