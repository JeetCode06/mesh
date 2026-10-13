import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { SeedService } from './seed.service';
import { SeedController } from './seed.controller';
import { User } from '../users/entities/user.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Category } from '../categories/entities/category.entity';
import { Event } from '../events/entities/event.entity';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([User, Club, ClubMembership, Category, Event]),
  ],
  controllers: [SeedController],
  providers: [SeedService],
})
export class SeedModule {}
