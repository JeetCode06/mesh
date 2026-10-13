import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
} from 'typeorm';

export enum ActivityCategory {
  INSTITUTE = 'INSTITUTE',
  DEPARTMENT = 'DEPARTMENT',
}

@Entity('activity_point_rules')
export class ActivityPointRule {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true })
  activity_type!: string;

  @Column()
  label!: string;

  @Column({ type: 'enum', enum: ActivityCategory })
  category!: ActivityCategory;

  @Column({ type: 'int' })
  points!: number;

  @Column({ type: 'int', nullable: true })
  max_points!: number | null;

  @Column({ nullable: true, type: 'varchar' })
  description!: string | null;

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;

  // soft delete so approved disputes referencing deleted rules
  // still have access to the rule data for point calculations.
  @DeleteDateColumn({ nullable: true })
  deleted_at!: Date | null;
}
