import { QrCodeGeneratorService } from '../src/modules/qr/qr-code-generator.service';
import { testCase } from './test-case';

describe('Module qr', () => {
  testCase('qr', 'génère et vérifie une charge QR unique par numéro de série', () => {
    const service = new QrCodeGeneratorService();
    const premier = service.genererPayload('PM01-001', {
      timestamp: 1_800_000_000_000,
      secret: 'test-secret',
    });
    const second = service.genererPayload('PM01-002', {
      timestamp: 1_800_000_000_000,
      secret: 'test-secret',
    });

    expect(premier.payload).not.toBe(second.payload);
    expect(
      service.verifierPayload(premier.payload, 'test-secret'),
    ).toMatchObject({
      valide: true,
      numero_serie: 'PM01-001',
      timestamp: 1_800_000_000_000,
    });
    expect(service.verifierPayload(premier.payload, 'wrong-secret').valide).toBe(false);
  });
});
