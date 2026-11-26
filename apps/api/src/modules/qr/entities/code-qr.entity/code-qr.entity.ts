import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  OneToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Produit } from '../../../products/entities/produit.entity';

export enum StatutCodeQr {
  NON_ATTRIBUE = 'non-attribue',
  ACTIVE = 'active',
  BLOQUE = 'bloque',
  DISTRIBUE = 'distribue',
}

@Entity('codes_qr')
export class CodeQR {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 100, unique: true })
  code!: string;

  @Column({ type: 'varchar', length: 500 })
  url_image!: string;

  @Column({
    type: 'enum',
    enum: StatutCodeQr,
    enumName: 'statut_code_qr_enum',
    default: StatutCodeQr.NON_ATTRIBUE,
  })
  statut!: StatutCodeQr;

  @CreateDateColumn({ type: 'timestamptz' })
  date_generation!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  date_activation?: Date;

  // Liaison 1-à-1 stricte vers Produit (NOT NULL + UNIQUE : un et un seul CodeQR par produit)
  @Index({ unique: true })
  @Column({ type: 'uuid', unique: true, nullable: false })
  produit_id!: string;

  @OneToOne(() => Produit, (produit) => produit.codeQr, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'produit_id' })
  produit!: Produit;

  // Alias / Accesseurs de commodité
  get urlImage(): string {
    return this.url_image;
  }
  set urlImage(value: string) {
    this.url_image = value;
  }

  get dateGeneration(): Date {
    return this.date_generation;
  }
  set dateGeneration(value: Date) {
    this.date_generation = value;
  }

  get dateActivation(): Date | undefined {
    return this.date_activation;
  }
  set dateActivation(value: Date | undefined) {
    this.date_activation = value;
  }

  get produitId(): string {
    return this.produit_id;
  }
  set produitId(value: string) {
    this.produit_id = value;
  }

  /**
   * Vérifie si le code QR est dans l'état préalable requis ('non-attribue') pour l'activation.
   */
  estActivable(): boolean {
    return this.statut === StatutCodeQr.NON_ATTRIBUE;
  }

  /**
   * Vérifie si le code QR est déjà activé.
   */
  estActive(): boolean {
    return this.statut === StatutCodeQr.ACTIVE;
  }

  /**
   * Vérifie si le code QR est bloqué suite à un incident ou litige.
   */
  estBloque(): boolean {
    return this.statut === StatutCodeQr.BLOQUE;
  }
}
