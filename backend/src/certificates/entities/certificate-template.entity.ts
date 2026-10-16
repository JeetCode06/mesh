import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToOne,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Event } from '../../events/entities/event.entity';
import { User } from '../../users/entities/user.entity';

export interface CertificateField {
  variable: string; // e.g. 'student_name', 'roll_number', 'event_title'
  x: number; // pixels from left edge of template
  y: number; // pixels from top edge of template
  fontSize: number; // pt
  color?: string; // hex string, default '#000000'
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  font?: string; // a key from certificate-fonts.ts; default Helvetica
  width?: number; // text box width in px — required for center/right align
}

// Variables the system can resolve at generation time:
//   student_name   → user.name
//   roll_number    → user.roll_number
//   event_title    → event.title
//   event_date     → event.start_time (formatted)
//   college_name   → user.college.name
//   club_name      → event.club.name
//   certificate_id → auto-generated unique ID
//   year           → year of event

@Entity('certificate_templates')
export class CertificateTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @OneToOne(() => Event, { onDelete: 'CASCADE' })
  @JoinColumn()
  event: Event;

  @Column()
  template_image_url: string;

  // Stored in pixels — used to size the PDF page and map field coordinates
  @Column({ type: 'int' })
  template_width: number;

  @Column({ type: 'int' })
  template_height: number;

  // The fields the lead configured — only these variables appear on the certificate
  @Column({ type: 'jsonb' })
  fields: CertificateField[];

  @ManyToOne(() => User)
  @JoinColumn()
  created_by: User;

  @CreateDateColumn()
  created_at: Date;

  @UpdateDateColumn()
  updated_at: Date;
}
