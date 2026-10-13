import { Module } from '@nestjs/common';
import { MailerModule } from '@nestjs-modules/mailer';
import { HandlebarsAdapter } from '@nestjs-modules/mailer/dist/adapters/handlebars.adapter';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { join } from 'path';
import { EmailService } from './email.service';

@Module({
  imports: [
    MailerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (cs: ConfigService) => ({
        transport: {
          host: cs.get<string>('MAIL_HOST'),
          port: cs.get<number>('MAIL_PORT'),
          secure: false,
          auth: {
            user: cs.get<string>('MAIL_USER'),
            pass: cs.get<string>('MAIL_PASS'),
          },
        },
        defaults: {
          from: cs.get<string>('MAIL_FROM') ?? 'noreply@meshapp.in',
        },
        template: {
          dir: join(__dirname, 'templates'),
          adapter: new HandlebarsAdapter(),
          options: {
            strict: true,
            context: {
              appUrl: cs.getOrThrow<string>('APP_URL'),
              year: new Date().getFullYear(),
            },
          },
        },
      }),
    }),
  ],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
