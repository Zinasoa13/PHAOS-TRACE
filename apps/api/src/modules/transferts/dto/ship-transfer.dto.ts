import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export class ShipTransferDto {
  @IsUUID()
  @IsNotEmpty()
  entrepot_source_id!: string;

  @IsUUID()
  @IsNotEmpty()
  entrepot_destination_id!: string;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  produit_ids?: string[];

  @IsOptional()
  @IsString()
  reference_lot?: string;

  @IsArray()
  @ArrayMinSize(1, {
    message: 'Au moins une photo du chargement est obligatoire pour déclarer le départ.',
  })
  @IsString({ each: true })
  photos_chargement!: string[];

  @IsString()
  @IsNotEmpty({
    message: "La photo du bon d'enlèvement est obligatoire pour déclarer le départ.",
  })
  photo_bon_enlevement!: string;

  @IsNumber()
  latitude_expedition!: number;

  @IsNumber()
  longitude_expedition!: number;

  @IsOptional()
  @IsDateString()
  date_expedition?: string;
}