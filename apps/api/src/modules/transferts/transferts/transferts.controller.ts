import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { TransfertsService } from '../transferts.service';
import { ShipTransferDto } from '../dto/ship-transfer.dto';
import { ReceiveTransferDto } from '../dto/receive-transfer.dto';

/**
 * Contrôleur REST pour la gestion des transferts de stock entre entrepôts.
 * Base : /api/v1/transfers
 */
@Controller('transfers')
export class TransfertsController {
  constructor(private readonly transfertsService: TransfertsService) {}

  /**
   * GET /api/v1/transfers/in-transit
   *
   * Liste les transferts en cours de transport (statut: en_transit).
   * Permet à l'agent destinataire de sélectionner le dossier attendu.
   */
  @Get('in-transit')
  async listerEnTransit(
    @Query('entrepot_destination_id') entrepotDestinationId?: string,
  ) {
    return this.transfertsService.listerEnTransit(entrepotDestinationId);
  }

  /**
   * GET /api/v1/transfers/:id
   * Récupère le détail complet d'un transfert.
   */
  @Get(':id')
  async obtenirParId(@Param('id') id: string) {
    return this.transfertsService.trouverParId(id);
  }

  /**
   * POST /api/v1/transfers/ship
   *
   * Déclare le départ d'un transfert de matériel depuis un entrepôt source.
   */
  @Post('ship')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FilesInterceptor('photos_chargement', 10, {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 }, // 10 Mo par fichier
      fileFilter: (_req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
          cb(null, true);
        } else {
          cb(new Error('Seules les images sont acceptées.'), false);
        }
      },
    }),
  )
  async expedier(
    @Body() dto: ShipTransferDto,
    @UploadedFiles() fichiers: Express.Multer.File[],
  ) {
    return this.transfertsService.expedierTransfert(dto, fichiers ?? []);
  }

  /**
   * POST /api/v1/transfers/receive
   *
   * Tâche 8.3 — Déclaration mobile de réception et génération de la quantité
   * à déduire en état brouillon.
   *
   * Consigne les photos de déchargement, les coordonnées GPS, la date et
   * la quantité effectivement constatée (dans quantite_brouillon_deduction).
   * Le statut passe en « reception_brouillon » sans modifier le stock définitif.
   */
  @Post('receive')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FilesInterceptor('photos_dechargement', 10, {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 }, // 10 Mo par fichier
      fileFilter: (_req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
          cb(null, true);
        } else {
          cb(new Error('Seules les images sont acceptées.'), false);
        }
      },
    }),
  )
  async recevoir(
    @Body() dto: ReceiveTransferDto,
    @UploadedFiles() fichiers: Express.Multer.File[],
  ) {
    return this.transfertsService.recevoirTransfert(dto, fichiers ?? []);
  }
}


