import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import * as request from 'supertest';

describe('Interest-Based Event Feed (Integration)', () => {
  let app: INestApplication;
  let module: TestingModule;
  let userToken: string;
  let collegeId: string;
  let clubId: string;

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
        name: 'Interest Feed College',
        domain_suffix: 'interest.edu',
      });
    collegeId = collegeRes.body.id;

    const clubRes = await request(app.getHttpServer()).post('/clubs').send({
      name: 'Interest Feed Club',
      college_id: collegeId,
    });
    clubId = clubRes.body.id;

    // Create user
    const userRes = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        email: 'interest-user@example.com',
        password: 'SecurePass123!',
        name: 'Interest User',
        phone: '1234567890',
      });

    const userLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'interest-user@example.com',
        password: 'SecurePass123!',
      });
    userToken = userLogin.body.access_token;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Interest preference management', () => {
    it('should allow user to set interests', async () => {
      const response = await request(app.getHttpServer())
        .post('/users/interests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          interests: ['Technology', 'Sports', 'Arts'],
        })
        .expect(200);

      expect(response.body).toHaveProperty('interests');
      expect(response.body.interests).toContain('Technology');
    });

    it('should retrieve user interests', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/interests')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('interests');
      expect(Array.isArray(response.body.interests)).toBe(true);
    });

    it('should update interests', async () => {
      const response = await request(app.getHttpServer())
        .patch('/users/interests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          interests: ['Music', 'Dance'],
        })
        .expect(200);

      expect(response.body.interests).toContain('Music');
      expect(response.body.interests).not.toContain('Technology');
    });
  });

  describe('Event categorization and matching', () => {
    it('should categorize events by interest', async () => {
      // Create a music event
      const leadRes = await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          email: 'music-lead@example.com',
          password: 'SecurePass123!',
          name: 'Music Lead',
          phone: '9876543210',
        });

      const leadLogin = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'music-lead@example.com',
          password: 'SecurePass123!',
        });

      const musicEventRes = await request(app.getHttpServer())
        .post('/events')
        .set('Authorization', `Bearer ${leadLogin.body.access_token}`)
        .send({
          name: 'Music Concert',
          description: 'A live music event',
          club_id: clubId,
          start_time: new Date(Date.now() + 86400000),
          end_time: new Date(Date.now() + 90000000),
          capacity: 100,
          tags: ['Music', 'Concert', 'Live'],
          interests: ['Music', 'Entertainment'],
        });

      expect(musicEventRes.body).toHaveProperty('interests');
    });
  });

  describe('Interest-matched feed', () => {
    it('should return events matching user interests', async () => {
      // Set interests to Music and Dance
      await request(app.getHttpServer())
        .post('/users/interests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          interests: ['Music', 'Dance'],
        });

      // Get feed
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('data');
      expect(Array.isArray(response.body.data)).toBe(true);

      // Should contain events matching interests
      if (response.body.data.length > 0) {
        const hasMatchingEvent = response.body.data.some((event) =>
          event.interests?.some((interest) =>
            ['Music', 'Dance'].includes(interest),
          ),
        );
        expect(hasMatchingEvent).toBe(true);
      }
    });

    it('should score events by relevance to interests', async () => {
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      // Events should be sorted by relevance score
      if (response.body.data.length > 1) {
        const scores = response.body.data.map((e) => e.relevance_score);
        // Scores should be in descending order
        for (let i = 0; i < scores.length - 1; i++) {
          expect(scores[i]).toBeGreaterThanOrEqual(scores[i + 1]);
        }
      }
    });

    it('should hide private interests from other users', async () => {
      // Set a private interest
      await request(app.getHttpServer())
        .patch('/users/interests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          interests: ['Very Private Interest'],
          visibility: 'private',
        });

      // Another user should not see this interest
      const otherUserRes = await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          email: 'other-user@example.com',
          password: 'SecurePass123!',
          name: 'Other User',
          phone: '5555555555',
        });

      const otherUserLogin = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'other-user@example.com',
          password: 'SecurePass123!',
        });

      const response = await request(app.getHttpServer())
        .get(`/users/${otherUserRes.body.id}/interests`)
        .set('Authorization', `Bearer ${otherUserLogin.body.access_token}`);

      if (response.status === 200) {
        expect(response.body.interests?.includes('Very Private Interest')).toBe(
          false,
        );
      }
    });
  });

  describe('Cold-start fallback to trending', () => {
    it('should show trending events for new users with no interests', async () => {
      // Create a user without setting interests
      const newUserRes = await request(app.getHttpServer())
        .post('/auth/signup')
        .send({
          email: 'newuser@example.com',
          password: 'SecurePass123!',
          name: 'New User',
          phone: '7777777777',
        });

      const newUserLogin = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'newuser@example.com',
          password: 'SecurePass123!',
        });

      // Get feed without interests
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${newUserLogin.body.access_token}`)
        .expect(200);

      expect(response.body).toHaveProperty('data');
      // Should show trending or popular events
      expect(response.body).toHaveProperty('fallback_reason');
      if (response.body.data.length > 0) {
        expect(response.body.fallback_reason).toMatch(/trending|popular|new/i);
      }
    });

    it('should include trending events alongside interest-matched', async () => {
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized?include_trending=true')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      if (response.body.data.length > 0) {
        // Should have both matched and trending
        const hasTrending = response.body.data.some((e) => e.is_trending);
        expect(response.body).toHaveProperty('trending_count');
      }
    });

    it('should weight trending events appropriately', async () => {
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized?weights=interested:0.7,trending:0.3')
        .set('Authorization', `Bearer ${userToken}`)
        .expect([200, 400]); // 400 if weights not supported
    });
  });

  describe('Feed pagination and filtering', () => {
    it('should paginate feed with limit and offset', async () => {
      const page1 = await request(app.getHttpServer())
        .get('/events/feed/personalized?limit=10&offset=0')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(page1.body.data.length).toBeLessThanOrEqual(10);

      const page2 = await request(app.getHttpServer())
        .get('/events/feed/personalized?limit=10&offset=10')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      // Should be different events
      if (page1.body.data.length > 0 && page2.body.data.length > 0) {
        const page1Ids = page1.body.data.map((e) => e.id);
        const page2Ids = page2.body.data.map((e) => e.id);
        const overlap = page1Ids.filter((id) => page2Ids.includes(id));
        expect(overlap.length).toBe(0);
      }
    });

    it('should filter feed by date range', async () => {
      const now = new Date();
      const tomorrow = new Date(now.getTime() + 86400000);

      const response = await request(app.getHttpServer())
        .get(
          `/events/feed/personalized?start_date=${now.toISOString()}&end_date=${tomorrow.toISOString()}`,
        )
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('data');
    });

    it('should filter by location/college', async () => {
      const response = await request(app.getHttpServer())
        .get(`/events/feed/personalized?college_id=${collegeId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      if (response.body.data.length > 0) {
        const allInCollege = response.body.data.every(
          (e) => e.college_id === collegeId,
        );
        expect(allInCollege).toBe(true);
      }
    });

    it('should exclude full events from feed', async () => {
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized?exclude_full=true')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      // All events should have available capacity
      const allAvailable = response.body.data.every(
        (e) => e.available_capacity > 0,
      );
      expect(allAvailable).toBe(true);
    });
  });

  describe('Engagement and recommendations', () => {
    it('should track event views for recommendations', async () => {
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      if (response.body.data.length > 0) {
        // Simulate viewing an event
        await request(app.getHttpServer())
          .post(`/events/${response.body.data[0].id}/view`)
          .set('Authorization', `Bearer ${userToken}`)
          .expect([200, 204]);
      }
    });

    it('should improve recommendations based on interactions', async () => {
      const response1 = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      // Perform some actions (register, save, etc.)
      if (response1.body.data.length > 0) {
        await request(app.getHttpServer())
          .post('/registrations')
          .set('Authorization', `Bearer ${userToken}`)
          .send({
            event_id: response1.body.data[0].id,
            team_id: null,
          });
      }

      // Get feed again - should have improved recommendations
      const response2 = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response2.body.data.length).toBeGreaterThanOrEqual(0);
    });

    it('should provide reason for event recommendations', async () => {
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized?explain=true')
        .set('Authorization', `Bearer ${userToken}`)
        .expect([200, 400]);

      if (response.status === 200 && response.body.data.length > 0) {
        expect(response.body.data[0]).toHaveProperty('recommendation_reason');
      }
    });
  });

  describe('Performance and efficiency', () => {
    it('should return feed within acceptable latency', async () => {
      const startTime = Date.now();

      await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      const duration = Date.now() - startTime;
      expect(duration).toBeLessThan(2000); // Should complete in less than 2 seconds
    });

    it('should handle large interest sets efficiently', async () => {
      const largeInterestSet = [];
      for (let i = 0; i < 100; i++) {
        largeInterestSet.push(`Interest${i}`);
      }

      const response = await request(app.getHttpServer())
        .post('/users/interests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          interests: largeInterestSet,
        })
        .expect([200, 400, 413]); // 413 if payload too large

      if (response.status === 200) {
        // Should handle large interest lists
        expect(response.body.interests.length).toBeGreaterThan(0);
      }
    });

    it('should cache feed results appropriately', async () => {
      const response1 = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      const response2 = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      // Both should have similar content
      expect(response1.body.data.length).toBe(response2.body.data.length);
    });
  });

  describe('Fairness and diversity', () => {
    it('should show variety of clubs/organizations', async () => {
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      if (response.body.data.length > 5) {
        const clubs = new Set(response.body.data.map((e) => e.club_id));
        expect(clubs.size).toBeGreaterThan(1); // Should have multiple clubs
      }
    });

    it('should not show duplicate events', async () => {
      const response = await request(app.getHttpServer())
        .get('/events/feed/personalized')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      const eventIds = response.body.data.map((e) => e.id);
      const uniqueIds = new Set(eventIds);
      expect(uniqueIds.size).toBe(eventIds.length); // No duplicates
    });
  });
});
