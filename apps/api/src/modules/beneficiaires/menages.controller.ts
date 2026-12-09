import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { RoleName } from '../../common/enums';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { FilterMenagesDto } from './dto/filter-menages.dto';
import { MenagesService } from './menages.service';

@Controller('api/v1/menages')
@UseGuards(JwtAuthGuard, RolesGuard)
export class MenagesController {
  constructor(private readonly menagesService: MenagesService) {}

  @Get()
  @Roles(
    RoleName.SUPERADMIN,
    RoleName.RESPONSABLE_ENTREPRISE,
    RoleName.RESPONSABLE_STOCK,
  )
  async lister(@Query() filtres: FilterMenagesDto) {
    const data = await this.menagesService.lister(filtres);
    return {
      success: true,
      data,
    };
  }
}
