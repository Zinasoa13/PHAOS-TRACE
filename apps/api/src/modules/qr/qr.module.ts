import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QrCodeGeneratorService } from './qr-code-generator.service';
import { QrStorageService } from './qr-storage/qr-storage.service';
import { QrService } from './qr.service';
import { QrController } from './qr.controller';
import { CodeQR } from './entities/code-qr.entity/code-qr.entity';
import { Produit } from '../products/entities/produit.entity';
import { LabelPdfService } from './label-pdf/label-pdf.service';

@Module({
  imports: [TypeOrmModule.forFeature([CodeQR, Produit])],
  controllers: [QrController],
  providers: [QrCodeGeneratorService, QrStorageService, QrService, LabelPdfService],
  exports: [QrService, QrStorageService, QrCodeGeneratorService, LabelPdfService],
})
export class QrModule {}
