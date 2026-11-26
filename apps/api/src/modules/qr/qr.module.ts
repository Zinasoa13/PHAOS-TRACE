import { Module } from '@nestjs/common';
import { QrCodeGeneratorService } from './qr-code-generator.service';
import { QrStorageService } from './qr-storage/qr-storage.service';
import { QrService } from './qr.service';
import { QrController } from './qr.controller';

@Module({
  providers: [QrCodeGeneratorService, QrStorageService, QrService],
  exports: [QrCodeGeneratorService],
  controllers: [QrController],
})
export class QrModule {}
