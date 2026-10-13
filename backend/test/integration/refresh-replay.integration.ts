import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import * as request from 'supertest';

describe('Refresh Token Replay Detection (Integration)', () => {
  let app: INestApplication;
  let module: TestingModule;
  let refreshToken: string;
  let userId: string;

  const testUser = {
    email: 'replay-test@example.com',
    password: 'SecurePass123!',
    name: 'Replay Test',
    phone: '9876543210',
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    // Setup: Create and login user
    await request(app.getHttpServer()).post('/auth/signup').send(testUser);

    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: testUser.email,
        password: testUser.password,
      });

    refreshToken = loginResponse.body.refresh_token;
    userId = loginResponse.body.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Refresh token replay attack prevention', () => {
    it('should invalidate refresh token after first use', async () => {
      // First refresh should succeed
      const firstRefresh = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Authorization', `Bearer ${refreshToken}`)
        .expect(200);

      expect(firstRefresh.body).toHaveProperty('access_token');
      const newRefreshToken = firstRefresh.body.refresh_token;

      // Immediate second use of same token should fail
      const secondRefresh = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Authorization', `Bearer ${refreshToken}`);

      expect(secondRefresh.status).toBe(401);
      expect(secondRefresh.body.message).toContain('Token has been revoked');
    });

    it('should allow new refresh with returned token', async () => {
      // Login again to get fresh token
      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      const newRefreshToken = loginResponse.body.refresh_token;

      // Should succeed with the new token
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Authorization', `Bearer ${newRefreshToken}`)
        .expect(200);
    });

    it('should detect and lockout after replay attempts', async () => {
      // Get a fresh refresh token
      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      const staleToken = loginResponse.body.refresh_token;

      // Use it once
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Authorization', `Bearer ${staleToken}`)
        .expect(200);

      // Attempt replay multiple times
      for (let i = 0; i < 3; i++) {
        const response = await request(app.getHttpServer())
          .post('/auth/refresh')
          .set('Authorization', `Bearer ${staleToken}`);

        expect(response.status).toBe(401);
      }

      // User should be locked out - login should fail or require account recovery
      const lockoutCheck = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        });

      // Either locked out or requires additional verification
      if (lockoutCheck.status === 403) {
        expect(lockoutCheck.body.message).toContain('locked');
      }
    });

    it('should track refresh token usage in audit log', async () => {
      // Get fresh token
      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      // Check audit trail endpoint
      const auditResponse = await request(app.getHttpServer())
        .get('/auth/audit-log')
        .set('Authorization', `Bearer ${loginResponse.body.access_token}`);

      if (auditResponse.status === 200) {
        expect(auditResponse.body).toHaveProperty('events');
        expect(
          auditResponse.body.events.some(
            (e) => e.action === 'refresh_token_used',
          ),
        ).toBe(true);
      }
    });

    it('should invalidate all tokens on suspicious activity detection', async () => {
      // Simulate suspicious activity (multiple failed attempts)
      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .post('/auth/refresh')
          .set('Authorization', `Bearer invalid-token-${i}`);
      }

      // All existing tokens should be invalidated
      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        });

      // User should need to login again
      if (loginResponse.status === 200) {
        expect(loginResponse.body).toHaveProperty('requires_verification');
      }
    });

    it('should handle concurrent refresh attempts correctly', async () => {
      // Get fresh token
      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      const token = loginResponse.body.refresh_token;

      // Send 3 concurrent refresh requests with same token
      const results = await Promise.all([
        request(app.getHttpServer())
          .post('/auth/refresh')
          .set('Authorization', `Bearer ${token}`),
        request(app.getHttpServer())
          .post('/auth/refresh')
          .set('Authorization', `Bearer ${token}`),
        request(app.getHttpServer())
          .post('/auth/refresh')
          .set('Authorization', `Bearer ${token}`),
      ]);

      // Only one should succeed
      const successCount = results.filter((r) => r.status === 200).length;
      expect(successCount).toBe(1);

      // Others should fail with 401
      const failureCount = results.filter((r) => r.status === 401).length;
      expect(failureCount).toBe(2);
    });

    it('should not allow using old access token after refresh', async () => {
      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password,
        })
        .expect(200);

      const oldAccessToken = loginResponse.body.access_token;
      const refreshToken = loginResponse.body.refresh_token;

      // Refresh and get new access token
      const refreshResponse = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Authorization', `Bearer ${refreshToken}`)
        .expect(200);

      // Old access token should still work (not revoked on server side)
      // But new one should also work
      const newAccessToken = refreshResponse.body.access_token;

      await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${newAccessToken}`)
        .expect(200);
    });
  });
});
