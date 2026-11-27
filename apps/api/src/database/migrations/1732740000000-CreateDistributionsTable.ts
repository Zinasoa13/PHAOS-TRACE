import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDistributionsTable1732740000000 implements MigrationInterface {
  name = 'CreateDistributionsTable1732740000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."canal_distribution_enum" AS ENUM('gratuit', 'subventionne')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."statut_paiement_distribution_enum" AS ENUM('non_applicable', 'en_attente', 'paye')`,
    );
    await queryRunner.query(`
      CREATE TABLE "distributions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "canal" "public"."canal_distribution_enum" NOT NULL,
        "produit_id" uuid NOT NULL,
        "beneficiaire" character varying(255) NOT NULL,
        "nom_projet" character varying(255) NOT NULL,
        "type_projet" character varying(150) NOT NULL,
        "responsable_financement" character varying(255) NOT NULL,
        "responsable_distributeur" character varying(255) NOT NULL,
        "region" character varying(150) NOT NULL,
        "commune" character varying(150) NOT NULL,
        "district" character varying(150) NOT NULL,
        "prix" double precision,
        "statut_paiement" "public"."statut_paiement_distribution_enum" NOT NULL DEFAULT 'non_applicable',
        "latitude" double precision,
        "longitude" double precision,
        "date_distribution" TIMESTAMP WITH TIME ZONE NOT NULL,
        "date_creation" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_distributions_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_distributions_produit_id" UNIQUE ("produit_id"),
        CONSTRAINT "CHK_distribution_integrite_canal_paiement" CHECK (
          ("canal" = 'gratuit' AND "statut_paiement" = 'non_applicable') OR
          ("canal" = 'subventionne' AND "prix" IS NOT NULL AND "prix" >= 0 AND "statut_paiement" IN ('en_attente', 'paye'))
        ),
        CONSTRAINT "CHK_distributions_coordonnees" CHECK (
          ("latitude" IS NULL AND "longitude" IS NULL) OR
          ("latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)
        ),
        CONSTRAINT "FK_distributions_produit" FOREIGN KEY ("produit_id")
          REFERENCES "produits"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_distributions_region" ON "distributions" ("region")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_distributions_region_commune_district" ON "distributions" ("region", "commune", "district")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_distributions_date_distribution_column" ON "distributions" ("date_distribution")`,
    );

    await queryRunner.query(
      `ALTER TABLE "pieces_preuve" ADD COLUMN "distribution_id" uuid`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pieces_preuve_distribution_id" ON "pieces_preuve" ("distribution_id")`,
    );
    await queryRunner.query(`
      ALTER TABLE "pieces_preuve"
      ADD CONSTRAINT "FK_pieces_preuve_distribution"
      FOREIGN KEY ("distribution_id") REFERENCES "distributions"("id")
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pieces_preuve" DROP CONSTRAINT "FK_pieces_preuve_distribution"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_pieces_preuve_distribution_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pieces_preuve" DROP COLUMN "distribution_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_distributions_date_distribution_column"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_distributions_region_commune_district"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_distributions_region"`,
    );
    await queryRunner.query(`DROP TABLE "distributions"`);
    await queryRunner.query(
      `DROP TYPE "public"."statut_paiement_distribution_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."canal_distribution_enum"`);
  }
}
