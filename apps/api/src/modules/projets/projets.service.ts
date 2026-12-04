import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, Repository } from 'typeorm';
import { Distribution } from '../distributions/entities/distribution.entity/distribution.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { OrganizationType } from '../../common/enums';
import { TiersDolibarrService } from '../dolibarr/application/tiers-dolibarr.service';
import { CreateProjetDto } from './dto/create-projet.dto';
import { UpdateProjetDto } from './dto/update-projet.dto';
import { Projet } from './entities/projet.entity';
import {
  REGIONS_MADAGASCAR,
  RegionMadagascar,
} from './regions-madagascar';

const RELATIONS = {
  distribution: true,
  ministere: true,
  bailleur: true,
} as const;

interface ReferencesProjet {
  distribution: Distribution | null;
  ministere: Organization | null;
  bailleur: Organization | null;
}

@Injectable()
export class ProjetsService {
  private readonly logger = new Logger(ProjetsService.name);

  constructor(
    @InjectRepository(Projet)
    private readonly projetsRepository: Repository<Projet>,
    @InjectRepository(Distribution)
    private readonly distributionsRepository: Repository<Distribution>,
    @InjectRepository(Organization)
    private readonly organizationsRepository: Repository<Organization>,
    private readonly tiersDolibarr: TiersDolibarrService,
  ) {}

  /** Référentiel des 24 régions de Madagascar avec leur chef-lieu. */
  listerRegions(): readonly RegionMadagascar[] {
    return REGIONS_MADAGASCAR;
  }

  /** Liste tous les ministères et bailleurs en base (nom + ID) pour les listes déroulantes. */
  async listerInstitutions() {
    const orgs = await this.organizationsRepository.find({
      where: { type: In([OrganizationType.MINISTRY, OrganizationType.DONOR]) },
      order: { name: 'ASC' },
    });
    return orgs.map((org) => ({
      id: org.id,
      name: org.name,
      type: org.type,
      code: org.code,
      dolibarrTiersId: org.dolibarrTiersId ?? null,
    }));
  }

  async lister(): Promise<Projet[]> {
    return this.projetsRepository.find({
      relations: RELATIONS,
      order: { date_creation: 'DESC' },
    });
  }

  async trouverParId(id: string): Promise<Projet> {
    const projet = await this.projetsRepository.findOne({
      where: { id },
      relations: RELATIONS,
    });
    if (!projet) {
      throw new NotFoundException(`Projet ${id} introuvable.`);
    }
    return projet;
  }

  async creer(dto: CreateProjetDto): Promise<Projet> {
    const references = await this.validerReferences(dto);
    const projet = this.projetsRepository.create();
    this.appliquerDto(projet, dto, references);
    const enregistre = await this.projetsRepository.save(projet);
    await this.synchroniserTiersDolibarr(enregistre);
    return this.trouverParId(enregistre.id);
  }

  async modifier(id: string, dto: UpdateProjetDto): Promise<Projet> {
    const projet = await this.trouverParId(id);
    const references = await this.validerReferences(dto);
    this.appliquerDto(projet, dto, references);
    await this.projetsRepository.save(projet);
    await this.synchroniserTiersDolibarr(projet);
    return this.trouverParId(id);
  }

  async supprimer(id: string): Promise<void> {
    const projet = await this.trouverParId(id);
    await this.projetsRepository.remove(projet);
  }

  /** Colonne de rattachement d'un projet selon le type d'institution. */
  private champInstitution(
    type: OrganizationType,
  ): 'ministere_id' | 'bailleur_id' {
    return type === OrganizationType.MINISTRY ? 'ministere_id' : 'bailleur_id';
  }

  /** Colonne du nom d'institution dénormalisé selon le type. */
  private champNomInstitution(
    type: OrganizationType,
  ): 'nom_ministere' | 'nom_bailleur' {
    return type === OrganizationType.MINISTRY ? 'nom_ministere' : 'nom_bailleur';
  }

  /**
   * Liste les projets portés par un ministère ou un bailleur.
   * La relation est portée par `projets.ministere_id` / `projets.bailleur_id` :
   * un même compte institutionnel peut donc porter plusieurs projets.
   */
  async listerParOrganisation(
    organisationId: string,
    type: OrganizationType,
  ): Promise<Projet[]> {
    if (
      type !== OrganizationType.MINISTRY &&
      type !== OrganizationType.DONOR
    ) {
      return [];
    }

    const where: FindOptionsWhere<Projet> = {};
    where[this.champInstitution(type)] = organisationId;

    return this.projetsRepository.find({
      where,
      order: { date_creation: 'DESC' },
    });
  }

  /** Union des régions couvertes par les projets d'un compte institutionnel. */
  async regionsParOrganisation(
    organisationId: string,
    type: OrganizationType,
  ): Promise<string[]> {
    const projets = await this.listerParOrganisation(organisationId, type);
    return [...new Set(projets.flatMap((projet) => projet.regions ?? []))].sort(
      (a, b) => a.localeCompare(b, 'fr'),
    );
  }

  /**
   * Vérifie que chaque identifiant de projet existe avant toute écriture.
   *
   * Utilisé par les flux Ministère/Bailleur pour éviter de créer un compte
   * (ou de modifier une organisation) avec un projet inexistant.
   */
  async verifierProjetsExistants(projetIds?: string[] | null): Promise<string[]> {
    const uniques = [
      ...new Set((projetIds ?? []).map((id) => id?.trim()).filter(Boolean)),
    ];
    if (uniques.length === 0) return uniques;

    const existants = await this.projetsRepository.find({
      where: { id: In(uniques) },
    });
    const trouves = new Set(existants.map((projet) => projet.id));
    const manquants = uniques.filter((id) => !trouves.has(id));
    if (manquants.length > 0) {
      throw new BadRequestException(
        `Projet(s) introuvable(s) : ${manquants.join(', ')}.`,
      );
    }
    return uniques;
  }

  /**
   * Remplace les projets rattachés à un ministère ou un bailleur.
   *
   * - `projetIds` devient la liste exacte des projets portés par l'institution ;
   * - les projets retirés sont détachés (ministère/bailleur remis à null) ;
   * - les projets sélectionnés sont rattachés à l'organisation et leur nom
   *   dénormalisé est mis à jour.
   */
  async lierProjetsAOrganisation(
    organisationId: string,
    type: OrganizationType,
    projetIds: string[],
    nomOrganisation: string,
  ): Promise<Projet[]> {
    if (
      type !== OrganizationType.MINISTRY &&
      type !== OrganizationType.DONOR
    ) {
      throw new BadRequestException(
        'Seuls les comptes Ministère et Bailleur peuvent porter des projets.',
      );
    }

    const uniques = await this.verifierProjetsExistants(projetIds);

    const champ = this.champInstitution(type);
    const champNom = this.champNomInstitution(type);

    const critereDetachement: FindOptionsWhere<Projet> = {};
    critereDetachement[champ] = organisationId;
    await this.projetsRepository.update(critereDetachement, {
      [champ]: null,
      [champNom]: null,
    } as never);

    if (uniques.length > 0) {
      const miseAJour: Partial<Projet> = {};
      miseAJour[champ] = organisationId;
      miseAJour[champNom] = nomOrganisation?.trim() || null;
      await this.projetsRepository.update({ id: In(uniques) }, miseAJour as never);
    }

    return this.listerParOrganisation(organisationId, type);
  }

  private appliquerDto(
    projet: Projet,
    dto: CreateProjetDto | UpdateProjetDto,
    references: ReferencesProjet,
  ): void {
    if (dto.titre !== undefined) {
      projet.titre = dto.titre.trim();
    }
    if (dto.description !== undefined) {
      projet.description = dto.description?.trim() || null;
    }
    if (dto.regions !== undefined) {
      projet.regions = [...new Set(dto.regions)];
    }
    if (dto.ministere_id !== undefined) {
      projet.ministere_id = dto.ministere_id || null;
      if (dto.nom_ministere === undefined) {
        projet.nom_ministere = null;
      }
    }
    if (dto.nom_ministere !== undefined) {
      projet.nom_ministere = dto.nom_ministere?.trim() || null;
    }
    if (dto.bailleur_id !== undefined) {
      projet.bailleur_id = dto.bailleur_id || null;
      if (dto.nom_bailleur === undefined) {
        projet.nom_bailleur = null;
      }
    }
    if (dto.nom_bailleur !== undefined) {
      projet.nom_bailleur = dto.nom_bailleur?.trim() || null;
    }
    if ((dto as CreateProjetDto).bailleurMinistereId || (dto as CreateProjetDto).bailleur_ministere_id) {
      if (references.ministere) {
        projet.ministere_id = references.ministere.id;
        projet.nom_ministere = references.ministere.name;
        projet.bailleur_id = null;
        projet.nom_bailleur = null;
      } else if (references.bailleur) {
        projet.bailleur_id = references.bailleur.id;
        projet.nom_bailleur = references.bailleur.name;
        projet.ministere_id = null;
        projet.nom_ministere = null;
      }
    }
    // Le champ distribution_id est ignoré lors de la création simplifiée (conservé uniquement si fourni explicitement).
    if (dto.distribution_id !== undefined && dto.distribution_id) {
      projet.distribution_id = dto.distribution_id;
    }
    if (dto.date_distribution_prevue !== undefined) {
      projet.date_distribution_prevue = dto.date_distribution_prevue
        ? new Date(dto.date_distribution_prevue)
        : null;
    }

    if (!projet.nom_ministere && references.ministere) {
      projet.nom_ministere = references.ministere.name;
    }
    if (!projet.nom_bailleur && references.bailleur) {
      projet.nom_bailleur = references.bailleur.name;
    }
  }

  private async validerReferences(
    dto: CreateProjetDto | UpdateProjetDto,
  ): Promise<ReferencesProjet> {
    const references: ReferencesProjet = {
      distribution: null,
      ministere: null,
      bailleur: null,
    };

    if (dto.distribution_id) {
      references.distribution = await this.distributionsRepository.findOne({
        where: { id: dto.distribution_id },
      });
      if (!references.distribution) {
        throw new BadRequestException(
          `La distribution ${dto.distribution_id} est introuvable.`,
        );
      }
    }

    const idInstitutionUnifie =
      (dto as CreateProjetDto).bailleurMinistereId ||
      (dto as CreateProjetDto).bailleur_ministere_id;

    if (idInstitutionUnifie) {
      const institution = await this.organizationsRepository.findOne({
        where: {
          id: idInstitutionUnifie,
          type: In([OrganizationType.MINISTRY, OrganizationType.DONOR]),
        },
      });
      if (!institution) {
        throw new BadRequestException(
          `Le bailleur ou ministère ${idInstitutionUnifie} est introuvable.`,
        );
      }
      if (institution.type === OrganizationType.MINISTRY) {
        references.ministere = institution;
      } else {
        references.bailleur = institution;
      }
    }

    if (dto.ministere_id && !references.ministere) {
      references.ministere = await this.organizationsRepository.findOne({
        where: { id: dto.ministere_id, type: OrganizationType.MINISTRY },
      });
      if (!references.ministere) {
        throw new BadRequestException(
          `Le ministère ${dto.ministere_id} est introuvable.`,
        );
      }
    }

    if (dto.bailleur_id && !references.bailleur) {
      references.bailleur = await this.organizationsRepository.findOne({
        where: { id: dto.bailleur_id, type: OrganizationType.DONOR },
      });
      if (!references.bailleur) {
        throw new BadRequestException(
          `Le bailleur ${dto.bailleur_id} est introuvable.`,
        );
      }
    }

    return references;
  }

  /**
   * Crée ou met à jour les tiers Dolibarr du ministère et du bailleur, puis
   * conserve la liaison avec le projet et sa distribution. Une indisponibilité
   * Dolibarr ne doit jamais empêcher l'enregistrement du projet.
   */
  private async synchroniserTiersDolibarr(projet: Projet): Promise<void> {
    const taches: Array<Promise<unknown>> = [];

    const synchroniserInstitution = async (
      typeTiers: 'ministere' | 'bailleur',
      orgId: string | null,
      nomFallback: string | null,
    ) => {
      const orgType =
        typeTiers === 'ministere'
          ? OrganizationType.MINISTRY
          : OrganizationType.DONOR;
      const org = orgId
        ? await this.organizationsRepository.findOne({ where: { id: orgId } })
        : null;
      const nom = org?.name || nomFallback;
      if (!nom) return;

      const projetsLies = orgId
        ? await this.listerParOrganisation(orgId, orgType)
        : [projet];
      const projetIds = projetsLies.map((p) => p.id);
      const titres = projetsLies.map((p) => p.titre).filter(Boolean);
      const regions = [
        ...new Set(projetsLies.flatMap((p) => p.regions ?? [])),
      ].sort((a, b) => a.localeCompare(b, 'fr'));

      const tiers = await this.tiersDolibarr.recupererOuLierTiersProjet({
        typeTiers,
        nom,
        identifiantPhaos: orgId ?? undefined,
        identifiantDolibarr: org?.dolibarrTiersId ?? undefined,
        projetId: projet.id,
        projetIds,
        titreProjet: titres.join(', ') || projet.titre,
        regions,
        distributionId: projet.distribution_id ?? undefined,
      });

      if (org && tiers?.id && !org.dolibarrTiersId) {
        await this.organizationsRepository.update(org.id, {
          dolibarrTiersId: String(tiers.id),
        });
      }
    };

    if (projet.ministere_id || projet.nom_ministere) {
      taches.push(
        synchroniserInstitution(
          'ministere',
          projet.ministere_id,
          projet.nom_ministere,
        ),
      );
    }

    if (projet.bailleur_id || projet.nom_bailleur) {
      taches.push(
        synchroniserInstitution(
          'bailleur',
          projet.bailleur_id,
          projet.nom_bailleur,
        ),
      );
    }

    const resultats = await Promise.allSettled(taches);
    for (const resultat of resultats) {
      if (resultat.status === 'rejected') {
        const raison =
          resultat.reason instanceof Error
            ? resultat.reason.message
            : String(resultat.reason);
        this.logger.warn(
          `Liaison Dolibarr du projet ${projet.id} ignorée : ${raison}`,
        );
      }
    }
  }
}
