import { Transform } from 'class-transformer';
import {
  IsArray,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

function parseStringArray(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item).trim())
      .filter((item) => item.length > 0);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .map((item) => String(item).trim())
            .filter((item) => item.length > 0);
        }
      } catch {
        // Repli sur découpage par virgule
      }
    }
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return undefined;
}

function parseCoordinate(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(num) ? num : Number.NaN;
}

export class CreateReceptionInventaireDto {
  @IsUUID('all', {
    message: 'entrepot_id doit être un identifiant UUID valide.',
  })
  @IsNotEmpty({ message: "L'identifiant de l'entrepôt (entrepot_id) est obligatoire." })
  entrepot_id!: string;

  @IsString({ message: 'nom_responsable doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'Le nom du responsable (nom_responsable) est obligatoire.' })
  @MaxLength(150)
  nom_responsable!: string;

  @IsString({ message: 'contact_responsable doit être une chaîne de caractères.' })
  @IsNotEmpty({ message: 'Le contact du responsable (contact_responsable) est obligatoire.' })
  @MaxLength(100)
  contact_responsable!: string;

  @Transform(({ value }) => parseCoordinate(value))
  @IsNumber(
    { allowNaN: false, allowInfinity: false },
    { message: 'La latitude GPS (latitude) est obligatoire et doit être numérique.' },
  )
  @IsLatitude({ message: 'La latitude GPS doit être comprise entre -90 et 90.' })
  latitude!: number;

  @Transform(({ value }) => parseCoordinate(value))
  @IsNumber(
    { allowNaN: false, allowInfinity: false },
    { message: 'La longitude GPS (longitude) est obligatoire et doit être numérique.' },
  )
  @IsLongitude({ message: 'La longitude GPS doit être comprise entre -180 et 180.' })
  longitude!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  type_controle?: string;

  @IsOptional()
  @Transform(({ value }) => parseStringArray(value))
  @IsArray({ message: 'produit_ids doit être un tableau d’identifiants.' })
  @IsUUID('all', {
    each: true,
    message: 'Chaque élément de produit_ids doit être un UUID valide.',
  })
  produit_ids?: string[];

  @IsOptional()
  @Transform(({ value }) => parseStringArray(value))
  @IsArray({ message: 'numeros_serie doit être un tableau de numéros de série.' })
  @IsString({ each: true })
  numeros_serie?: string[];
}