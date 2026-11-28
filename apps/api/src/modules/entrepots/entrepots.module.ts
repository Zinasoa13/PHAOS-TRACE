import { Module } from '@nestjs/common';
import { EntrepotsService } from './entrepots/entrepots.service';
import { EntrepotsController } from './entrepots/entrepots.controller';

@Module({
  providers: [EntrepotsService],
  controllers: [EntrepotsController]
})
export class EntrepotsModule {}
