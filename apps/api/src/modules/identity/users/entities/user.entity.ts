import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import {
  AgentType,
  StatutValidationCompte,
} from '../../../../common/enums';
import { Role } from '../../roles/entities/role.entity';
import { Organization } from '../../../organizations/entities/organization.entity';
import { UserSession } from '../../sessions/entities/user-session.entity';
import { AuditLog } from '../../../audit/entities/audit-log.entity';
import { Abonnement } from '../../../abonnements/entities/abonnement.entity';

export enum RoleUtilisateur {
  SUPER_ADMIN = 'SUPER_ADMIN',
  COMPANY_MANAGER = 'COMPANY_MANAGER',
  STOCK_MANAGER = 'STOCK_MANAGER',
  FIELD_AGENT = 'FIELD_AGENT',
  AGENT_TERRAIN = 'AGENT_TERRAIN',
  REVENDEUR = 'REVENDEUR',
  MINISTRY = 'MINISTRY',
  DONOR = 'DONOR',
}

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50, unique: true })
  username!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 255, unique: true })
  email!: string;

  @Column({ type: 'varchar', length: 255 })
  passwordHash!: string;

  @Column({ type: 'varchar', length: 100 })
  firstName!: string;

  @Column({ type: 'varchar', length: 100 })
  lastName!: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phoneNumber?: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 30, unique: true, nullable: true })
  telephone?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  code_pin_hash?: string | null;

  /** Adresse du responsable (le siège social de l'entreprise lors d'une création couplée). */
  @Column({ type: 'text', nullable: true })
  address?: string;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'sub_role' })
  subRole?: string;

  @Index('IDX_users_dolibarr_tiers_id')
  @Column({ type: 'varchar', length: 100, nullable: true, name: 'dolibarr_tiers_id' })
  dolibarrTiersId?: string | null;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ type: 'boolean', default: false })
  isSuspended!: boolean;

  @Column({ type: 'enum', enum: AgentType, nullable: true })
  agentType?: AgentType;

  @Index()
  @Column({ type: 'uuid' })
  roleId!: string;

  @ManyToOne(() => Role, (role) => role.users, { eager: false })
  @JoinColumn({ name: 'roleId' })
  role!: Role;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  organizationId?: string;

  @ManyToOne(() => Organization, (org) => org.users, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'organizationId' })
  organization?: Organization;

  @OneToOne(() => Abonnement, (abonnement) => abonnement.utilisateur, {
    nullable: true,
  })
  abonnement?: Abonnement;

  @OneToMany(() => UserSession, (session) => session.user)
  sessions!: UserSession[];

  @OneToMany(() => AuditLog, (audit) => audit.user)
  auditLogs!: AuditLog[];

  @Column({ type: 'timestamptz', nullable: true })
  lastLoginAt?: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt?: Date;

  // ─── Champs calculés (non persistés) pour les comptes institutionnels ──
  /** Projets portés par l'organisation du compte Ministère/Bailleur. */
  projet_ids?: string[];

  /** Union des régions des projets sélectionnés. */
  regions?: string[];

  /** Statut de validation Superadmin du compte institutionnel. */
  statut_validation?: StatutValidationCompte;

  /** Superadmin ayant validé ou rejeté le compte. */
  valide_par?: string | null;

  /** Date ISO de la dernière décision de validation. */
  date_validation?: string | null;

  /** Motif renseigné en cas de rejet. */
  motif_rejet?: string | null;

  // Accesseurs français (compatibilité diagramme de classe et Tâche 1.1)
  get nom(): string {
    return this.lastName;
  }
  set nom(value: string) {
    this.lastName = value;
  }

  get contact(): string | undefined {
    return this.phoneNumber;
  }
  set contact(value: string | undefined) {
    this.phoneNumber = value;
  }

  get adresse(): string | undefined {
    return this.address;
  }
  set adresse(value: string | undefined) {
    this.address = value;
  }

  get id_entreprise(): string | undefined {
    return this.organizationId;
  }
  set id_entreprise(value: string | undefined) {
    this.organizationId = value;
  }

  get nom_entreprise(): string | undefined {
    return this.organization?.name;
  }

  get nom_utilisateur(): string {
    return this.username;
  }
  set nom_utilisateur(value: string) {
    this.username = value;
  }

  get mot_de_passe_hash(): string {
    return this.passwordHash;
  }
  set mot_de_passe_hash(value: string) {
    this.passwordHash = value;
  }

  get sous_role(): string | undefined {
    return this.subRole;
  }
  set sous_role(value: string | undefined) {
    this.subRole = value;
  }

  get dolibarr_tiers_id(): string | null | undefined {
    return this.dolibarrTiersId;
  }
  set dolibarr_tiers_id(value: string | null | undefined) {
    this.dolibarrTiersId = value;
  }

  get est_actif(): boolean {
    return this.isActive;
  }
  set est_actif(value: boolean) {
    this.isActive = value;
  }

  get date_creation(): Date {
    return this.createdAt;
  }
  set date_creation(value: Date) {
    this.createdAt = value;
  }
}

export { User as Utilisateur };