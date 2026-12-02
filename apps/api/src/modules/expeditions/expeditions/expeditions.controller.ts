import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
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
import { DepartExpeditionDto } from '../dto/depart-expedition.dto';
import { LivraisonExpeditionDto } from '../dto/livraison-expedition.dto';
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
        new BadRequestException(
          'Seules les images (JPEG, PNG, WEBP) sont acceptées.',
        ),
        false,
      );
    }
  },
};

/**
 * Contrôleur REST des expéditions et livraisons de commandes (Tâches 2.4 & 2.6).
 * Restreint à l'Agent terrain sous profil d'intervention PHAOS (et Superadmin).
 */
@Controller('api/v1/expeditions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.SUPER_ADMIN, RoleName.FIELD_AGENT)
export class ExpeditionsController {
  constructor(private readonly expeditionsService: ExpeditionsService) {}

  private verifierProfilAgentPhaos(user: User): void {
    const roleName =
      typeof user.role === 'string' ? user.role : user.role?.name ?? '';
    if (roleName === RoleName.SUPER_ADMIN) {
      return;
    }

    const subRole = (user.subRole || user.sous_role || '').trim().toUpperCase();
    const estPhaos =
      subRole === 'PHAOS' || user.agentType === AgentType.INTERNAL;

    if (!estPhaos) {
      throw new ForbiddenException(
        "Accès refusé : seul l'Agent terrain sous profil d'intervention PHAOS peut gérer les expéditions et livraisons de commandes.",
      );
    }
  }

  @Get('commandes-pretes')
  async listerCommandesPretes(@CurrentUser() user: User) {
    this.verifierProfilAgentPhaos(user);
    const data = await this.expeditionsService.listerCommandesPretesExpedition();
    return {
      success: true,
      data,
    };
  }

  @Get('commandes-en-transit')
  async listerCommandesEnTransit(@CurrentUser() user: User) {
    this.verifierProfilAgentPhaos(user);
    const data = await this.expeditionsService.listerCommandesEnTransit();
    return {
      success: true,
      data,
    };
  }

  @Get('brouillons-livraison')
  async listerBrouillonsLivraison(@CurrentUser() user: User) {
    this.verifierProfilAgentPhaos(user);
    const data = await this.expeditionsService.listerBrouillonsLivraison();
    return {
      success: true,
      data,
    };
  }

  @Post('depart')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FilesInterceptor('photos_chargement', MAX_PHOTOS, imageMulterOptions))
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
      message: "Début d'expédition validé et unités basculées en transit.",
      data,
    };
  }

  @Post('livraison')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FilesInterceptor('photos_livraison', MAX_PHOTOS, imageMulterOptions))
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
      message:
        'Livraison validée, preuves enregistrées et notification Dolibarr déclenchée.',
      data,
    };
  }
}