import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { TransfertsService } from '../transferts.service';
import { ShipTransferDto } from '../dto/ship-transfer.dto';

/**
 * Contrôleur REST pour la gestion des transferts de stock entre entrepôts.
 * Base : /api/v1/transfers
 */
@Controller('transfers')
export class TransfertsController {
  constructor(private readonly transfertsService: TransfertsService) {}

  /**
   * POST /api/v1/transfers/ship
   *
   * Déclare le départ d'un transfert de matériel depuis un entrepôt source.
   * Requiert au minimum :
   *  - une photo du chargement (champ multipart « photos_chargement »)
   *  - les coordonnées GPS de l'expéditeur
   *  - une liste de produits (produit_ids) ou une référence de lot (reference_lot)
   *
   * Résultat : le transfert est créé au statut EN_TRANSIT et les produits
   * concernés passent au statut EN_TRANSIT avec leur compteur unites_en_transit
   * incrémenté.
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
}

