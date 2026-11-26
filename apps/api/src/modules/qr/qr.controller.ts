import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Res,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';

import type { Response } from 'express';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';

import { QrService } from './qr.service';
import { QrStorageService } from './qr-storage/qr-storage.service';
import { GenerateBatchDto } from './dto/generate-batch.dto';

@Controller('api/v1/qrcodes')
@UseGuards(JwtAuthGuard, RolesGuard)
export class QrController {
  constructor(
    private readonly qrService: QrService,
    private readonly qrStorageService: QrStorageService,
  ) {}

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