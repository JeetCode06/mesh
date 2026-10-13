import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';

import { RegistrationsModule } from './registrations.module';
import { Registration } from './entities/registration.entity';
import { Waitlist } from './entities/waitlist.entity';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';

/**
 * E2E spec for /registrations endpoints.
 *
 * Uses SQLite :memory: with synchronize:true — no Postgres or migrations needed.
 * Redis is replaced by an in-memory Map stub injected via module override.
 */

const JWT_SECRET = 'e2e-test-secret';

// ── In-memory Redis stub ───────────────────────────────────────────────────────
class InMemoryRedis {
  private store = new Map<string, string>();
  async get(key: string) {
    return this.store.get(key) ?? null;
  }
  async set(key: string, value: string, _ttl?: number) {
    this.store.set(key, value);
  }
  async del(key: string) {
    this.store.delete(key);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function bearerToken(jwtService: JwtService, userId: string) {
  return `Bearer ${jwtService.sign({ sub: userId, role: 'student' })}`;
}

const future = (h: number) => new Date(Date.now() + h * 3600 * 1000);
const past = (h: number) => new Date(Date.now() - h * 3600 * 1000);

describe('Registrations (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let eventRepo: any;
  let userRepo: any;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              QR_SECRET: 'e2e-qr-secret-32-characters!!!!',
              RAZORPAY_KEY_ID: 'rzp_test',
              RAZORPAY_KEY_SECRET: 'secret',
            }),
          ],
        }),
        TypeOrmModule.forRoot({
          type: 'better-sqlite3',
          database: ':memory:',
          entities: [Registration, Waitlist, Event, User],
          synchronize: true,
        }),
        JwtModule.register({
          secret: JWT_SECRET,
          signOptions: { expiresIn: '1h' },
        }),
        RegistrationsModule,
      ],
    })
      .overrideProvider('RedisService')
      .useClass(InMemoryRedis)
      .overrideProvider('EmailService')
      .useValue({ sendRegistrationConfirmed: jest.fn() })
      .overrideProvider('FirebaseService')
      .useValue({ sendToDevice: jest.fn() })
      .overrideProvider('UsersService')
      .useValue({
        findOne: jest.fn().mockResolvedValue({
          id: 'u-1',
          name: 'Alice',
          email: 'alice@test.com',
        }),
        getFcmToken: jest.fn().mockResolvedValue(null),
      })
      .compile();

    app = moduleRef.createNestApplication();
    jwtService = moduleRef.get<JwtService>(JwtService);
    eventRepo = moduleRef.get(getRepositoryToken(Event));
    userRepo = moduleRef.get(getRepositoryToken(User));

    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();

    // Seed a user and an event
    await userRepo.save({
      id: 'u-1',
      name: 'Alice',
      email: 'alice@test.com',
      role: 'student',
      password_hash: 'x',
    });
    await userRepo.save({
      id: 'u-2',
      name: 'Bob',
      email: 'bob@test.com',
      role: 'student',
      password_hash: 'x',
    });
    await eventRepo.save({
      id: 'evt-free',
      title: 'Free Event',
      price: 0,
      capacity: 10,
      start_time: past(1),
      end_time: future(2),
      club_id: 'club-1',
    });
    await eventRepo.save({
      id: 'evt-paid',
      title: 'Paid Event',
      price: 100,
      capacity: 10,
      start_time: past(1),
      end_time: future(2),
      club_id: 'club-1',
    });
    await eventRepo.save({
      id: 'evt-full',
      title: 'Full Event',
      price: 0,
      capacity: 1,
      start_time: past(1),
      end_time: future(2),
      club_id: 'club-1',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  // ── POST /registrations ────────────────────────────────────────────────────

  describe('POST /registrations', () => {
    it('201 — confirms free-event registration immediately', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', bearerToken(jwtService, 'u-1'))
        .send({ eventId: 'evt-free' })
        .expect(201);

      expect(body.status).toBe(RegistrationStatus.CONFIRMED);
      expect(body.qr_code_hash).toBeTruthy();
    });

    it('201 — paid-event registration stays PENDING', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', bearerToken(jwtService, 'u-2'))
        .send({ eventId: 'evt-paid' })
        .expect(201);

      expect(body.status).toBe(RegistrationStatus.PENDING);
    });

    it('409 — duplicate registration', async () => {
      await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', bearerToken(jwtService, 'u-1'))
        .send({ eventId: 'evt-free' })
        .expect(409);
    });

    it('201 — adds to waitlist when event is at capacity', async () => {
      // Register u-1 first to fill the 1-seat event
      await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', bearerToken(jwtService, 'u-1'))
        .send({ eventId: 'evt-full' })
        .expect(201);

      // u-2 should land on waitlist
      const { body } = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', bearerToken(jwtService, 'u-2'))
        .send({ eventId: 'evt-full' })
        .expect(201);

      expect(body.position).toBe(1);
    });

    it('409 — already on waitlist', async () => {
      await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', bearerToken(jwtService, 'u-2'))
        .send({ eventId: 'evt-full' })
        .expect(409);
    });
  });

  // ── GET /registrations/my-tickets ─────────────────────────────────────────

  describe('GET /registrations/my-tickets', () => {
    it('200 — returns array of tickets for the current user', async () => {
      const { body } = await request(app.getHttpServer())
        .get('/registrations/my-tickets')
        .set('Authorization', bearerToken(jwtService, 'u-1'))
        .expect(200);

      expect(Array.isArray(body)).toBe(true);
      expect(body.length).toBeGreaterThan(0);
    });
  });

  // ── DELETE /registrations/:id ──────────────────────────────────────────────

  describe('DELETE /registrations/:id', () => {
    let regId: string;

    beforeAll(async () => {
      const { body } = await request(app.getHttpServer())
        .post('/registrations')
        .set('Authorization', bearerToken(jwtService, 'u-1'))
        .send({ eventId: 'evt-paid' })
        .expect(201);
      regId = body.id;
    });

    it("403 — cannot cancel someone else's ticket", async () => {
      await request(app.getHttpServer())
        .delete(`/registrations/${regId}`)
        .set('Authorization', bearerToken(jwtService, 'u-2'))
        .expect(403);
    });

    it('200 — cancels own ticket successfully', async () => {
      const { body } = await request(app.getHttpServer())
        .delete(`/registrations/${regId}`)
        .set('Authorization', bearerToken(jwtService, 'u-1'))
        .expect(200);

      expect(body.message).toContain('cancelled');
    });

    it('404 — ticket not found after deletion', async () => {
      await request(app.getHttpServer())
        .delete(`/registrations/${regId}`)
        .set('Authorization', bearerToken(jwtService, 'u-1'))
        .expect(404);
    });
  });
});
