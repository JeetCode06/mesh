import { RedisModule } from './redis/redis.module';
import { BullModule } from '@nestjs/bullmq';
import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { LoggerModule } from 'nestjs-pino';
import * as bodyParser from 'body-parser';
import { randomUUID } from 'crypto';
import type { IncomingMessage } from 'http';
import type { ServerResponse } from 'http';

import { AppController } from './app.controller';

import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { EventsModule } from './events/events.module';
import { ClubsModule } from './clubs/clubs.module';
import { RegistrationsModule } from './registrations/registrations.module';
import { PaymentsModule } from './payments/payments.module';
import { CollegesModule } from './colleges/colleges.module';
import { CategoriesModule } from './categories/categories.module';
import { TransactionsModule } from './transactions/transactions.module';
import { ScanModule } from './scan/scan.module';
import { UploadModule } from './upload/upload.module';
import { EmailModule } from './email/email.module';
import { NotificationsModule } from './notifications/notifications.module';
import { FeedbackModule } from './feedback/feedback.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { TeamsModule } from './teams/teams.module';
import { CertificatesModule } from './certificates/certificates.module';
import { AdminModule } from './admin/admin.module';
import { SeedModule } from './seed/seed.module';
import { WaitlistModule } from './waitlist/waitlist.module';
import { HealthModule } from './health/health.module';
import { FirebaseModule } from './firebase/firebase.module';
import { RawBodyMiddleware } from './common/middleware/raw-body.middleware';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware';
import { AppVersionMiddleware } from './common/middleware/app-version.middleware';
import { FacultyAdvisorModule } from './faculty-advisor/faculty-advisor.module';
import { ActivityPointsModule } from './activity-points/activity-points.module';
import { AuditModule } from './audit/audit.module';
import { PlatformModule } from './platform/platform.module';
import { BillingModule } from './billing/billing.module';
import { SystemConfigModule } from './system-config/system-config.module';
import { RemindersModule } from './reminders/reminders.module';
import { RecruitmentModule } from './recruitment/recruitment.module';
import { PhotosModule } from './photos/photos.module';
import { SeriesModule } from './series/series.module';
import { GuestsModule } from './guests/guests.module';
import { SlowQuerySubscriber } from './common/subscribers/slow-query.subscriber';
import { VolunteersModule } from './volunteers/volunteers.module';
import { PollsModule } from './polls/polls.module';
import { QueueMonitorModule } from './queue/queue-monitor.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { CollegeConfigModule } from './college-config/college-config.module';

const appModules: any[] = [
  ConfigModule.forRoot({ isGlobal: true }),

  LoggerModule.forRootAsync({
    imports: [ConfigModule],
    inject: [ConfigService],
    useFactory: (configService: ConfigService) => {
      const isProduction =
        configService.get<string>('NODE_ENV') === 'production';
      return {
        pinoHttp: {
          level: isProduction ? 'info' : 'debug',
          genReqId: (req: IncomingMessage, res: ServerResponse) => {
            const incoming = req.headers['x-request-id'];
            const id: string =
              (Array.isArray(incoming) ? incoming[0] : incoming) ??
              randomUUID();
            res.setHeader('X-Request-ID', id);
            return id;
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers["x-seed-secret"]',
              'req.headers.cookie',
            ],
            censor: '[REDACTED]',
          },
          serializers: {
            req(req: { id: string; method: string; url: string }) {
              return { id: req.id, method: req.method, url: req.url };
            },
            res(res: { statusCode: number }) {
              return { statusCode: res.statusCode };
            },
          },
          transport: isProduction
            ? undefined
            : {
                target: 'pino-pretty',
                options: {
                  colorize: true,
                  singleLine: true,
                  translateTime: 'HH:MM:ss.l',
                  ignore: 'pid,hostname',
                },
              },
        },
      };
    },
  }),

  // 0.6: DB connection pool tuning
  TypeOrmModule.forRootAsync({
    imports: [ConfigModule],
    inject: [ConfigService],
    useFactory: (configService: ConfigService) => ({
      type: 'postgres',
      host: configService.get<string>('DB_HOST'),
      port: configService.get<number>('DB_PORT'),
      username: configService.get<string>('DB_USERNAME'),
      password: configService.get<string>('DB_PASSWORD'),
      database: configService.get<string>('DB_NAME'),
      autoLoadEntities: true,
      synchronize: false,
      maxQueryExecutionTime: 200,
      // 0.6: pool settings — tune based on expected concurrency
      extra: {
        max: 20, // max connections in pool
        min: 5, // keep 5 idle connections warm
        idleTimeoutMillis: 30000, // close idle connections after 30s
        connectionTimeoutMillis: 5000, // fail fast if pool exhausted
      },
    }),
  }),

  ThrottlerModule.forRoot([{ ttl: 60_000, limit: 20 }]),

  ScheduleModule.forRoot(),

  BullModule.forRootAsync({
    imports: [ConfigModule],
    inject: [ConfigService],
    useFactory: (configService: ConfigService) => ({
      connection: {
        host: configService.get<string>('REDIS_HOST', 'localhost'),
        port: configService.get<number>('REDIS_PORT', 6379),
      },
    }),
  }),
  CollegeConfigModule,
  FirebaseModule,
  UsersModule,
  AuthModule,
  EventsModule,
  ClubsModule,
  RegistrationsModule,
  PaymentsModule,
  CollegesModule,
  CategoriesModule,
  TransactionsModule,
  ScanModule,
  UploadModule,
  EmailModule,
  NotificationsModule,
  FeedbackModule,
  AnnouncementsModule,
  TeamsModule,
  CertificatesModule,
  AdminModule,
  WaitlistModule,
  HealthModule,
  RedisModule,
  FacultyAdvisorModule,
  ActivityPointsModule,
  AuditModule,
  PlatformModule,
  BillingModule,
  SystemConfigModule,
  RemindersModule,
  RecruitmentModule,
  PhotosModule,
  SeriesModule,
  GuestsModule,
  VolunteersModule,
  PollsModule,
  QueueMonitorModule, // 0.1: dead letter queue monitoring
  SchedulerModule, // no-show transition, pending-payment expiry, drift sanity check
];

if (process.env.NODE_ENV !== 'production') {
  appModules.push(SeedModule);
}

@Module({
  imports: appModules,
  controllers: [AppController],
  providers: [SlowQuerySubscriber],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(CorrelationIdMiddleware)
      .forRoutes({ path: '*path', method: RequestMethod.ALL });

    // 0.3: app version enforcement — skip webhooks and admin routes
    consumer
      .apply(AppVersionMiddleware)
      .exclude(
        { path: 'payments/webhook', method: RequestMethod.POST },
        { path: 'admin/billing/webhook', method: RequestMethod.POST },
        { path: 'admin/(.*)', method: RequestMethod.ALL },
      )
      .forRoutes({ path: '*path', method: RequestMethod.ALL });

    consumer
      .apply(RawBodyMiddleware)
      .forRoutes(
        { path: 'payments/webhook', method: RequestMethod.POST },
        { path: 'admin/billing/webhook', method: RequestMethod.POST },
      );

    consumer
      .apply(
        bodyParser.json({
          verify: (req: any) => {
            if (req._rawBodyParsed) throw new Error('skip');
          },
        }),
      )
      .exclude(
        { path: 'payments/webhook', method: RequestMethod.POST },
        { path: 'admin/billing/webhook', method: RequestMethod.POST },
      )
      .forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
