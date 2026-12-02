import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export enum VuePhotoLivraison {
  DECHARGEMENT = 'dechargement',
  RECEPISSE_REMISE = 'recepisse_remise',
  AUTRE = 'autre',
}

export class PhotoLivraisonMetaDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsEnum(VuePhotoLivraison)
  vue?: VuePhotoLivraison;

  @IsOptional()
  @IsString()
  legendaire?: string;

  @IsOptional()
  @IsDateString()
  date_capture?: string;
}

export class LivraisonExpeditionDto {
  @IsOptional()
  @IsUUID()
  expedition_id?: string;

  @IsUUID()
  @IsNotEmpty()
  commande_id!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 8 })
  @Min(-90)
  @Max(90)
  latitude_arrivee!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 8 })
  @Min(-180)
  @Max(180)
  longitude_arrivee!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  precision_gps_arrivee?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quantite_livree?: number;

  @IsOptional()
  @IsString()
  nom_receptionnaire?: string;

  @IsOptional()
  @IsString()
  reference_recepisse?: string;

  @IsOptional()
  @IsDateString()
  date_capture_appareil?: string;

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
  @ValidateNested({ each: true })
  @Type(() => PhotoLivraisonMetaDto)
  photos_meta?: PhotoLivraisonMetaDto[];

  @IsOptional()
  @IsString()
  observations?: string;
}