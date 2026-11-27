import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { RoleName } from '../../../common/enums';
import { CreateReceptionInventaireDto } from '../dto/create-reception-inventaire.dto';
import { InventaireService } from './inventaire.service';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 Mo par cliché
const MAX_FILES_COUNT = 15;

@Controller('api/v1/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InventaireController {
  constructor(private readonly inventaireService: InventaireService) {}

  /**
   * GET /api/v1/inventory/entrepots
   * Liste l'ensemble des entrepôts disponibles pour la réception mobile.
   */
  @Get('entrepots')
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
  async listerEntrepots() {
    return this.inventaireService.listerEntrepots();
  }

  /**
   * GET /api/v1/inventory/:id
   * Récupère le détail d'un contrôle d'inventaire avec ses pièces de preuve.
   */
  @Get(':id')
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
  async obtenirControle(@Param('id') id: string) {
    return this.inventaireService.obtenirControle(id);
  }

  /**
   * POST /api/v1/inventory/reception
   * Tâche 5.3 — Réception d'inventaire mobile (multipart/form-data) avec photos et GPS.
   */
  @Post('reception')
  @HttpCode(HttpStatus.CREATED)
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
  @UseInterceptors(
    FilesInterceptor('photos', MAX_FILES_COUNT, {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_FILE_SIZE_BYTES,
        files: MAX_FILES_COUNT,
      },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype.toLowerCase())) {
          return cb(
            new BadRequestException({
              code: 'INVALID_IMAGE_TYPE',
              message: `Type de fichier non autorisé (${file.mimetype}). Formats acceptés : JPEG, PNG, WEBP, HEIC.`,
              field: 'photos',
            }),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  async receptionnerInventaire(
    @Body() dto: CreateReceptionInventaireDto,
    @UploadedFiles() files?: Express.Multer.File[],
  ) {
    const validFiles = (files ?? []).filter(
      (file) => file && Buffer.isBuffer(file.buffer) && file.buffer.length > 0,
    );

    if (validFiles.length === 0) {
      throw new BadRequestException({
        code: 'MISSING_EVIDENCE_PHOTOS',
        message:
          'Au moins une photographie justificative (champ "photos") est obligatoire pour soumettre une réception d’inventaire.',
        errors: [
          {
            field: 'photos',
            reason: 'Aucun fichier image valide reçu.',
          },
        ],
      });
    }

    const resultat = await this.inventaireService.traiterReception(
      dto,
      validFiles,
    );

    return {
      success: true,
      message: 'Réception d’inventaire enregistrée et soumise au contrôle.',
      data: resultat,
    };
  }
}
