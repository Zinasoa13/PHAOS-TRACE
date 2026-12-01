import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export enum VuePhotoChargement {
  CHARGEMENT_CAMION = 'chargement_camion',
  BON_ENLEVEMENT = 'bon_enlevement',
  AUTRE = 'autre',
}

export class PhotoChargementMetaDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsEnum(VuePhotoChargement)
  vue?: VuePhotoChargement;

  @IsOptional()
  @IsString()
  legendaire?: string;

  @IsOptional()
  @IsDateString()
  date_capture?: string;
}

export class DepartExpeditionDto {
  @IsUUID()
  @IsNotEmpty()
  commande_id!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 8 })
  @Min(-90)
  @Max(90)
  latitude_depart!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 8 })
  @Min(-180)
  @Max(180)
  longitude_depart!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  precision_gps_depart?: number;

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
  @Type(() => PhotoChargementMetaDto)
  photos_meta?: PhotoChargementMetaDto[];

  @IsOptional()
  @IsString()
  notes?: string;
}