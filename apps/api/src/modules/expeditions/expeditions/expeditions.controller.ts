import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { AgentType, RoleName } from '../../../common/enums';
import { User } from '../../identity/users/entities/user.entity';
import { StatutExpedition } from '../entities/expedition.entity';
import { DepartExpeditionDto } from '../dto/depart-expedition.dto';
import { LivraisonExpeditionDto } from '../dto/livraison-expedition.dto';
import { CreateOrderDiscrepancyDto } from '../dto/create-order-discrepancy.dto';
import {
  BloquerExpeditionDto,
  TraiterExpeditionDto,
} from '../dto/arbitrage-expedition.dto';
import { ExpeditionsService } from './expeditions.service';

const MAX_PHOTOS = 10;
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

const imageMulterOptions = {
  storage: memoryStorage(),
  limits: { fileSize: MAX_SIZE_BYTES, files: MAX_PHOTOS },
  fileFilter: (
    _req: unknown,
    file: Express.Multer.File,
    cb: (error: Error | null, acceptFile: boolean) => void,
  ) => {
    if (file.mimetype?.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(
        new BadRequestException('Seules les images sont acceptées.'),
        false,
      );
    }
  },
};

@Controller('api/v1/expeditions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPER_ADMIN, RoleName.FIELD_AGENT)
export class ExpeditionsController {
  constructor(private readonly expeditionsService: ExpeditionsService) {}

  private verifierProfilAgentPhaos(user: User): void {
    const roleName =
      typeof user.role === 'string' ? user.role : user.role?.name ?? '';
    if (roleName === RoleName.SUPER_ADMIN) return;

    const subRole = (user.subRole || user.sous_role || '').trim().toUpperCase();
    if (subRole !== 'PHAOS' && user.agentType !== AgentType.INTERNAL) {
      throw new ForbiddenException(
        'Accès refusé : profil d’intervention PHAOS requis.',
      );
    }
  }

  @Get()
  async listerExpeditions(
    @CurrentUser() user: User,
    @Query('statut') statut?: StatutExpedition,
  ) {
    this.verifierProfilAgentPhaos(user);
    return {
      success: true,
      data: await this.expeditionsService.listerExpeditions(statut),
    };
  }

  @Get('produits-disponibles')
  async listerProduitsDisponibles(@CurrentUser() user: User) {
    this.verifierProfilAgentPhaos(user);
    return {
      success: true,
      data: await this.expeditionsService.listerProduitsDisponiblesPourExpedition(),
    };
  }

  @Get('en-transit')
  async listerExpeditionsEnTransit(@CurrentUser() user: User) {
    this.verifierProfilAgentPhaos(user);
    return {
      success: true,
      data: await this.expeditionsService.listerExpeditionsEnTransit(),
    };
  }

  @Get('brouillons-livraison')
  async listerBrouillonsLivraison(@CurrentUser() user: User) {
    this.verifierProfilAgentPhaos(user);
    return {
      success: true,
      data: await this.expeditionsService.listerBrouillonsLivraison(),
    };
  }

  @Post('depart')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FilesInterceptor('photos_chargement', MAX_PHOTOS, imageMulterOptions),
  )
  async declarerDepart(
    @Body() dto: DepartExpeditionDto,
    @UploadedFiles() fichiers: Express.Multer.File[],
    @CurrentUser() user: User,
  ) {
    this.verifierProfilAgentPhaos(user);
    const data = await this.expeditionsService.declarerDepartExpedition(
      dto,
      fichiers ?? [],
      user.id,
    );
    return {
      success: true,
      message: 'Début d’expédition validé et unités basculées en transit.',
      data,
    };
  }

  @Post('livraison')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FilesInterceptor('photos_livraison', MAX_PHOTOS, imageMulterOptions),
  )
  async declarerLivraison(
    @Body() dto: LivraisonExpeditionDto,
    @UploadedFiles() fichiers: Express.Multer.File[],
    @CurrentUser() user: User,
  ) {
    this.verifierProfilAgentPhaos(user);
    const data = await this.expeditionsService.declarerLivraisonExpedition(
      dto,
      fichiers ?? [],
      user.id,
    );
    return {
      success: true,
      message: 'Livraison enregistrée et notification Dolibarr déclenchée.',
      data,
    };
  }

  @Post(':id/valider')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async validerExpedition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { quantiteBlDolibarr?: number; bonLivraisonRef?: string | null },
    @CurrentUser() user: User,
  ) {
    const data = await this.expeditionsService.validerExpeditionNominal(
      id,
      body ?? {},
      user.id,
    );
    return {
      success: true,
      message: 'Rapprochement validé (0 anomalie) et stock Dolibarr décrémenté.',
      data,
    };
  }

  @Post(':id/anomalie')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  async declarerAnomalie(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateOrderDiscrepancyDto,
    @CurrentUser() user: User,
  ) {
    const data = await this.expeditionsService.declarerAnomalieLivraison(
      id,
      dto,
      user.id,
    );
    return {
      success: true,
      message: 'Anomalie enregistrée et alerte ECART_LIVRAISON_COMMANDE émise.',
      data,
    };
  }

  @Post(':id/traiter')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async traiterExpedition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TraiterExpeditionDto,
    @CurrentUser() user: User,
  ) {
    const data = await this.expeditionsService.traiterExpeditionArbitrage(
      id,
      dto,
      user.id,
    );
    return {
      success: true,
      message: 'Expédition régularisée, stock Dolibarr mis à jour et alerte résolue.',
      data,
    };
  }

  @Post(':id/bloquer')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async bloquerExpedition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BloquerExpeditionDto,
    @CurrentUser() user: User,
  ) {
    const data = await this.expeditionsService.bloquerExpeditionArbitrage(
      id,
      dto,
      user.id,
    );
    return {
      success: true,
      message: 'Expédition bloquée, produits verrouillés en litige et alerte maintenue.',
      data,
    };
  }
}
