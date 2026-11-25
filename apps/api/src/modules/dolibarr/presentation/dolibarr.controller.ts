import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpException,
  HttpStatus,
  Query,
} from '@nestjs/common';
import { IsNotEmpty, IsString, IsOptional, IsObject } from 'class-validator';
import { TiersDolibarrService } from '../application/tiers-dolibarr.service';
import { CreateTiersDto } from '../domain/dolibarr-gateway.interface';

export class SynchroniserTiersDto {
  @IsString()
  @IsNotEmpty({ message: 'Le nom ou raison sociale du tiers est obligatoire.' })
  nom: string;

  @IsString()
  @IsNotEmpty({ message: 'Le type de client est obligatoire (ex: client, entreprise, fournisseur, prospect).' })
  type_client: string;

  @IsObject()
  @IsOptional()
  details?: Partial<CreateTiersDto>;
}

@Controller('api/v1/dolibarr')
export class DolibarrController {
  constructor(private readonly tiersDolibarrService: TiersDolibarrService) {}

  @Post('tiers/sync')
  async synchroniserTiers(@Body() body: SynchroniserTiersDto) {
    try {
      const id_tiers = await this.tiersDolibarrService.synchroniserTiers(
        body.nom,
        body.type_client,
        body.details,
      );

      return {
        success: true,
        message: 'Tiers synchronisé avec succès auprès de Dolibarr.',
        id_tiers,
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Échec de la synchronisation du tiers.',
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  @Get('tiers/:id')
  async getTiers(@Param('id') id: string) {
    try {
      const tiers = await this.tiersDolibarrService.getTiers(id);
      return {
        success: true,
        data: tiers,
      };
    } catch (error: any) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Tiers introuvable.',
        },
        error.response?.status || HttpStatus.NOT_FOUND,
      );
    }
  }

  @Get('tiers')
  async rechercherTiers(@Query('nom') nom: string) {
    if (!nom) {
      throw new HttpException('Le paramètre nom est requis.', HttpStatus.BAD_REQUEST);
    }
    const results = await this.tiersDolibarrService.rechercherTiers(nom);
    return {
      success: true,
      total: results.length,
      data: results,
    };
  }
}
