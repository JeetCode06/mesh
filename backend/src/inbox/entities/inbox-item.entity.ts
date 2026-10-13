import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** One notification in a person's inbox. */
@Entity('inbox_items')
export class InboxItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  user_id!: string;

  /** What happened, e.g. connection_request; the web picks an icon from it. */
  @Column({ type: 'varchar', length: 40 })
  kind!: string;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  body!: string | null;

  /** Path in the web app to open, e.g. /events/<id>. */
  @Column({ type: 'varchar', length: 500, nullable: true })
  link!: string | null;

  @Column({ type: 'timestamp', nullable: true })
  read_at!: Date | null;

  @CreateDateColumn()
  created_at!: Date;
}
