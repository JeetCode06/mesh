import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
} from 'typeorm';
import { Registration } from '../../registrations/entities/registration.entity';

@Entity('certificates')
export class Certificate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Registration, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'registration_id' })
  registration: Registration;

  @Column()
  registration_id: string;

  @Column()
  certificate_url: string;

  // Printed on the certificate; anyone can check it at /verify.
  @Column({ type: 'varchar', length: 32, nullable: true, unique: true })
  verification_code: string | null;

  @Column({ default: false })
  revoked: boolean;

  @CreateDateColumn()
  issued_at: Date;
}
