import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Beneficiaire } from './entities/beneficiaire.entity';
import { MenagesController } from './menages.controller';
import { MenagesService } from './menages.service';

@Module({
  imports: [TypeOrmModule.forFeature([Beneficiaire])],
  controllers: [MenagesController],
  providers: [MenagesService],
  exports: [MenagesService],
})
export class MenagesModule {}
