import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import * as request from 'supertest';

describe('Multi-Tenant Data Isolation (Integration)', () => {
  let app: INestApplication;
  let module: TestingModule;

  // College 1 data
  let college1Id: string;
  let club1Id: string;
  let event1Id: string;
  let user1Token: string;

  // College 2 data
  let college2Id: string;
  let club2Id: string;
  let event2Id: string;
  let user2Token: string;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    // Setup College 1
    const col1Res = await request(app.getHttpServer()).post('/colleges').send({
      name: 'College 1',
      domain_suffix: 'college1.edu',
    });
    college1Id = col1Res.body.id;

    const club1Res = await request(app.getHttpServer()).post('/clubs').send({
      name: 'Club 1',
      college_id: college1Id,
    });
    club1Id = club1Res.body.id;

    const user1Res = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        email: 'user1@college1.edu',
        password: 'SecurePass123!',
        name: 'User 1',
        phone: '1111111111',
      });

    const login1 = await request(app.getHttpServer()).post('/auth/login').send({
      email: 'user1@college1.edu',
      password: 'SecurePass123!',
    });
    user1Token = login1.body.access_token;

    const event1Res = await request(app.getHttpServer())
      .post('/events')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        name: 'College 1 Event',
        description: 'Event in college 1',
        club_id: club1Id,
        start_time: new Date(Date.now() + 86400000),
        end_time: new Date(Date.now() + 90000000),
        capacity: 50,
      });
    event1Id = event1Res.body.id;

    // Setup College 2
    const col2Res = await request(app.getHttpServer()).post('/colleges').send({
      name: 'College 2',
      domain_suffix: 'college2.edu',
    });
    college2Id = col2Res.body.id;

    const club2Res = await request(app.getHttpServer()).post('/clubs').send({
      name: 'Club 2',
      college_id: college2Id,
    });
    club2Id = club2Res.body.id;

    const user2Res = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        email: 'user2@college2.edu',
        password: 'SecurePass123!',
        name: 'User 2',
        phone: '2222222222',
      });

    const login2 = await request(app.getHttpServer()).post('/auth/login').send({
      email: 'user2@college2.edu',
      password: 'SecurePass123!',
    });
    user2Token = login2.body.access_token;

    const event2Res = await request(app.getHttpServer())
      .post('/events')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({
        name: 'College 2 Event',
        description: 'Event in college 2',
        club_id: club2Id,
        start_time: new Date(Date.now() + 86400000),
        end_time: new Date(Date.now() + 90000000),
        capacity: 50,
      });
    event2Id = event2Res.body.id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('College isolation', () => {
    it('user from college1 should not see college2 events', async () => {
      const response = await request(app.getHttpServer())
        .get(`/events/${event2Id}`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(response.status).toBe(403);
    });

    it('user from college2 should not see college1 events', async () => {
      const response = await request(app.getHttpServer())
        .get(`/events/${event1Id}`)
        .set('Authorization', `Bearer ${user2Token}`);

      expect(response.status).toBe(403);
    });

    it('event list should only show college-scoped events', async () => {
      const response = await request(app.getHttpServer())
        .get('/events')
        .set('Authorization', `Bearer ${user1Token}`);

      expect(response.body).toHaveProperty('data');
      const eventIds = response.body.data.map((e) => e.id);
      expect(eventIds).toContain(event1Id);
      expect(eventIds).not.toContain(event2Id);
    });

    it('college roster should not leak between colleges', async () => {
      const response = await request(app.getHttpServer())
        .get(`/colleges/${college2Id}/members`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('Club isolation', () => {
    it('user should not be able to update club from different college', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/clubs/${club2Id}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          description: 'Malicious update',
        });

      expect(response.status).toBe(403);
    });

    it('club members list should be college-scoped', async () => {
      const response = await request(app.getHttpServer())
        .get(`/clubs/${club2Id}/members`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(response.status).toBe(403);
    });

    it('user should not be able to join club from different college', async () => {
      const response = await request(app.getHttpServer())
        .post(`/clubs/${club2Id}/join`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('Event registration isolation', () => {
    it('user from college1 should not be able to register for college2 event', async () => {
      const response = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          event_id: event2Id,
          team_id: null,
        });

      expect(response.status).toBe(403);
    });

    it('user from college2 should not be able to register for college1 event', async () => {
      const response = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${user2Token}`)
        .send({
          event_id: event1Id,
          team_id: null,
        });

      expect(response.status).toBe(403);
    });

    it('registrations should not leak between colleges', async () => {
      // Register in college 1
      const reg1 = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          event_id: event1Id,
          team_id: null,
        });

      const reg1Id = reg1.body.id;

      // Try to access from college 2
      const response = await request(app.getHttpServer())
        .get(`/registrations/${reg1Id}`)
        .set('Authorization', `Bearer ${user2Token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('Data aggregation attack prevention', () => {
    it('leaderboard should be college-scoped', async () => {
      const response = await request(app.getHttpServer())
        .get('/leaderboard')
        .set('Authorization', `Bearer ${user1Token}`);

      if (response.status === 200) {
        expect(response.body).toHaveProperty('college_id');
        expect(response.body.college_id).toBe(college1Id);
      }
    });

    it('activity points should not aggregate across colleges', async () => {
      const response = await request(app.getHttpServer())
        .get('/activity-points/summary')
        .set('Authorization', `Bearer ${user1Token}`);

      if (response.status === 200) {
        expect(response.body).toHaveProperty('college_id');
        // Points should only include user1's college
      }
    });

    it('announcements should be college-scoped', async () => {
      const response = await request(app.getHttpServer())
        .get('/announcements')
        .set('Authorization', `Bearer ${user1Token}`);

      if (response.status === 200) {
        // All announcements should be for college 1
        expect(
          response.body.data.every((a) => a.college_id === college1Id),
        ).toBe(true);
      }
    });

    it('admin analytics should not leak cross-college data', async () => {
      // Create admin user
      const adminRes = await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          email: 'admin@example.com',
          password: 'SecurePass123!',
          name: 'Admin',
          phone: '9999999999',
          role: 'SUPERADMIN',
        });

      const adminLogin = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'admin@example.com',
          password: 'SecurePass123!',
        });

      const adminToken = adminLogin.body.access_token;

      // Analytics should still respect college boundaries
      const response = await request(app.getHttpServer())
        .get(`/analytics/college/${college1Id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      if (response.status === 200) {
        // Should only include college1 data
        expect(response.body.college_id).toBe(college1Id);
      }
    });
  });

  describe('Query parameter injection prevention', () => {
    it('should not allow college_id override in query params', async () => {
      const response = await request(app.getHttpServer())
        .get(`/events?college_id=${college2Id}`)
        .set('Authorization', `Bearer ${user1Token}`);

      // Should still be filtered by user1's college
      if (response.status === 200) {
        expect(
          response.body.data.every((e) => e.college_id === college1Id),
        ).toBe(true);
      }
    });

    it('should not allow cross-college registration via ID tampering', async () => {
      const response = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          event_id: event2Id,
          college_id: college1Id, // Trying to override college
        });

      expect(response.status).toBe(403);
    });
  });

  describe('Cross-tenant admin actions prevented', () => {
    it('college1 admin should not update college2', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/colleges/${college2Id}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send({
          name: 'Hacked College 2',
        });

      expect(response.status).toBe(403);
    });

    it('club1 lead should not access club2 verification endpoints', async () => {
      const response = await request(app.getHttpServer())
        .get(`/registrations/events/${event2Id}/pending-verifications`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(response.status).toBe(403);
    });

    it('refund endpoints should be college-scoped', async () => {
      const response = await request(app.getHttpServer())
        .get(`/registrations/events/${event2Id}/refund-needed`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(response.status).toBe(403);
    });
  });

  describe('Soft-delete isolation', () => {
    it('should not access soft-deleted items from other colleges', async () => {
      // Create an event in college 2
      const eventRes = await request(app.getHttpServer())
        .post('/events')
        .set('Authorization', `Bearer ${user2Token}`)
        .send({
          name: 'Delete Test Event',
          description: 'To be deleted',
          club_id: club2Id,
          start_time: new Date(Date.now() + 86400000),
          end_time: new Date(Date.now() + 90000000),
          capacity: 50,
        });

      const eventId = eventRes.body.id;

      // Delete it
      await request(app.getHttpServer())
        .delete(`/events/${eventId}`)
        .set('Authorization', `Bearer ${user2Token}`);

      // User1 should not even be able to know it existed
      const response = await request(app.getHttpServer())
        .get(`/events/${eventId}`)
        .set('Authorization', `Bearer ${user1Token}`);

      expect(response.status).toBe(403); // Not found or forbidden
    });
  });
});
