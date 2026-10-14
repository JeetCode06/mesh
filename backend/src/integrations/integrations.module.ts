import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import {
  ClubApiKey,
  ClubWebhook,
  WebhookDelivery,
} from './entities/integrations.entities';
import { Event } from '../events/entities/event.entity';
import { Club } from '../clubs/entities/club.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Registration } from '../registrations/entities/registration.entity';
import { IntegrationsService, WEBHOOK_QUEUE } from './integrations.service';
import { PublicApiService } from './public-api.service';
import { WebhookProcessor } from './webhook.processor';
import { ApiKeyGuard } from './api-key.guard';
import {
  IntegrationsController,
  PublicApiController,
} from './integrations.controller';

/**
 * The public API, club API keys and signed webhooks. Global so any module
 * can tell a club's webhooks that something happened.
 */
@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ClubApiKey,
      ClubWebhook,
      WebhookDelivery,
      Event,
      Club,
      ClubMembership,
      Registration,
    ]),
    BullModule.registerQueue({ name: WEBHOOK_QUEUE }),
  ],
  controllers: [IntegrationsController, PublicApiController],
  providers: [
    IntegrationsService,
    PublicApiService,
    WebhookProcessor,
    ApiKeyGuard,
  ],
  exports: [IntegrationsService],
})
export class IntegrationsModule {}
