import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WebPushService } from './web-push.service';
import { NotificationService } from './notification.service';
import { NotificationsController } from './notifications.controller';
import { PushSubscription } from './entities/push-subscription.entity';
import { NotificationLog } from './entities/notification-log.entity';
import { EmailModule } from '../email/email.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([PushSubscription, NotificationLog]),
    EmailModule,
  ],
  controllers: [NotificationsController],
  providers: [WebPushService, NotificationService],
  exports: [WebPushService, NotificationService],
})
export class NotificationsModule {}
