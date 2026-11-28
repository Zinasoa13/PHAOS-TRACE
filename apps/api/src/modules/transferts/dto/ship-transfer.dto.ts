import { Transform } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  Max,
} from 'class-validator';

/**
 * DTO de validation pour l'endpoint POST /api/v1/transfers/ship
 * (déclaration de départ de transfert avec photos et coordonnées GPS).
 * Les fichiers photos sont envoyés en multipart ; les champs texte/numériques
 * sont désérialisés depuis le corps du formulaire.
 */
export class ShipTransferDto {
  /** Identifiant de l'entrepôt expéditeur. */
  @IsUUID()
  @IsNotEmpty()
  entrepot_source_id!: string;

  /** Identifiant de l'entrepôt destinataire. */
  @IsUUID()
  @IsNotEmpty()
  entrepot_destination_id!: string;

  /**
   * Sélection des produits par leur identifiant UUID.
   * JSON stringifié dans le multipart, puis parsé par le Transform.
   */
  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      try { return JSON.parse(value); } catch { return value; }
    }
    return value;
  })
  @IsArray()
  @IsUUID('all', { each: true })
  produit_ids?: string[];

  /** Sélection d'une cuvée/lot entier par sa référence. */
  @IsOptional()
  @IsString()
  reference_lot?: string;

  /** Latitude GPS de l'entrepôt source au moment du départ (auto-capturée). */
  @Transform(({ value }) => (value !== undefined && value !== '' ? parseFloat(value) : value))
  @IsNumber({}, { message: 'latitude_expedition doit être un nombre.' })
  @Min(-90)
  @Max(90)
  latitude_expedition!: number;

  /** Longitude GPS de l'entrepôt source au moment du départ (auto-capturée). */
  @Transform(({ value }) => (value !== undefined && value !== '' ? parseFloat(value) : value))
  @IsNumber({}, { message: 'longitude_expedition doit être un nombre.' })
  @Min(-180)
  @Max(180)
  longitude_expedition!: number;

  /**
   * Date d'expédition fournie par le client (ISO 8601).
   * Le serveur peut la remplacer par sa propre horloge.
   */
  @IsOptional()
  @IsDateString()
  date_expedition?: string;
}