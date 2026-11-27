import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ControleInventaire } from './controle-inventaire.entity';
import { Distribution } from '../../distributions/entities/distribution.entity/distribution.entity';

export enum TypeSourcePiecePreuve {
  INVENTAIRE = 'inventaire',
  TRANSFERT = 'transfert',
  DISTRIBUTION = 'distribution',
}

@Entity('pieces_preuve')
@Index(['source_type', 'source_id'])
export class PiecePreuve {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({
    type: 'enum',
    enum: TypeSourcePiecePreuve,
    enumName: 'type_source_piece_preuve_enum',
  })
  type_source!: TypeSourcePiecePreuve;

  @Column({ type: 'text' })
  url_fichier!: string;

  @Column({ type: 'varchar', length: 120 })
  type_mime!: string;

  // Association directe optionnelle vers un contrôle d'inventaire
  @Index()
  @Column({ type: 'uuid', nullable: true })
  controle_inventaire_id?: string;

  @ManyToOne(
    () => ControleInventaire,
    (controle) => controle.piecesPreuve,
    {
      nullable: true,
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({ name: 'controle_inventaire_id' })
  controleInventaire?: ControleInventaire;

  // Lien direct facultatif vers la transaction de distribution.
  @Index('IDX_pieces_preuve_distribution_id')
  @Column({ type: 'uuid', nullable: true })
  distribution_id?: string | null;

  @ManyToOne(() => Distribution, (distribution) => distribution.piecesPreuve, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'distribution_id' })
  distribution?: Distribution;

  // Association polymorphique générique (inventaire, transfert, distribution)
  @Column({ type: 'varchar', length: 50, nullable: true })
  source_type?: string;

  @Column({ type: 'uuid', nullable: true })
  source_id?: string;

  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  date_capture!: Date;
}
