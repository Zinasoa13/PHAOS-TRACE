import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { SubscriptionActiveGuard } from '../../../common/guards/subscription-active.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RoleName } from '../../../common/enums';
import { TransfertsService } from '../transferts.service';
import { ShipTransferDto } from '../dto/ship-transfer.dto';
import { ReceiveTransferDto } from '../dto/receive-transfer.dto';
import { DeclareTransferAnomalyDto } from '../dto/declare-transfer-anomaly.dto';
import {
  BlockTransferDto,
  ResolveTransferDto,
} from '../dto/arbitrate-transfer.dto';

/**
 * Contrôleur REST pour la gestion des transferts de stock entre entrepôts.
 * Base : /api/v1/transfers et /transfers
 */
@Controller(['api/v1/transfers', 'transfers'])
@UseGuards(JwtAuthGuard, RolesGuard, SubscriptionActiveGuard)
export class TransfertsController {
  constructor(private readonly transfertsService: TransfertsService) {}

  /**
   * GET /api/v1/transfers
   *
   * Tâche 8.4 — Liste l'ensemble des transferts, avec filtrage optionnel par statut
   * (ex: reception_brouillon pour l'interface de réconciliation Superadmin).
   */
  @Get()
  @Roles(RoleName.SUPER_ADMIN, RoleName.COMPANY_MANAGER, RoleName.STOCK_MANAGER)
  async listerTransferts(@Query('statut') statut?: string) {
    return this.transfertsService.listerTransferts({ statut });
  }

  /**
   * GET /api/v1/transfers/in-transit
   *
   * Liste les transferts en cours de transport (statut: en_transit).
   * Permet à l'agent destinataire de sélectionner le dossier attendu.
   */
  @Get('in-transit')
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
  async listerEnTransit(
    @Query('entrepot_destination_id') entrepotDestinationId?: string,
  ) {
    return this.transfertsService.listerEnTransit(entrepotDestinationId);
  }

  /**
   * GET /api/v1/transfers/:id
   * Récupère le détail complet d'un transfert avec ses relations.
   */
  @Get(':id')
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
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
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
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
   */
  @Post('receive')
  @HttpCode(HttpStatus.OK)
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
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

  /**
   * POST /api/v1/transfers/:id/validate
   *
   * Tâche 8.4 — Validation du transfert par le Superadmin.
   * Uniquement possible lorsque l'écart constaté est égal à 0.
   * Déclenche la mise à jour définitive du stock et la sortie du transit.
   */
  @Post(':id/validate')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN)
  async validerTransfert(
    @Param('id') id: string,
    @Body() body: { commentaire?: string },
    @Req() req: any,
  ) {
    const adminId = req?.user?.email || req?.user?.id || req?.user?.sub || 'SUPERADMIN';
    return this.transfertsService.validerTransfert(id, adminId, body?.commentaire);
  }

  /**
   * POST /api/v1/transfers/:id/anomaly
   *
   * Tâche 8.6 — Déclaration d'une anomalie d'écart par le Superadmin.
   * Détecte l'écart de quantité, évalue le risque, transitionne le transfert vers `ANOMALIE`
   * et déclenche la création d'une alerte prioritaire Superadmin.
   */
  @Post(':id/anomaly')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN)
  async declarerAnomalie(
    @Param('id') id: string,
    @Body() dto: DeclareTransferAnomalyDto,
    @Req() req: any,
  ) {
    const adminId =
      req?.user?.email || req?.user?.id || req?.user?.sub || 'SUPERADMIN';
    return this.transfertsService.declarerAnomalieEcart(id, dto, adminId);
  }

  /**
   * POST /api/v1/transfers/:id/resolve
   *
   * Tâche 8.7 — Procédure d'arbitrage Superadmin : régularisation comptable et physique des stocks.
   * Enregistre le procès-verbal de régularisation, ajuste les stocks source/destination
   * et clôture l'anomalie en marquant les alertes comme traitées.
   */
  @Post(':id/resolve')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN)
  async regulariserTransfert(
    @Param('id') id: string,
    @Body() dto: ResolveTransferDto,
    @Req() req: any,
  ) {
    const adminId =
      req?.user?.email || req?.user?.id || req?.user?.sub || 'SUPERADMIN';
    return this.transfertsService.regulariserTransfert(id, dto, adminId);
  }

  /**
   * POST /api/v1/transfers/:id/block
   *
   * Tâche 8.7 — Procédure d'arbitrage Superadmin : blocage définitif d'un transfert non conforme.
   * Passe le statut à BLOQUE, verrouille les produits en litige (interdisant distribution/mouvement)
   * et maintient l'alerte active dans le registre des contentieux.
   */
  @Post(':id/block')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN)
  async bloquerTransfert(
    @Param('id') id: string,
    @Body() dto: BlockTransferDto,
    @Req() req: any,
  ) {
    const adminId =
      req?.user?.email || req?.user?.id || req?.user?.sub || 'SUPERADMIN';
    return this.transfertsService.bloquerTransfert(id, dto, adminId);
  }
}



