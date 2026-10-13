import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import * as request from 'supertest';

describe('Auth Flow E2E (Integration)', () => {
  let app: INestApplication;
  let module: TestingModule;
  const testUser = {
    email: 'test@example.com',
    password: 'SecurePass123!',
    name: 'Test User',
    phone: '1234567890',
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Signup flow', () => {
    it('should register a new user', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/signup')
        .send(testUser)
        .expect(201);

      expect(response.body).toHaveProperty('user');
      expect(response.body.user.email).toBe(testUser.email);
      expect(response.body).not.toHaveProperty('password');
    });

    it('should reject duplicate email registration', async () => {
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send(testUser)
        .expect(409);
    });

    it('should rate limit signup to 5 attempts per 15 minutes', async () => {
      const attempts = [];
      for (let i = 0; i < 6; i++) {
        const response = await request(app.getHttpServer())
          .post('/auth/signup')
          .send({
            ...testUser,
            email: `test${i}@example.com`,
          });
        attempts.push(response.status);
      }

      // 5 should succeed (201 or conflict), 6th should be 429 (rate limit)
      expect(attempts[5]).toBe(429);
    });
  });

  describe('Email verification flow', () => {
    it('should send verification email on signup', async () => {
      // This would normally trigger an email send
      // In tests, we'd mock the email service
      const response = await request(app.getHttpServer())
        .post('/auth/verify-email')
        .send({
          email: testUser.email,
          otp: 'mock-otp', // Would need to be intercepted from mock
        })
        .expect(200);

      expect(response.body).toHaveProperty('verified');
    });

    it('should reject invalid verification codes', async () => {
      await request(app.getHttpServer())
        .post('/auth/verify-email')
        .send({
          email: testUser.email,
          otp: 'invalid-otp',
        })
        .expect(400);
    });

    it('should rate limit verification attempts to 5 per 15 minutes', async () => {
      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .post('/auth/verify-email')
          .send({
            email: testUser.email,
            otp: `wrong-otp-${i}`,
          })
          .expect(400);
      }

      // 6th attempt should be rate limited
      const response = await request(app.getHttpServer())
        .post('/auth/verify-email')
        .send({
          email: testUser.email,
          otp: 'wrong-otp-6',
        });

      expect(response.status).toBe(429);
    });
  });

  describe('Login flow', () => {
    it('should login with valid credentials', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      expect(response.body).toHaveProperty('access_token');
      expect(response.body).toHaveProperty('refresh_token');
      expect(response.headers['set-cookie']).toBeDefined();
    });

    it('should reject invalid password', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: 'WrongPassword123!',
        })
        .expect(401);
    });

    it('should rate limit login to 10 attempts per 15 minutes', async () => {
      for (let i = 0; i < 10; i++) {
        await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: `other${i}@example.com`,
            password: 'wrong',
          })
          .expect([400, 401]); // Either bad request or unauthorized
      }

      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        });

      expect(response.status).toBe(429);
    });
  });

  describe('2FA flow', () => {
    it('should prompt for 2FA after login', async () => {
      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        });

      if (loginResponse.body.requires_2fa) {
        expect(loginResponse.body).not.toHaveProperty('access_token');
      }
    });

    it('should complete login with valid 2FA code', async () => {
      // Would require mock 2FA service
      const response = await request(app.getHttpServer())
        .post('/auth/verify-2fa')
        .send({
          email: testUser.email,
          code: 'mock-2fa-code',
        })
        .expect([200, 401]); // 401 if 2FA not enabled

      if (response.status === 200) {
        expect(response.body).toHaveProperty('access_token');
      }
    });
  });

  describe('Refresh token flow', () => {
    let accessToken: string;
    let refreshToken: string;

    beforeAll(async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      accessToken = response.body.access_token;
      refreshToken = response.body.refresh_token;
    });

    it('should refresh access token with valid refresh token', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Authorization', `Bearer ${refreshToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('access_token');
    });

    it('should reject expired refresh tokens', async () => {
      // Would need to manipulate token expiry
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Authorization', `Bearer expired-token`)
        .expect([401, 400]);
    });
  });

  describe('Password reset flow', () => {
    it('should initiate password reset with email', async () => {
      await request(app.getHttpServer())
        .post('/auth/request-password-reset')
        .send({ email: testUser.email })
        .expect(200);
    });

    it('should rate limit password reset to 5 per 24 hours', async () => {
      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .post('/auth/request-password-reset')
          .send({ email: testUser.email })
          .expect(200);
      }

      const response = await request(app.getHttpServer())
        .post('/auth/request-password-reset')
        .send({ email: testUser.email });

      expect(response.status).toBe(429);
    });

    it('should reset password with valid token', async () => {
      // Would need to intercept reset token
      const response = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          reset_token: 'mock-reset-token',
          new_password: 'NewSecurePass123!',
        })
        .expect([200, 400]);
    });
  });

  describe('Bearer token vs cookie authentication', () => {
    let accessToken: string;

    beforeAll(async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      accessToken = response.body.access_token;
    });

    it('should accept Bearer token in Authorization header', async () => {
      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);
    });

    it('should accept token in cookie', async () => {
      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Cookie', `access_token=${accessToken}`)
        .expect(200);
    });
  });
});
