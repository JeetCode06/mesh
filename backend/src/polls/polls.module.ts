import { BillingModule } from '../billing/billing.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type { StringValue } from 'ms';
import { PollsService } from './polls.service';
import { PollsController } from './polls.controller';
import { PollsGateway } from './polls.gateway';
import { Poll } from './entities/poll.entity';
import { PollVote } from './entities/poll-vote.entity';
import { Event } from '../events/entities/event.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    BillingModule,
    UsersModule,
    TypeOrmModule.forFeature([
      Poll,
      PollVote,
      Event,
      Registration,
      ClubMembership,
    ]),
    JwtModule.registerAsync({
      imports: [BillingModule, ConfigModule],
      inject: [ConfigService],
      useFactory: (cs: ConfigService) => ({
        secret: cs.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: cs.get<string>('JWT_EXPIRY', '15m') as StringValue,
        },
      }),
    }),
  ],
  controllers: [PollsController],
  providers: [PollsService, PollsGateway],
})
export class PollsModule {}
