import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Res,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';

import type { Response } from 'express';

import { RequireActiveSubscription } from '../../common/decorators/require-active-subscription.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';

import { QrService } from './qr.service';
import { QrStorageService } from './qr-storage/qr-storage.service';
import { GenerateBatchDto } from './dto/generate-batch.dto';
import { ActivateBatchDto } from './dto/activate-batch.dto/activate-batch.dto';

@Controller(['api/v1/qrcodes', 'api/v1/qr'])
@RequireActiveSubscription()
export class QrController {
  constructor(
    private readonly qrService: QrService,
    private readonly qrStorageService: QrStorageService,
  ) {}

  /**
   * Prépare des charges utiles QR signées en mémoire, sans écriture en base.
   */
  @Post('preview-batch')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN)
  async previsualiserBatch(@Body() dto: GenerateBatchDto) {
    const resultat = await this.qrService.previsualiserBatch(
      dto?.qrcodes ?? [],
      dto?.reference_lot ?? '',
    );
    return {
      success: true,
      message: `${resultat.qrcodes.length} QR code(s) préparé(s) en mémoire.`,
      data: resultat,
    };
  }

  /**
   * POST /api/v1/qrcodes/generate-batch
   *
   * Tâche 3.2 — Génération, stockage et persistance en lot des QR codes.
   *
   * - Génère le QR code (payload signé HMAC + PNG HD) pour chaque numéro de série.
   * - Enregistre l'image sur le stockage (disque local) et génère l'url_image.
   * - Persiste l'enregistrement en base (codes_qr) avec le statut initial
   *   non-attribue et la liaison stricte 1-to-1 vers le produit.
   * - L'insertion par lot s'exécute dans une transaction unique
   *   (aucune génération partielle).
   *
   * - 201 Created : batch généré avec succès.
   * - 400 Bad Request : liste de numéros de série invalide ou vide.
   */
  @Post('generate-batch')
  @HttpCode(HttpStatus.CREATED)
  @Roles(RoleName.SUPER_ADMIN)
  async genererBatch(@Body() dto: GenerateBatchDto) {
    const resultat = await this.qrService.genererBatch(
      dto?.qrcodes ?? [],
    );

    return {
      success: true,
      message:
        resultat.qrcodes.length > 0
          ? `${resultat.qrcodes.length} QR code(s) généré(s) avec succès.`
          : "Aucun QR code n'a pu être généré pour les numéros de série fournis.",
      data: resultat,
    };
  }

  /**
   * POST /api/v1/qrcodes/verify-duplicates
   *
   * Tâche 4.1 — Moteur de détection de doublons et contrôle d'intégrité avant activation.
   *
   * Contrôle l'unicité et le statut préalable ('non-attribue') pour une liste
   * d'identifiants de QR codes (UUID ou codes textuels), et isole les éléments
   * sains des doublons intra/inter-lots et anomalies.
   */
  @Post('verify-duplicates')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN, RoleName.COMPANY_MANAGER, RoleName.STOCK_MANAGER)
  async verifierDoublons(@Body('ids') ids: string[]) {
    return this.qrService.verifierDoublon(ids ?? []);
  }

  /**
   * POST /api/v1/qrcodes/:id/bloquer
   *
   * Tâche 4.2 — Procédure de blocage automatique des QR codes doublons et génération d'alerte rouge.
   */
  @Post(':id/bloquer')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN)
  async bloquerQrCode(
    @Param('id') id: string,
    @Body('motif') motif: string,
  ) {
    const resultat = await this.qrService.bloquer(id, motif);
    return {
      success: true,
      message: `Code QR "${resultat.codeQr.code}" bloqué avec succès. Alerte rouge déclenchée.`,
      data: resultat,
    };
  }

  /**
   * POST /api/v1/qrcodes/:id/regenerate
   *
   * Tâche 4.3 — Mécanisme de régénération unitaire de QR code pour produit ciblé.
   * L'identifiant :id peut être un UUID de Produit ou un UUID de CodeQR.
   */
  @Post(':id/regenerate')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN)
  async regenererQrCode(@Param('id') id: string) {
    const resultat = await this.qrService.regenerer(id);
    return {
      success: true,
      message: `Nouveau QR code "${resultat.nouveauCodeQr.code}" généré avec succès pour le produit "${resultat.produit.numero_serie}".`,
      data: resultat,
    };
  }

  /**
   * GET /api/v1/qrcodes
   *
   * Tâche 4.5 — Liste les QR codes et statuts produits pour la page d'activation Superadmin.
   */
  @Get()
  @Roles(RoleName.SUPER_ADMIN, RoleName.COMPANY_MANAGER, RoleName.STOCK_MANAGER)
  async listerPourActivation(@Query('lotId') lotId?: string) {
    const items = await this.qrService.listerPourActivation(lotId);
    return {
      success: true,
      data: items,
    };
  }

  /**
   * POST /api/v1/qrcodes/activate-batch
   *
   * Tâche 4.4 — Traitement transactionnel de l'activation en masse et passage en stock disponible.
   *
   * Exécute sous transaction ACID atomique :
   * - CodeQR : statut = 'active', date_activation = NOW()
   * - Produit : statut_stock = 'en_stock', statut_conformite = 'valide'
   * - Rollback complet si la moindre anomalie survient.
   */
  @Post('activate-batch')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN, RoleName.COMPANY_MANAGER, RoleName.STOCK_MANAGER)
  async activerEnMasse(
    @Body() dto: ActivateBatchDto,
  ) {
    const ids = dto.getIds ? dto.getIds() : (dto.listeIds || dto.codeQrIds || dto.ids || []);
    const resultat = await this.qrService.activerEnMasse(ids);
    return {
      success: true,
      message: `${resultat.nombre_actives} QR code(s) activé(s) avec succès et passés en stock disponible.`,
      data: resultat,
    };
  }

  /**
   * GET /api/v1/qrcodes/export-pdf?lotId=...
   *
   * Tâche 3.4 — Moteur de mise en page et export de planches d'étiquettes PDF.
   *
   * - Récupère les QR codes et les produits rattachés au lot spécifié.
   * - Génère le document PDF A4 en grille d'étiquettes standard (3x8 = 24 par page)
   *   avec marges, repères de massicotage/découpe, QR code HD, numéro de série en clair,
   *   modèle et logo du programme PHAOS TRACE.
   * - Renvoie le flux binaire directement avec le Content-Type application/pdf
   *   et l'en-tête Content-Disposition pour le téléchargement.
   */
  @Get('export-pdf')
  @Roles(RoleName.SUPER_ADMIN, RoleName.COMPANY_MANAGER, RoleName.STOCK_MANAGER)
  async exporterPlanchePdf(
    @Query('lotId') lotId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const pdfBuffer = await this.qrService.exporterPlanchePdf(lotId);

    const safeLotId = (lotId || 'lot').replace(/[^a-zA-Z0-9-_]/g, '_');
    const filename = `planches_etiquettes_${safeLotId}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`,
    );
    res.setHeader('Content-Length', pdfBuffer.length.toString());

    return res.send(pdfBuffer);
  }

  /**
   * GET /api/v1/qrcodes/images/:code
   *
   * Récupère le fichier image PNG stocké sur le disque local pour un QR code,
   * afin de valider l'url_image (affichage web et impression).
   */
  @Get('images/:code')
  async obtenirImage(
    @Param('code') code: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const buffer = await this.qrStorageService.lireImage(code);

    res.setHeader('Content-Type', 'image/png');

    res.setHeader(
      'Content-Disposition',
      `inline; filename="${code}.png"`,
    );

    return res.send(buffer);
  }
}
