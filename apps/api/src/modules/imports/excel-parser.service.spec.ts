import * as ExcelJS from 'exceljs';
import { ExcelParserService } from './excel-parser.service';

describe('ExcelParserService product columns', () => {
  it('accepts French product columns without a serial number', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Produits');
    sheet.addRow(['Modèle', 'Combustible', 'Catégorie', 'Unités']);
    sheet.addRow(['Foyer amélioré', 'Bois', 'Foyer', 2]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const result = await new ExcelParserService().mapperColonnes(buffer);

    expect(result.lignes_valides).toBe(1);
    expect(result.lignes_invalides).toBe(0);
    expect(result.produits[0]).toMatchObject({
      numero_serie: '',
      modele: 'Foyer amélioré',
      combustible: 'Bois',
      categorie: 'Foyer',
      unites: 2,
    });
  });

  it('accepts the headers and formatted numeric values from the provided workbook', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Données');
    sheet.addRow([
      'id_produit',
      'Catégorie',
      'Moyen Modèle',
      'Combustible',
      'Charbon de bois',
      'Matériau',
      'Argile cuite avec coque métallique',
      'Prix indicatif',
      'Masse',
      'Rendement',
      'Économie combustible',
      'Chambre combustion',
      'Épaisseur insert',
      'Épaisseur coque',
      'Hauteur pose marmite',
      'Dimensions',
      'Durée de vie',
      'Statut de conformité',
      'unités',
    ]);
    sheet.addRow([
      'FA02',
      'Petit Modèle',
      'Petit Modèle Charbon',
      'Charbon de bois',
      'Oui',
      'Argile cuite',
      'Non',
      '25 000 Ar',
      '4.2 kg',
      '32 %',
      '36 %',
      '737 g',
      '24 mm',
      '2 mm',
      '26 mm',
      'Ø 29 cm × H 24 cm',
      '5 ans (estimation)',
      'NMG 106-1/2025 — Résultat d’essai disponible',
      '173 unités',
    ]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const result = await new ExcelParserService().mapperColonnes(buffer);

    expect(result.lignes_valides).toBe(1);
    expect(result.lignes_invalides).toBe(0);
    expect(result.produits[0]).toMatchObject({
      id_produit: 'FA02',
      numero_serie: '',
      modele: 'Petit Modèle Charbon',
      combustible: 'Charbon de bois',
      categorie: 'Petit Modèle',
      materiau: 'Argile cuite',
      prix_indicatif: 25000,
      masse: 4.2,
      rendement: 32,
      economie_combustible: 36,
      unites: 173,
    });
  });
});
