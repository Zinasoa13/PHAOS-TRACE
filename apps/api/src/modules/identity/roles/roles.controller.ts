import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { RolesService } from './roles.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RoleName } from '../../../common/enums';

@Controller('api/v1/roles')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @Roles(RoleName.SUPER_ADMIN)
  async findAll() {
    const roles = await this.rolesService.findAll();
    return {
      success: true,
      data: roles,
    };
  }

  @Get('permissions')
  @Roles(RoleName.SUPER_ADMIN)
  async findAllPermissions() {
    const permissions = await this.rolesService.findAllPermissions();
    return {
      success: true,
      data: permissions,
    };
  }

  @Get(':id')
  @Roles(RoleName.SUPER_ADMIN)
  async findById(@Param('id') id: string) {
    const role = await this.rolesService.findById(id);
    return {
      success: true,
      data: role,
    };
  }
}
