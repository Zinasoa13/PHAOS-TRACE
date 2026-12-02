import { StatutAchatMenage } from '../../beneficiaires/entities/beneficiaire.entity';
import { ErreurParseDto } from './erreur-parse.dto';

export class MenageParseDto {
  ligne!: number;
  nom!: string;
  entreprise!: string;
  telephone?: string;
  village!: string;
  region!: string;
  menage!: string;
  achat_validee!: boolean;
  statut_achat!: StatutAchatMenage;
}

export class ResultatParseMenagesDto {
  total_lignes!: number;
  lignes_valides!: number;
  lignes_invalides!: number;
  menages!: MenageParseDto[];
  erreurs!: ErreurParseDto[];
}

export interface ResultatImportMenageDto {
  import_id: string;
  nom_fichier: string;
  empreinte_sha256: string;
  est_doublon: boolean;
  total_lignes: number;
  lignes_valides: number;
  lignes_invalides: number;
  menages_crees: number;
  menages_lies_ou_mis_a_jour: number;
  achats_valides: number;
  achats_non_valides: number;
  menages: MenageParseDto[];
  erreurs: ErreurParseDto[];
}

/**
 * Normalise la colonne Excel `Achat` (`validée` / `non -validée` / `non validée` / variantes)
 * vers `{ achat_validee, statut_achat }`, ou retourne `null` si la valeur est invalide.
 */
export function normaliserStatutAchatExcel(raw: unknown): {
  achat_validee: boolean;
  statut_achat: StatutAchatMenage;
} | null {
  if (typeof raw === 'boolean') {
    return {
      achat_validee: raw,
      statut_achat: raw
        ? StatutAchatMenage.VALIDEE
        : StatutAchatMenage.NON_VALIDEE,
    };
  }

  const normalise = String(raw ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s\-_]+/g, ' ')
    .trim();

  if (!normalise) {
    return null;
  }

  if (
    normalise === 'validee' ||
    normalise === 'valide' ||
    normalise === 'oui' ||
    normalise === 'true' ||
    normalise === '1' ||
    normalise === 'ok'
  ) {
    return {
      achat_validee: true,
      statut_achat: StatutAchatMenage.VALIDEE,
    };
  }

  if (
    normalise === 'non validee' ||
    normalise === 'non valide' ||
    normalise === 'nonvalidee' ||
    normalise === 'nonvalide' ||
    normalise === 'non' ||
    normalise === 'false' ||
    normalise === '0'
  ) {
    return {
      achat_validee: false,
      statut_achat: StatutAchatMenage.NON_VALIDEE,
    };
  }

  return null;
}
