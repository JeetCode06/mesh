import { Test, TestingModule } from '@nestjs/testing';
import { EmailService } from './email.service';
import { ConfigService } from '@nestjs/config';
import { MailerService } from '@nestjs-modules/mailer';

describe('EmailService', () => {
  let service: EmailService;
  let mockMailerService: any;
  let mockConfigService: any;

  beforeEach(async () => {
    mockMailerService = {
      sendMail: jest.fn().mockResolvedValue({ response: 'success' }),
    };

    mockConfigService = {
      get: jest.fn((key: string) => {
        const config: any = {
          MAIL_FROM: 'noreply@mesh.college',
        };
        return config[key];
      }),
      getOrThrow: jest.fn((key: string) => {
        const config: any = {
          MAIL_FROM: 'noreply@mesh.college',
        };
        const value = config[key];
        if (!value) throw new Error(`Config key not found: ${key}`);
        return value;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: MailerService,
          useValue: mockMailerService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
      ],
    }).compile();

    service = module.get<EmailService>(EmailService);
  });

  describe('sendVerificationEmail', () => {
    it('should send verification email', async () => {
      const email = 'test@example.com';
      const token = 'verify-token-123';

      await service.sendVerificationEmail(email, token);

      expect(mockMailerService.sendMail).toHaveBeenCalled();
    });
  });

  describe('sendPasswordReset', () => {
    it('should send password reset email', async () => {
      const email = 'test@example.com';
      const token = 'reset-token-123';

      await service.sendPasswordReset(email, token);

      expect(mockMailerService.sendMail).toHaveBeenCalled();
    });
  });

  describe('sendRegistrationConfirmed', () => {
    it('should send registration confirmed', async () => {
      const email = 'test@example.com';

      await service.sendRegistrationConfirmed(email, 'event-1', 'ticket-123');

      expect(mockMailerService.sendMail).toHaveBeenCalled();
    });
  });

  describe('sendWelcome', () => {
    it('should send welcome email', async () => {
      const email = 'test@example.com';
      const context = { name: 'Test User' };

      await service.sendWelcome(email, context);

      expect(mockMailerService.sendMail).toHaveBeenCalled();
    });
  });
});
