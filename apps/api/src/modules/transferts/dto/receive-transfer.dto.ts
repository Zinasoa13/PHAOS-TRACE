import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

/**
 * DTO de validation pour l'endpoint POST /api/v1/transfers/receive
 * (déclaration de réception de transfert en brouillon — Tâche 8.3).
 *
 * Les fichiers photos sont envoyés en multipart ; les champs scalaires
 * sont désérialisés depuis le corps du formulaire multipart.
 */
export class ReceiveTransferDto {
  /** Identifiant du transfert à réceptionner (doit être EN_TRANSIT). */
  @IsUUID()
  @IsNotEmpty()
  transfert_id!: string;

  /**
   * Quantité physique effectivement constatée à l'arrivée.
   * Stockée telle quelle dans quantite_brouillon_deduction sans modifier le stock.
   */
  @Transform(({ value }) =>
    value !== undefined && value !== '' ? parseInt(value, 10) : value,
  )
  @IsInt({ message: 'quantite_recue doit être un entier.' })
  @Min(1)
  quantite_recue!: number;

  /**
   * Identifiants UUID des produits scannés à la réception (optionnel).
   * JSON stringifié dans le multipart, puis parsé par le Transform.
   */
  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }
    return value;
  })
  @IsArray()
  @IsUUID('all', { each: true })
  produit_ids?: string[];

  /**
   * Codes QR (numéros de série) scannés lors de la réception (optionnel).
   * JSON stringifié dans le multipart, puis parsé par le Transform.
   */
  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }
    return value;
  })
  @IsArray()
  @IsString({ each: true })
  codes_qr_scannes?: string[];

  /** Latitude GPS du lieu de réception (auto-capturée sur l'appareil). */
  @Transform(({ value }) =>
    value !== undefined && value !== '' ? parseFloat(value) : value,
  )
  @IsNumber({}, { message: 'latitude_reception doit être un nombre.' })
  @Min(-90)
  @Max(90)
  latitude_reception!: number;

  /** Longitude GPS du lieu de réception (auto-capturée sur l'appareil). */
  @Transform(({ value }) =>
    value !== undefined && value !== '' ? parseFloat(value) : value,
  )
  @IsNumber({}, { message: 'longitude_reception doit être un nombre.' })
  @Min(-180)
  @Max(180)
  longitude_reception!: number;

  /**
   * Date de réception déclarée par le client (ISO 8601).
   * Le serveur peut la remplacer par son horloge.
   */
  @IsOptional()
  @IsDateString()
  date_reception?: string;
}
