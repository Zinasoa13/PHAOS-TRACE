import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { SubscriptionActiveGuard } from '../../common/guards/subscription-active.guard';
import { User } from '../identity/users/entities/user.entity';
import { CreateDistributionDto } from './dto/create-distribution.dto';
import { DistributionsService } from './distributions.service';

const MAX_PHOTOS = 15;
const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
const TYPES_IMAGE_AUTORISES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

@Controller('api/v1/distributions')
@UseGuards(JwtAuthGuard, RolesGuard, SubscriptionActiveGuard)
export class DistributionsController {
  constructor(private readonly distributionsService: DistributionsService) {}

  /**
   * GET /api/v1/distributions
   * Liste les distributions enregistrées avec leur produit et leurs preuves.
   */
  @Get()
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
  )
  async lister(
    @Query('canal') canal?: 'gratuit' | 'subventionne',
    @Query('region') region?: string,
  ) {
    const distributions = await this.distributionsService.lister({
      canal: canal as never,
      region,
    });
    return {
      success: true,
      data: distributions,
    };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(
    RoleName.SUPER_ADMIN,
    RoleName.COMPANY_MANAGER,
    RoleName.STOCK_MANAGER,
    RoleName.FIELD_AGENT,
  )
  @UseInterceptors(FilesInterceptor('photos', MAX_PHOTOS, {
    storage: memoryStorage(),
    limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: MAX_PHOTOS },
    fileFilter: (_request, file, callback) => {
      if (!TYPES_IMAGE_AUTORISES.has(file.mimetype.toLowerCase())) {
        callback(new BadRequestException(
          'Type de photo non autorisé. Formats acceptés : JPEG, PNG, WEBP, HEIC.',
        ), false);
        return;
      }
      callback(null, true);
    },
  }))
  async creer(
    @Body() dto: CreateDistributionDto,
    @UploadedFiles() photos: Express.Multer.File[] | undefined,
    @CurrentUser() utilisateur: User,
  ) {
    const photosValides = (photos || []).filter(
      (photo) => photo && Buffer.isBuffer(photo.buffer) && photo.buffer.length > 0,
    );
    if (photosValides.length === 0) {
      throw new BadRequestException('Au moins une photo valide doit être envoyée dans le champ « photos ».');
    }

    const distribution = await this.distributionsService.creer(dto, photosValides, utilisateur);
    return {
      success: true,
      message: 'Distribution enregistrée avec ses pièces justificatives.',
      data: distribution,
    };
  }
}
