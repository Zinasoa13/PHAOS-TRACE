import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { normaliserTelephoneMadagascar } from '../../common/utils/telephone-madagascar';
import { definirGravite } from '../alertes/gravite-alerte';
import {
  AlerteAnomalie,
  CouleurAlerte,
  GraviteAlerte,
  StatutAlerte,
} from '../qr/entities/alerte-anomalie.entity';
import { Beneficiaire } from './entities/beneficiaire.entity';

/** Données ménage incomplètes (un ou plusieurs champs du tableau vides). */
export const ANOMALIE_MENAGE_DONNEES_MANQUANTES = 'DONNEES_MENAGE_MANQUANTES';
/** Numéro de téléphone saisi mais ne respectant pas le format malgache. */
export const ANOMALIE_MENAGE_TELEPHONE_INVALIDE = 'TELEPHONE_MENAGE_INVALIDE';
/** Type de « mouvement » porté par ces anomalies (mouvement_id = id du ménage). */
export const MOUVEMENT_MENAGE = 'MENAGE';

const TYPES_ANOMALIE_MENAGE = [
  ANOMALIE_MENAGE_DONNEES_MANQUANTES,
  ANOMALIE_MENAGE_TELEPHONE_INVALIDE,
];

const STATUTS_ACTIFS = new Set<string>([
  StatutAlerte.OUVERTE,
  StatutAlerte.EN_COURS,
]);

type Valeur = string | number | null | undefined;

/**
 * Colonnes du tableau des ménages dont l'absence est signalée. La valeur
 * malagasy (colonnes du fichier Excel) prime, sinon la colonne française.
 * Exclus : N° d'ordre et N° de série (générés), Sonia (observations libres,
 * facultatives par nature).
 */
const CHAMPS_CONTROLES: Array<{ libelle: string; valeur: (m: Beneficiaire) => Valeur }> = [
  {
    libelle: 'Nom et prénoms du chef de ménage',
    valeur: (m) => m.anarana_sy_fanampiny_loham_pianakaviana ?? m.nom_chef_menage ?? m.nom,
  },
  { libelle: 'Sexe', valeur: (m) => m.lahy_vavy ?? m.sexe },
  { libelle: 'Région', valeur: (m) => m.faritra ?? m.region },
  { libelle: 'District', valeur: (m) => m.distrika ?? m.district },
  { libelle: 'Commune', valeur: (m) => m.kaominina ?? m.commune },
  { libelle: 'Fokontany', valeur: (m) => m.fokontany ?? m.village },
  { libelle: 'Profession', valeur: (m) => m.asa_fanao ?? m.situation_professionnelle },
  { libelle: 'CIN', valeur: (m) => m.laharan_ny_karapanondro ?? m.cin },
  { libelle: 'Téléphone', valeur: (m) => m.laharana_telefaonina ?? m.telephone },
  { libelle: 'Adresse détaillée', valeur: (m) => m.adiresy_mazava ?? m.adresse },
  { libelle: 'Nombre de personnes', valeur: (m) => m.isan_ny_ao_an_trano ?? m.nombre_personnes },
  { libelle: 'Adultes', valeur: (m) => m.lehibe ?? m.nombre_adultes },
  { libelle: 'Enfants', valeur: (m) => m.ankizy ?? m.nombre_enfants },
];

function estVide(valeur: Valeur): boolean {
  if (valeur === null || valeur === undefined) return true;
  return typeof valeur === 'string' && valeur.trim() === '';
}

export function champsManquantsMenage(menage: Beneficiaire): string[] {
  return CHAMPS_CONTROLES.filter((champ) => estVide(champ.valeur(menage))).map(
    (champ) => champ.libelle,
  );
}

function nomMenage(menage: Beneficiaire): string {
  return (
    [menage.anarana_sy_fanampiny_loham_pianakaviana, menage.nom_chef_menage, menage.nom]
      .map((v) => v?.trim())
      .find(Boolean) ?? 'Ménage sans nom'
  );
}

interface Probleme {
  type: string;
  /** Empreinte du problème : une anomalie écartée n'est recréée que si elle change. */
  signature: string;
  description: string;
  metadata: Record<string, unknown>;
}

/**
 * Détecte les données manquantes et les téléphones mal formés dans les ménages
 * importés, et tient à jour une anomalie par ménage et par type :
 *  - créée dès l'import (ou au démarrage pour les données existantes) ;
 *  - mise à jour si la liste des champs manquants change ;
 *  - résolue automatiquement quand le ménage est corrigé ou supprimé.
 * Une anomalie « traitée » manuellement n'est pas recréée tant que le
 * problème reste identique.
 *
 * Ces anomalies sont enregistrées directement (sans notification une à une)
 * pour ne pas inonder la cloche lors d'un import de plusieurs centaines de
 * lignes : elles apparaissent dans la table des anomalies du superadmin.
 */
@Injectable()
export class MenagesAnomaliesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MenagesAnomaliesService.name);

  constructor(
    @InjectRepository(Beneficiaire)
    private readonly menageRepository: Repository<Beneficiaire>,
    @InjectRepository(AlerteAnomalie)
    private readonly alerteRepository: Repository<AlerteAnomalie>,
  ) {}

  onApplicationBootstrap(): void {
    // Analyse des ménages déjà en base, sans retarder le démarrage.
    void this.synchroniser().catch((erreur: unknown) =>
      this.logger.error(`Analyse initiale des ménages impossible : ${String(erreur)}`),
    );
  }

  @OnEvent('menages.importes')
  async surImport(payload: { import_id?: string }): Promise<void> {
    try {
      const menages = await this.menageRepository.find({
        where: payload.import_id ? { lot_import_id: payload.import_id } : {},
        select: { id: true },
      });
      await this.synchroniser(menages.map((m) => m.id));
    } catch (erreur) {
      this.logger.error(`Analyse des ménages importés impossible : ${String(erreur)}`);
    }
  }

  private problemes(menage: Beneficiaire): Map<string, Probleme | null> {
    const resultat = new Map<string, Probleme | null>();
    const base = {
      menage_id: menage.id,
      menage_numero_serie: menage.numero_serie ?? null,
      menage_nom: nomMenage(menage),
      lot_import_id: menage.lot_import_id ?? null,
    };
    const reference = `${menage.numero_serie ?? 'sans n° de série'} (${base.menage_nom})`;

    const manquants = champsManquantsMenage(menage);
    resultat.set(
      ANOMALIE_MENAGE_DONNEES_MANQUANTES,
      manquants.length
        ? {
            type: ANOMALIE_MENAGE_DONNEES_MANQUANTES,
            signature: manquants.join('|'),
            description: `Ménage ${reference} : donnée(s) manquante(s) — ${manquants.join(', ')}.`,
            metadata: { ...base, champs_manquants: manquants },
          }
        : null,
    );

    const telephone = normaliserTelephoneMadagascar(
      menage.laharana_telefaonina ?? menage.telephone,
    );
    resultat.set(
      ANOMALIE_MENAGE_TELEPHONE_INVALIDE,
      !telephone.vide && !telephone.valide
        ? {
            type: ANOMALIE_MENAGE_TELEPHONE_INVALIDE,
            signature: telephone.valeur ?? '',
            description: `Ménage ${reference} : numéro de téléphone « ${telephone.valeur} » invalide (format attendu 03X XX XXX XX).`,
            metadata: { ...base, telephone_saisi: telephone.valeur },
          }
        : null,
    );
    return resultat;
  }

  private nouvelleAnomalie(probleme: Probleme, menageId: string): AlerteAnomalie {
    const gravite = definirGravite(probleme.type);
    return this.alerteRepository.create({
      type_anomalie: probleme.type,
      gravite: gravite.gravite as GraviteAlerte,
      niveau_gravite: gravite.niveau_gravite,
      couleur: gravite.couleur as CouleurAlerte,
      statut: StatutAlerte.OUVERTE,
      description: probleme.description,
      mouvement_id: menageId,
      mouvement_type: MOUVEMENT_MENAGE,
      metadata: {
        ...probleme.metadata,
        signature: probleme.signature,
        niveau_gravite: gravite.niveau_gravite,
        score_risque: gravite.score_risque,
        score_risque_minimum: gravite.score_risque_minimum,
      },
    });
  }

  /**
   * Met à jour les anomalies des ménages indiqués (tous si `ids` est absent).
   * Les identifiants qui n'existent plus voient leurs anomalies résolues.
   */
  async synchroniser(ids?: string[]): Promise<{ creees: number; resolues: number; mises_a_jour: number }> {
    if (ids && ids.length === 0) return { creees: 0, resolues: 0, mises_a_jour: 0 };

    const menages = await this.menageRepository.find({
      where: ids ? { id: In(ids) } : {},
    });
    const existantes = await this.alerteRepository.find({
      where: {
        mouvement_type: MOUVEMENT_MENAGE,
        type_anomalie: In(TYPES_ANOMALIE_MENAGE),
        ...(ids ? { mouvement_id: In(ids) } : {}),
      },
      order: { date_detection: 'DESC' },
    });

    const parCle = new Map<string, AlerteAnomalie[]>();
    for (const alerte of existantes) {
      const cle = `${alerte.type_anomalie}:${alerte.mouvement_id}`;
      parCle.set(cle, [...(parCle.get(cle) ?? []), alerte]);
    }

    const aEnregistrer: AlerteAnomalie[] = [];
    let creees = 0;
    let resolues = 0;
    let misesAJour = 0;
    const maintenant = new Date();
    const resoudre = (alerte: AlerteAnomalie) => {
      alerte.statut = StatutAlerte.RESOLUE;
      alerte.date_resolution = maintenant;
      aEnregistrer.push(alerte);
      resolues += 1;
    };

    const vus = new Set<string>();
    for (const menage of menages) {
      vus.add(menage.id);
      for (const [type, probleme] of this.problemes(menage)) {
        const historique = parCle.get(`${type}:${menage.id}`) ?? [];
        const actives = historique.filter((a) => STATUTS_ACTIFS.has(a.statut));

        if (!probleme) {
          actives.forEach(resoudre);
          continue;
        }
        if (actives.length > 0) {
          const [active, ...doublons] = actives;
          doublons.forEach(resoudre);
          if (active.metadata?.signature !== probleme.signature) {
            active.description = probleme.description;
            active.metadata = {
              ...active.metadata,
              ...probleme.metadata,
              signature: probleme.signature,
            };
            aEnregistrer.push(active);
            misesAJour += 1;
          }
          continue;
        }
        // Problème déjà écarté (traité) à l'identique : on ne le recrée pas.
        if (historique.some((a) => a.statut !== StatutAlerte.RESOLUE && a.metadata?.signature === probleme.signature)) {
          continue;
        }
        aEnregistrer.push(this.nouvelleAnomalie(probleme, menage.id));
        creees += 1;
      }
    }

    // Ménages supprimés : leurs anomalies actives n'ont plus d'objet.
    for (const alerte of existantes) {
      if (alerte.mouvement_id && !vus.has(alerte.mouvement_id) && STATUTS_ACTIFS.has(alerte.statut)) {
        resoudre(alerte);
      }
    }

    if (aEnregistrer.length) {
      await this.alerteRepository.save(aEnregistrer, { chunk: 200 });
    }
    if (creees || resolues || misesAJour) {
      this.logger.log(
        `[ANOMALIES MÉNAGES] créées=${creees} mises à jour=${misesAJour} résolues=${resolues}`,
      );
    }
    return { creees, resolues, mises_a_jour: misesAJour };
  }
}
