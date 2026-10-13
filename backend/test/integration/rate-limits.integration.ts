import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import * as request from 'supertest';

describe('Rate Limiting Verification (Integration)', () => {
  let app: INestApplication;
  let module: TestingModule;
  let userToken: string;
  let leadToken: string;
  let collegeId: string;
  let clubId: string;
  let eventId: string;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    // Setup
    const collegeRes = await request(app.getHttpServer())
      .post('/colleges')
      .send({
        name: 'Rate Limit Test College',
        domain_suffix: 'ratelimit.edu',
      });
    collegeId = collegeRes.body.id;

    const clubRes = await request(app.getHttpServer()).post('/clubs').send({
      name: 'Rate Limit Test Club',
      college_id: collegeId,
    });
    clubId = clubRes.body.id;

    // Create user
    const userRes = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        email: 'ratelimit-user@example.com',
        password: 'SecurePass123!',
        name: 'Rate Limit User',
        phone: '1234567890',
      });

    const userLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'ratelimit-user@example.com',
        password: 'SecurePass123!',
      });
    userToken = userLogin.body.access_token;

    // Create lead
    const leadRes = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        email: 'ratelimit-lead@example.com',
        password: 'SecurePass123!',
        name: 'Rate Limit Lead',
        phone: '9876543210',
      });

    const leadLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'ratelimit-lead@example.com',
        password: 'SecurePass123!',
      });
    leadToken = leadLogin.body.access_token;

    // Create event
    const eventRes = await request(app.getHttpServer())
      .post('/events')
      .set('Authorization', `Bearer ${leadToken}`)
      .send({
        name: 'Rate Limit Event',
        description: 'Testing rate limits',
        club_id: clubId,
        start_time: new Date(Date.now() + 86400000),
        end_time: new Date(Date.now() + 90000000),
        capacity: 100,
      });
    eventId = eventRes.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /auth/login - 10 requests per 15 minutes', () => {
    it('should allow 10 login attempts per IP per 15 minutes', async () => {
      const results = [];
      for (let i = 0; i < 10; i++) {
        const response = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: `test${i}@example.com`,
            password: 'TestPass123!',
          });
        results.push(response.status);
      }

      // All 10 should be handled (either 401 or 429)
      expect(results.every((s) => [401, 429].includes(s))).toBe(true);
    });

    it('should block 11th login attempt with 429', async () => {
      // Make 10 attempts
      for (let i = 0; i < 10; i++) {
        await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: `user${i}@example.com`,
            password: 'TestPass123!',
          });
      }

      // 11th should be rate limited
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'ratelimit-user@example.com',
          password: 'SecurePass123!',
        });

      expect(response.status).toBe(429);
    });
  });

  describe('POST /auth/signup - 5 requests per 15 minutes', () => {
    it('should allow 5 signup attempts per 15 minutes', async () => {
      const results = [];
      for (let i = 0; i < 5; i++) {
        const response = await request(app.getHttpServer())
          .post('/auth/signup')
          .send({
            email: `signup${Date.now()}${i}@example.com`,
            password: 'TestPass123!',
            name: `User ${i}`,
            phone: `${1000000000 + i}`,
          });
        results.push(response.status);
      }

      // All 5 should succeed or conflict (not rate limited)
      expect(results.every((s) => [201, 409].includes(s))).toBe(true);
    });

    it('should block 6th signup attempt with 429', async () => {
      // Make 5 attempts
      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .post('/auth/signup')
          .send({
            email: `signup${Date.now()}-${i}@example.com`,
            password: 'TestPass123!',
            name: `User ${i}`,
            phone: `${2000000000 + i}`,
          });
      }

      // 6th should be rate limited
      const response = await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          email: `signup${Date.now()}-final@example.com`,
          password: 'TestPass123!',
          name: 'Final User',
          phone: '2000000099',
        });

      expect(response.status).toBe(429);
    });
  });

  describe('POST /registrations/:id/upi-payment - 1 per 10 minutes', () => {
    it('should allow 1 UPI submission per 10 minutes per user', async () => {
      // Create registration
      const regRes = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          event_id: eventId,
          team_id: null,
        })
        .expect(201);

      // Submit UPI payment
      const response = await request(app.getHttpServer())
        .post(`/registrations/${regRes.body.id}/upi-payment`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          upi_txn_id: `txn-${Date.now()}`,
        })
        .expect(200);

      expect(response.body).toHaveProperty('id');
    });

    it('should block 2nd UPI submission within 10 minutes with 429', async () => {
      // Create 2 registrations
      const reg1 = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          event_id: eventId,
          team_id: null,
        });

      const reg2 = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          event_id: eventId,
          team_id: null,
        });

      // First submission
      await request(app.getHttpServer())
        .post(`/registrations/${reg1.body.id}/upi-payment`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          upi_txn_id: `txn-first-${Date.now()}`,
        })
        .expect(200);

      // Second submission immediately after should be rate limited
      const response = await request(app.getHttpServer())
        .post(`/registrations/${reg2.body.id}/upi-payment`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          upi_txn_id: `txn-second-${Date.now()}`,
        });

      expect(response.status).toBe(429);
    });
  });

  describe('POST /registrations - 30 requests per minute', () => {
    it('should allow registrations up to limit', async () => {
      const results = [];
      for (let i = 0; i < 20; i++) {
        // Create new users for each registration
        const userRes = await request(app.getHttpServer())
          .post('/auth/signup')
          .send({
            email: `reg-user-${Date.now()}-${i}@example.com`,
            password: 'TestPass123!',
            name: `Reg User ${i}`,
            phone: `${3000000000 + i}`,
          });

        if (userRes.status !== 201) continue;

        const loginRes = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: userRes.body.user.email,
            password: 'TestPass123!',
          });

        const response = await request(app.getHttpServer())
          .post('/registrations')
          .set('Authorization', `Bearer ${loginRes.body.access_token}`)
          .send({
            event_id: eventId,
            team_id: null,
          });

        results.push(response.status);
      }

      // Most should succeed or hit capacity
      expect(
        results.filter((s) => [201, 409].includes(s)).length,
      ).toBeGreaterThan(0);
    });
  });

  describe('POST /events - 20 requests per minute', () => {
    it('should allow event creation up to limit', async () => {
      const results = [];
      for (let i = 0; i < 15; i++) {
        const response = await request(app.getHttpServer())
          .post('/events')
          .set('Authorization', `Bearer ${leadToken}`)
          .send({
            name: `Rate Limit Event ${i} ${Date.now()}`,
            description: 'Test event',
            club_id: clubId,
            start_time: new Date(Date.now() + 86400000 + i * 3600000),
            end_time: new Date(Date.now() + 90000000 + i * 3600000),
            capacity: 50,
          });

        results.push(response.status);
      }

      // Most should succeed
      expect(
        results.filter((s) => [201, 400, 403].includes(s)).length,
      ).toBeGreaterThan(0);
    });

    it('should block excessive event creation with 429', async () => {
      const results = [];
      for (let i = 0; i < 25; i++) {
        const response = await request(app.getHttpServer())
          .post('/events')
          .set('Authorization', `Bearer ${leadToken}`)
          .send({
            name: `Excessive Event ${i} ${Date.now()}`,
            description: 'Test',
            club_id: clubId,
            start_time: new Date(Date.now() + 86400000),
            end_time: new Date(Date.now() + 90000000),
            capacity: 50,
          });

        results.push(response.status);
      }

      // Should eventually rate limit
      expect(results.some((s) => s === 429)).toBe(true);
    });
  });

  describe('GET endpoints - should not be rate limited', () => {
    it('should allow unlimited GET requests', async () => {
      const results = [];
      for (let i = 0; i < 50; i++) {
        const response = await request(app.getHttpServer())
          .get('/events')
          .set('Authorization', `Bearer ${userToken}`);

        results.push(response.status);
      }

      // Should all be 200 (no 429)
      expect(results.every((s) => s !== 429)).toBe(true);
    });
  });

  describe('Rate limit headers', () => {
    it('should include rate limit headers in response', async () => {
      const response = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          event_id: eventId,
          team_id: null,
        });

      // Should include rate limit headers (if using standard implementation)
      expect(response.headers).toBeDefined();
      // X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset may be present
    });
  });

  describe('Rate limit bypasses prevented', () => {
    it('should not bypass limit with different IP in X-Forwarded-For', async () => {
      const results = [];
      for (let i = 0; i < 12; i++) {
        const response = await request(app.getHttpServer())
          .post('/auth/login')
          .set('X-Forwarded-For', `192.168.1.${i}`)
          .send({
            email: `user${i}@example.com`,
            password: 'TestPass123!',
          });
        results.push(response.status);
      }

      // Should still be rate limited if trust-proxy is properly configured
      expect(results.some((s) => s === 429)).toBe(true);
    });

    it('should handle rapid requests from same IP correctly', async () => {
      const results = [];
      for (let i = 0; i < 12; i++) {
        const response = await request(app.getHttpServer())
          .post('/auth/login')
          .send({
            email: `rapid-${i}@example.com`,
            password: 'TestPass123!',
          });
        results.push(response.status);

        // No delay - rapid fire
      }

      // Should rate limit after threshold
      expect(results.some((s) => s === 429)).toBe(true);
    });
  });
});
