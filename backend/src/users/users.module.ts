import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { User } from './entities/user.entity';
import { UserInterestCategory } from './entities/user-interest-category.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { Team } from '../teams/entities/team.entity';
import { ClubFollow } from '../clubs/entities/club-follow.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      UserInterestCategory,
      ClubFollow,
      Registration,
      Team,
    ]),
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
