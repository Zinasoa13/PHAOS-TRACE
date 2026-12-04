import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddModelBasedProductIdentifiers1796390000000
  implements MigrationInterface
{
  name = 'AddModelBasedProductIdentifiers1796390000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS produit_modele_compteurs (
        code_modele VARCHAR(32) PRIMARY KEY,
        compteur_serie BIGINT NOT NULL DEFAULT 0,
        compteur_lot BIGINT NOT NULL DEFAULT 0
      );
    `);
    await queryRunner.query(`
      ALTER TABLE produit_modele_compteurs
      ALTER COLUMN code_modele TYPE VARCHAR(32);
    `);

    await queryRunner.query(`
      INSERT INTO produit_modele_compteurs (code_modele, compteur_serie)
      SELECT
        regexp_replace(numero_serie, '[0-9]+$', ''),
        MAX(regexp_replace(numero_serie, '^[A-Z]+', '')::BIGINT)
      FROM produits
      WHERE numero_serie ~ '^[A-Z]{1,10}[0-9]+$'
      GROUP BY regexp_replace(numero_serie, '[0-9]+$', '')
      ON CONFLICT (code_modele) DO UPDATE
      SET compteur_serie = GREATEST(
        produit_modele_compteurs.compteur_serie,
        EXCLUDED.compteur_serie
      );
    `);

    await queryRunner.query(`
      WITH lots_existants AS (
        SELECT code_lot FROM lots_produit
        UNION ALL
        SELECT reference_lot AS code_lot
        FROM produits
        WHERE reference_lot IS NOT NULL
      )
      INSERT INTO produit_modele_compteurs (code_modele, compteur_lot)
      SELECT
        substring(code_lot FROM '^LOT-([A-Z]{1,10})-[0-9]+$'),
        MAX(substring(code_lot FROM '^LOT-[A-Z]{1,10}-([0-9]+)$')::BIGINT)
      FROM lots_existants
      WHERE code_lot ~ '^LOT-[A-Z]{1,10}-[0-9]+$'
      GROUP BY substring(code_lot FROM '^LOT-([A-Z0-9]{2,10})-[0-9]+$')
      ON CONFLICT (code_modele) DO UPDATE
      SET compteur_lot = GREATEST(
        produit_modele_compteurs.compteur_lot,
        EXCLUDED.compteur_lot
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'DROP TABLE IF EXISTS produit_modele_compteurs;',
    );
  }
}
