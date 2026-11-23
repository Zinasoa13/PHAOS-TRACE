import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  OneToMany,
  OneToOne,
  Index,
} from 'typeorm';
import { OrganizationType } from '../../../common/enums';
import { CompanyProfile } from './company-profile.entity';
import { MinistryProfile } from './ministry-profile.entity';
import { DonorProfile } from './donor-profile.entity';
import { User } from '../../identity/users/entities/user.entity';
import { Subscription } from '../../subscriptions/entities/subscription.entity';

@Entity('organizations')
export class Organization {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 150, unique: true })
  name: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50, unique: true })
  code: string;

  @Index()
  @Column({ type: 'enum', enum: OrganizationType })
  type: OrganizationType;

  @Column({ type: 'varchar', length: 255, nullable: true })
  email?: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  phone?: string;

  @Column({ type: 'text', nullable: true })
  address?: string;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @OneToMany(() => User, (user) => user.organization)
  users: User[];

  @OneToMany(() => Subscription, (sub) => sub.organization)
  subscriptions: Subscription[];

  @OneToOne(() => CompanyProfile, (profile) => profile.organization, { cascade: true })
  companyProfile?: CompanyProfile;

  @OneToOne(() => MinistryProfile, (profile) => profile.organization, { cascade: true })
  ministryProfile?: MinistryProfile;

  @OneToOne(() => DonorProfile, (profile) => profile.organization, { cascade: true })
  donorProfile?: DonorProfile;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt?: Date;
}
