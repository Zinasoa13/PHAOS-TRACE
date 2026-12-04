import {
  Controller,
  Post,
  Patch,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Body,
  Res,
  UseInterceptors,
  UploadedFile,
  UseGuards,
  HttpCode,
  HttpStatus,
  UnsupportedMediaTypeException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';
import { ImportsService } from './imports.service';
import { UpdateImportRowDto } from './dto/update-import-row.dto';

/** Taille maximale de fichier acceptée : 10 Mo */
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

/** Types MIME autorisés (synchronisés avec ImportsService) */
const ALLOWED_MIMETYPES: string[] = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'text/plain',
];

/** Extensions autorisées */
const ALLOWED_EXTENSIONS: string[] = ['.xlsx', '.xls', '.csv'];

@Controller('api/v1/imports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ImportsController {
  private readonly logger = new Logger(ImportsController.name);

  constructor(private readonly importsService: ImportsService) {}

  /**
   * POST /api/v1/imports/excel
   *
   * Téléverse un fichier Excel (.xlsx, .xls) ou CSV (.csv),
   * calcule son empreinte SHA-256 et crée une entrée LotImport
   * avec statut 'en_cours'. Réservé au SUPER_ADMIN.
   *
   * - 201 Created        : fichier accepté et enregistré.
   * - 400 Bad Request    : aucun fichier joint.
   * - 415 Unsupported    : format de fichier non autorisé.
   */
  @Post('excel/preview')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_FILE_SIZE_BYTES },
    }),
  )
  async previsualiserFichierExcel(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: { codeEntreprise?: string },
  ) {
    if (!file) {
      throw new BadRequestException('Aucun fichier fourni.');
    }
    const data = await this.importsService.previsualiserImportProduits(
      file.originalname,
      file.buffer,
      options?.codeEntreprise || 'PHAOS',
    );
    return {
      success: true,
      message: `${data.produits.length} produit(s) analysé(s) en brouillon (aucune écriture en base).`,
      data,
    };
  }

  @Post('excel')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_FILE_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        const ext =
          '.' + (file.originalname.split('.').pop() ?? '').toLowerCase();
        const mimeOk = ALLOWED_MIMETYPES.includes(file.mimetype);
        const extOk = ALLOWED_EXTENSIONS.includes(ext);

        if (!mimeOk || !extOk) {
          return callback(
            new UnsupportedMediaTypeException(
              `Format de fichier non autorisé. ` +
                `Extensions acceptées : ${ALLOWED_EXTENSIONS.join(', ')}. ` +
                `Type MIME reçu : "${file.mimetype}".`,
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async importerFichierExcel(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: { codeEntreprise?: string; idEntreprise?: string },
  ): Promise<Record<string, unknown>> {
    // Vérification présence fichier (fileFilter laisse passer uniquement les formats valides)
    if (!file) {
      throw new BadRequestException(
        'Aucun fichier fourni. Veuillez joindre un fichier Excel (.xlsx, .xls) ou CSV (.csv).',
      );
    }

    this.logger.log(
      `Réception fichier : "${file.originalname}" ` +
        `(${file.size} octets, MIME: ${file.mimetype})`,
    );

    const result = await this.importsService.traiterFichierImport(
      file.originalname,
      file.buffer,
    );

    let pipeline: Awaited<ReturnType<ImportsService['executerPipelineImport']>> | undefined;
    try {
      pipeline = await this.importsService.executerPipelineImport(
        result.lotImport.id,
        file.buffer,
        options?.codeEntreprise || 'PHAOS',
        options?.idEntreprise || undefined,
      );
    } catch (error) {
      this.logger.error(`Échec du traitement de l'import ${result.lotImport.id}`, error instanceof Error ? error.stack : undefined);
      throw error;
    }

    const response: Record<string, unknown> = {
      success: true,
      message: result.estDoublon
        ? `⚠️ Avertissement : ce fichier a déjà été importé ` +
          `(ID doublon : ${result.lotImportExistant!.id}).`
        : 'Fichier reçu et enregistré avec succès.',
      data: {
        import_id: result.lotImport.id,
        nom_fichier: result.lotImport.nom_fichier,
        empreinte_sha256: result.empreinte,
        statut: result.lotImport.statut,
        date_creation: result.lotImport.date_creation,
        est_doublon: result.estDoublon,
        nombre_lignes: pipeline?.parse.total_lignes ?? 0,
        lignes_valides: pipeline?.parse.lignes_valides ?? 0,
        lignes_invalides: pipeline?.parse.lignes_invalides ?? 0,
        conformite: pipeline?.conformite,
      },
    };

    if (result.estDoublon && result.lotImportExistant) {
      (response.data as Record<string, unknown>).doublon_existant = {
        import_id: result.lotImportExistant.id,
        date_creation: result.lotImportExistant.date_creation,
      };
    }

    return response;
  }

  /**
   * POST /api/v1/imports/excel-menages
   * Tâche 1.4 — Importe un fichier Excel/CSV de ménages malagasy
   * (Faritra, Distrika, Kaominina, Fokontany, N°, Numéro de série,
   * Anarana sy Fanampin'ny Loham-pianakaviana, Lahy/Vavy, Asa fanao,
   * Laharan'ny karapanondro, Laharana telefaonina, Adiresy mazava,
   * Isan'ny ao an-trano, Lehibe, Ankizy, Sonia).
   */
  @Post('excel-menages')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_FILE_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        const ext =
          '.' + (file.originalname.split('.').pop() ?? '').toLowerCase();
        const mimeOk = ALLOWED_MIMETYPES.includes(file.mimetype);
        const extOk = ALLOWED_EXTENSIONS.includes(ext);

        if (!mimeOk || !extOk) {
          return callback(
            new UnsupportedMediaTypeException(
              `Format de fichier non autorisé. Extensions acceptées : ${ALLOWED_EXTENSIONS.join(', ')}.`,
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async importerFichierExcelMenages(
    @UploadedFile() file: Express.Multer.File,
    @Body()
    options: {
      distributionId?: string;
      distribution_id?: string;
      projetId?: string;
      projet_id?: string;
    },
  ): Promise<Record<string, unknown>> {
    if (!file) {
      throw new BadRequestException(
        'Aucun fichier fourni. Veuillez joindre un fichier Excel (.xlsx, .xls) ou CSV (.csv).',
      );
    }

    const data = await this.importsService.importerFichierMenages(
      file.originalname,
      file.buffer,
      {
        distributionId: options?.distributionId ?? options?.distribution_id,
        projetId: options?.projetId ?? options?.projet_id,
      },
    );

    const feuilles = data.feuilles_detectees.length
      ? data.feuilles_detectees.join(', ')
      : 'aucune feuille reconnue';

    return {
      success: true,
      message: data.est_doublon
        ? `Fichier déjà importé (doublon détecté) : ${data.lignes_valides} ménage(s) relu(s) sans duplication ` +
          `(feuille(s) : ${feuilles} ; distribution : ${data.distribution_nom} ; projet : ${data.projet_titre}).`
        : `Import ménages terminé : ${data.menages_crees} ménage(s) créé(s), ` +
          `${data.menages_lies_ou_mis_a_jour} mis à jour, ` +
          `${data.lignes_invalides} ligne(s) en erreur — feuille(s) : ${feuilles} ; ` +
          `distribution : ${data.distribution_nom} ; projet : ${data.projet_titre}.`,
      data,
    };
  }

  @Get()
  @Roles(RoleName.SUPER_ADMIN)
  async listerImports() {
    return { success: true, data: await this.importsService.listerImports() };
  }

  @Get('menages')
  @Roles(RoleName.SUPER_ADMIN, RoleName.COMPANY_MANAGER, RoleName.STOCK_MANAGER)
  async listerMenages() {
    return { success: true, data: await this.importsService.listerMenages() };
  }

  /**
   * POST /api/v1/imports/clients-institutionnels
   * Tâche 2.2A — Importe un fichier Excel/CSV de clients (Bailleur / Ministère),
   * crée les comptes actifs rattachés au suivi d'abonnement et synchronise vers Dolibarr.
   */
  @Post('clients-institutionnels')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_FILE_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        const ext =
          '.' + (file.originalname.split('.').pop() ?? '').toLowerCase();
        const mimeOk = ALLOWED_MIMETYPES.includes(file.mimetype);
        const extOk = ALLOWED_EXTENSIONS.includes(ext);

        if (!mimeOk || !extOk) {
          return callback(
            new UnsupportedMediaTypeException(
              `Format de fichier non autorisé. Extensions acceptées : ${ALLOWED_EXTENSIONS.join(', ')}.`,
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  async importerClientsInstitutionnels(
    @UploadedFile() file: Express.Multer.File,
    @Body() options: { typeClient?: 'BAILLEUR' | 'MINISTERE' },
  ): Promise<Record<string, unknown>> {
    if (!file) {
      throw new BadRequestException(
        'Aucun fichier fourni. Veuillez joindre un fichier Excel (.xlsx, .xls) ou CSV (.csv).',
      );
    }

    const data = await this.importsService.importerClientsInstitutionnels(
      file.originalname,
      file.buffer,
      { typeClient: options?.typeClient },
    );

    return {
      success: true,
      message: `${data.comptes_crees} compte(s) Bailleur / Ministère importé(s) et synchronisé(s).`,
      data,
    };
  }

  /**
   * GET /api/v1/imports/clients-institutionnels
   * Liste les Bailleurs et Ministères avec filtre optionnel (ALL | BAILLEUR | MINISTERE).
   */
  @Get('clients-institutionnels')
  @Roles(RoleName.SUPER_ADMIN, RoleName.MINISTRY, RoleName.DONOR)
  async listerClientsInstitutionnels(
    @Query('type') type?: 'ALL' | 'BAILLEUR' | 'MINISTERE',
  ) {
    const clients =
      await this.importsService.listerClientsInstitutionnels(type);
    return {
      success: true,
      data: clients,
    };
  }

  /**
   * GET /api/v1/imports/clients-institutionnels/export
   * Exporte le tableau Excel consolidé des Bailleurs / Ministères (nom_projet, description, régions).
   */
  @Get('clients-institutionnels/export')
  @Roles(RoleName.SUPER_ADMIN, RoleName.MINISTRY, RoleName.DONOR)
  async exporterClientsInstitutionnels(
    @Res() res: Response,
    @Query('type') type?: 'ALL' | 'BAILLEUR' | 'MINISTERE',
  ) {
    const buffer =
      await this.importsService.exporterClientsInstitutionnelsExcel(type);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="bailleurs-ministeres.xlsx"',
    );
    res.send(buffer);
  }

  /**
   * DELETE /api/v1/imports/purge/:categorie
   * Tâche 2.5 — Purge transactionnelle des données importées (BAILLEURS_MINISTERES | MENAGES | PRODUITS).
   */
  @Delete('purge/:categorie')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async purgerDonneesImportees(
    @Param('categorie') categorie: 'BAILLEURS_MINISTERES' | 'MENAGES' | 'PRODUITS',
    @Query('lotId') lotId?: string,
  ) {
    const valides = new Set(['BAILLEURS_MINISTERES', 'MENAGES', 'PRODUITS']);
    if (!valides.has(categorie)) {
      throw new BadRequestException(
        'Catégorie de purge invalide (BAILLEURS_MINISTERES, MENAGES ou PRODUITS).',
      );
    }
    const data = await this.importsService.purgerDonneesImportees(categorie, lotId);
    return {
      success: true,
      message: `${data.elements_supprimes} élément(s) supprimé(s) (${data.categorie}).`,
      data,
    };
  }

  /**
   * DELETE /api/v1/imports/menages
   * Purge transactionnelle des ménages importés.
   */
  @Delete('menages')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async supprimerMenagesImportes(@Query('lotId') lotId?: string) {
    const data = await this.importsService.purgerDonneesImportees('MENAGES', lotId);
    return {
      success: true,
      message: `${data.elements_supprimes} ménage(s) supprimé(s).`,
      data,
    };
  }

  /**
   * DELETE /api/v1/imports/clients-institutionnels
   * Purge transactionnelle des comptes Bailleur / Ministère importés.
   */
  @Delete('clients-institutionnels')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async supprimerClientsInstitutionnelsImportes() {
    const data = await this.importsService.purgerDonneesImportees('BAILLEURS_MINISTERES');
    return {
      success: true,
      message: `${data.elements_supprimes} entité(s) Bailleur / Ministère supprimée(s).`,
      data,
    };
  }

  /**
   * DELETE /api/v1/imports/:id
   * Supprime un import Excel (ménages ou produits) et les lignes associées.
   */
  @Delete(':id')
  @Roles(RoleName.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  async supprimerImport(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.importsService.supprimerImport(id);
    return {
      success: true,
      message: `Import "${data.nom_fichier}" supprimé avec succès.`,
      data,
    };
  }

  /**
   * PATCH /api/v1/imports/:id/rows/:rowId
   * Met à jour une ligne du tableau d'importation sans modifier le numéro de série (Tâche 2.6).
   * Recalcule immédiatement le statut de conformité et le score de risque.
   */
  @Patch(':id/rows/:rowId')
  @Roles(RoleName.SUPER_ADMIN)
  async mettreAJourLigne(
    @Param('id') id: string,
    @Param('rowId') rowId: string,
    @Body() updateDto: UpdateImportRowDto,
  ) {
    const updated = await this.importsService.mettreAJourLigne(
      id,
      rowId,
      updateDto,
    );
    return {
      success: true,
      message: 'Ligne mise à jour et conformité recalculée avec succès.',
      data: updated,
    };
  }

  /**
   * GET /api/v1/imports/:id/rows
   * Récupère la collection complète des lignes associées à un import pour revue tabulaire (Tâche 2.6).
   */
  @Get(':id/rows')
  @Roles(RoleName.SUPER_ADMIN)
  async obtenirLignesImport(@Param('id') id: string) {
    const rows = await this.importsService.obtenirProduitsParLot(id);
    return {
      success: true,
      data: rows,
    };
  }

  /**
   * POST /api/v1/imports/:id/sync-dolibarr
   * Envoie les fiches produits du lot vers Dolibarr (sans QR code).
   */
  @Post(':id/sync-dolibarr')
  @HttpCode(HttpStatus.OK)
  @Roles(RoleName.SUPER_ADMIN)
  async synchroniserDolibarr(@Param('id') id: string) {
    const resultat = await this.importsService.synchroniserProduitsDolibarr(id);
    return {
      success: true,
      message: `${resultat.synchronises} fiche(s) produit synchronisée(s) avec Dolibarr.`,
      data: resultat,
    };
  }
}
