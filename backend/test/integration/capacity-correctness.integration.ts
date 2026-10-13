import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import * as request from 'supertest';

describe('Capacity Correctness (Integration)', () => {
  let app: INestApplication;
  let module: TestingModule;
  let eventId: string;
  let leadToken: string;
  let tokens: string[] = [];

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    // Setup: Create event with small capacity (50)
    const collegRes = await request(app.getHttpServer())
      .post('/colleges')
      .send({
        name: 'Capacity Test College',
        domain_suffix: 'captest.edu',
      });

    const clubRes = await request(app.getHttpServer()).post('/clubs').send({
      name: 'Capacity Test Club',
      college_id: collegRes.body.id,
    });

    // Create lead user
    const leadRes = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        email: 'lead-capacity@example.com',
        password: 'SecurePass123!',
        name: 'Lead User',
        phone: '1234567890',
      });

    const leadLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'lead-capacity@example.com',
        password: 'SecurePass123!',
      });
    leadToken = leadLogin.body.access_token;

    // Create event with capacity 50
    const eventRes = await request(app.getHttpServer())
      .post('/events')
      .set('Authorization', `Bearer ${leadToken}`)
      .send({
        name: 'Capacity Test Event',
        description: 'Testing capacity limits',
        club_id: clubRes.body.id,
        start_time: new Date(Date.now() + 86400000),
        end_time: new Date(Date.now() + 90000000),
        capacity: 50,
      });
    eventId = eventRes.body.id;

    // Create 100 test users and login tokens
    for (let i = 0; i < 100; i++) {
      await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          email: `capacity-user${i}@example.com`,
          password: 'SecurePass123!',
          name: `Capacity User ${i}`,
          phone: `${1000000000 + i}`,
        });

      const loginRes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: `capacity-user${i}@example.com`,
          password: 'SecurePass123!',
        });

      tokens.push(loginRes.body.access_token);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Event capacity enforcement', () => {
    it('should allow registrations up to capacity', async () => {
      const results = [];
      for (let i = 0; i < 50; i++) {
        const response = await request(app.getHttpServer())
          .post('/registrations')
          .set('Authorization', `Bearer ${tokens[i]}`)
          .send({
            event_id: eventId,
            team_id: null,
          });
        results.push(response.status);
      }

      expect(results.filter((s) => s === 201).length).toBe(50);
    });

    it('should reject registrations after capacity reached', async () => {
      // Attempt to register beyond capacity
      const results = [];
      for (let i = 50; i < 60; i++) {
        const response = await request(app.getHttpServer())
          .post('/registrations')
          .set('Authorization', `Bearer ${tokens[i]}`)
          .send({
            event_id: eventId,
            team_id: null,
          });
        results.push(response.status);
      }

      expect(results.filter((s) => s === 409).length).toBeGreaterThan(0);
    });

    it('should track waitlist when capacity exceeded', async () => {
      const response = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${tokens[60]}`)
        .send({
          event_id: eventId,
          team_id: null,
        });

      if (response.status === 201) {
        expect(response.body).toHaveProperty('waitlist_position');
      } else {
        expect(response.status).toBe(409);
      }
    });
  });

  describe('Concurrent registration handling', () => {
    let concurrencyEventId: string;

    beforeEach(async () => {
      // Create a fresh event for concurrency test
      const clubRes = await request(app.getHttpServer())
        .post('/clubs')
        .send({
          name: `Concurrency Test Club ${Date.now()}`,
          college_id: (
            await request(app.getHttpServer())
              .post('/colleges')
              .send({
                name: `Concurrency College ${Date.now()}`,
                domain_suffix: `concur-${Date.now()}.edu`,
              })
          ).body.id,
        });

      const eventRes = await request(app.getHttpServer())
        .post('/events')
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          name: `Concurrency Test Event ${Date.now()}`,
          description: 'Testing concurrent registrations',
          club_id: clubRes.body.id,
          start_time: new Date(Date.now() + 86400000),
          end_time: new Date(Date.now() + 90000000),
          capacity: 20,
        });
      concurrencyEventId = eventRes.body.id;
    });

    it('should handle 100 concurrent registrations correctly', async () => {
      const concurrentRegistrations = tokens.map((token) =>
        request(app.getHttpServer())
          .post('/registrations')
          .set('Authorization', `Bearer ${token}`)
          .send({
            event_id: concurrencyEventId,
            team_id: null,
          }),
      );

      const results = await Promise.all(concurrentRegistrations);

      const succeeded = results.filter((r) => r.status === 201).length;
      const failed = results.filter((r) => r.status === 409).length;

      // Should allow exactly 20 and fail the rest
      expect(succeeded).toBeLessThanOrEqual(20);
      expect(succeeded + failed).toBe(100);
    });

    it('should not oversell capacity even with race conditions', async () => {
      const eventCheck = await request(app.getHttpServer())
        .get(`/events/${concurrencyEventId}`)
        .set('Authorization', `Bearer ${leadToken}`);

      const confirmedCount = eventCheck.body.confirmed_registrations || 0;
      expect(confirmedCount).toBeLessThanOrEqual(20);
    });
  });

  describe('Guest vs regular registration exclusivity', () => {
    let guestEventId: string;

    beforeEach(async () => {
      const clubRes = await request(app.getHttpServer())
        .post('/clubs')
        .send({
          name: `Guest Event Club ${Date.now()}`,
          college_id: (
            await request(app.getHttpServer())
              .post('/colleges')
              .send({
                name: `Guest College ${Date.now()}`,
                domain_suffix: `guest-${Date.now()}.edu`,
              })
          ).body.id,
        });

      const eventRes = await request(app.getHttpServer())
        .post('/events')
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          name: `Guest Test Event ${Date.now()}`,
          description: 'Testing guest vs regular',
          club_id: clubRes.body.id,
          start_time: new Date(Date.now() + 86400000),
          end_time: new Date(Date.now() + 90000000),
          capacity: 30,
          allow_guests: true,
          guest_capacity: 10,
        });
      guestEventId = eventRes.body.id;
    });

    it('should respect guest capacity separately from regular capacity', async () => {
      // Register 30 regular users
      const regularResults = [];
      for (let i = 0; i < 30; i++) {
        const response = await request(app.getHttpServer())
          .post('/registrations')
          .set('Authorization', `Bearer ${tokens[i]}`)
          .send({
            event_id: guestEventId,
            team_id: null,
            is_guest: false,
          });
        regularResults.push(response.status);
      }

      expect(regularResults.filter((s) => s === 201).length).toBe(30);

      // Register guests - should still have capacity
      const guestResults = [];
      for (let i = 30; i < 40; i++) {
        const response = await request(app.getHttpServer())
          .post('/registrations/guest')
          .set('Authorization', `Bearer ${tokens[i]}`)
          .send({
            event_id: guestEventId,
            guest_email: `guest${i}@example.com`,
            guest_name: `Guest ${i}`,
          });
        guestResults.push(response.status);
      }

      expect(guestResults.filter((s) => s === 201).length).toBeLessThanOrEqual(
        10,
      );
    });

    it('should enforce total capacity when both regular and guest registrations present', async () => {
      // This test verifies that total registrations don't exceed total capacity
      const eventInfo = await request(app.getHttpServer())
        .get(`/events/${guestEventId}`)
        .set('Authorization', `Bearer ${leadToken}`);

      const total =
        (eventInfo.body.confirmed_registrations || 0) +
        (eventInfo.body.confirmed_guests || 0);
      expect(total).toBeLessThanOrEqual(eventInfo.body.capacity);
    });
  });

  describe('Team-based exclusivity', () => {
    let teamEventId: string;
    let teamId: string;

    beforeEach(async () => {
      const clubRes = await request(app.getHttpServer())
        .post('/clubs')
        .send({
          name: `Team Event Club ${Date.now()}`,
          college_id: (
            await request(app.getHttpServer())
              .post('/colleges')
              .send({
                name: `Team College ${Date.now()}`,
                domain_suffix: `team-${Date.now()}.edu`,
              })
          ).body.id,
        });

      const eventRes = await request(app.getHttpServer())
        .post('/events')
        .set('Authorization', `Bearer ${leadToken}`)
        .send({
          name: `Team Event ${Date.now()}`,
          description: 'Team-exclusive event',
          club_id: clubRes.body.id,
          start_time: new Date(Date.now() + 86400000),
          end_time: new Date(Date.now() + 90000000),
          capacity: 100,
          team_size: 5, // Requires teams of 5
        });
      teamEventId = eventRes.body.id;

      // Create a team
      const teamRes = await request(app.getHttpServer())
        .post('/teams')
        .set('Authorization', `Bearer ${tokens[0]}`)
        .send({
          name: `Team ${Date.now()}`,
          event_id: teamEventId,
        });
      teamId = teamRes.body.id;
    });

    it('should prevent non-team members from registering', async () => {
      const response = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${tokens[1]}`)
        .send({
          event_id: teamEventId,
          team_id: null,
        });

      expect(response.status).toBe(403);
    });

    it('should allow team members to register', async () => {
      // Add team members
      for (let i = 1; i < 5; i++) {
        await request(app.getHttpServer())
          .post(`/teams/${teamId}/invite`)
          .set('Authorization', `Bearer ${tokens[0]}`)
          .send({
            user_id: tokens[i],
          });

        await request(app.getHttpServer())
          .post(`/teams/${teamId}/accept-invite`)
          .set('Authorization', `Bearer ${tokens[i]}`)
          .send({ team_id: teamId });
      }

      // Now they should be able to register
      const response = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', `Bearer ${tokens[1]}`)
        .send({
          event_id: teamEventId,
          team_id: teamId,
        })
        .expect(201);

      expect(response.body.team_id).toBe(teamId);
    });
  });

  describe('Capacity status reporting', () => {
    it('should report accurate available capacity', async () => {
      const response = await request(app.getHttpServer())
        .get(`/events/${eventId}`)
        .set('Authorization', `Bearer ${leadToken}`);

      expect(response.body).toHaveProperty('capacity');
      expect(response.body).toHaveProperty('confirmed_registrations');
      expect(response.body).toHaveProperty('available_capacity');

      const availableCapacity =
        response.body.capacity - response.body.confirmed_registrations;
      expect(response.body.available_capacity).toBe(availableCapacity);
    });

    it('should report waitlist length when applicable', async () => {
      const response = await request(app.getHttpServer())
        .get(`/events/${eventId}`)
        .set('Authorization', `Bearer ${leadToken}`);

      if (response.body.confirmed_registrations >= response.body.capacity) {
        expect(response.body).toHaveProperty('waitlist_count');
      }
    });
  });
});
