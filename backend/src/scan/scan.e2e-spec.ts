import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';

import { ScanModule } from './scan.module';
import { Registration } from '../registrations/entities/registration.entity';
import { ClubMembership } from '../clubs/entities/club-membership.entity';
import { Event } from '../events/entities/event.entity';
import { User } from '../users/entities/user.entity';
import { RegistrationStatus } from '../common/enums/registration-status.enum';

/**
 * E2E spec for POST /scan.
 *
 * Uses SQLite :memory:. Redis is replaced by an in-memory Map.
 * Seed data wires up a scanner (lead role), an attendee, and an event.
 */

const JWT_SECRET = 'e2e-scan-secret';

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

const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600 * 1000);

describe('Scan (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let regRepo: any;
  let membershipRepo: any;
  let eventRepo: any;

  const SCANNER_ID = 'scanner-user';
  const STUDENT_ID = 'student-user';
  const CLUB_ID = 'club-1';
  const EVENT_ID = 'event-1';
  const QR_HASH = 'e2e-valid-qr-hash';

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({})],
        }),
        TypeOrmModule.forRoot({
          type: 'better-sqlite3',
          database: ':memory:',
          entities: [Registration, ClubMembership, Event, User],
          synchronize: true,
        }),
        JwtModule.register({
          secret: JWT_SECRET,
          signOptions: { expiresIn: '1h' },
        }),
        ScanModule,
      ],
    })
      .overrideProvider('RedisService')
      .useClass(InMemoryRedis)
      .compile();

    app = moduleRef.createNestApplication();
    jwtService = moduleRef.get<JwtService>(JwtService);
    regRepo = moduleRef.get(getRepositoryToken(Registration));
    membershipRepo = moduleRef.get(getRepositoryToken(ClubMembership));
    eventRepo = moduleRef.get(getRepositoryToken(Event));

    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();

    // Seed
    await eventRepo.save({
      id: EVENT_ID,
      title: 'Scan Test Event',
      price: 0,
      capacity: 50,
      start_time: hoursFromNow(-3),
      end_time: hoursFromNow(3),
      club_id: CLUB_ID,
    });

    await regRepo.save({
      id: 'reg-confirmed',
      user_id: STUDENT_ID,
      event_id: EVENT_ID,
      qr_code_hash: QR_HASH,
      status: RegistrationStatus.CONFIRMED,
    });

    await regRepo.save({
      id: 'reg-cancelled',
      user_id: STUDENT_ID,
      event_id: EVENT_ID,
      qr_code_hash: 'cancelled-hash',
      status: RegistrationStatus.CANCELLED,
    });

    await regRepo.save({
      id: 'reg-attended',
      user_id: STUDENT_ID,
      event_id: EVENT_ID,
      qr_code_hash: 'attended-hash',
      status: RegistrationStatus.ATTENDED,
    });

    await regRepo.save({
      id: 'reg-pending',
      user_id: STUDENT_ID,
      event_id: EVENT_ID,
      qr_code_hash: 'pending-hash',
      status: RegistrationStatus.PENDING,
    });

    await membershipRepo.save({
      id: 'm-1',
      user_id: SCANNER_ID,
      club_id: CLUB_ID,
      role: 'lead',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const scan = (hash: string, scannerId = SCANNER_ID) =>
    request(app.getHttpServer())
      .post('/scan')
      .set('Authorization', `Bearer ${jwtService.sign({ sub: scannerId })}`)
      // was { qrHash: hash } (camelCase) — scan.dto.ts declares qr_hash (snake_case).
      // ValidationPipe was silently dropping the field and tests never ran correctly.
      .send({ qr_hash: hash });

  it('200 — successful scan marks ticket ATTENDED', async () => {
    const { body } = await scan(QR_HASH).expect(200);

    expect(body.message).toContain('Check-in successful');
    expect(body.attendee.scanned_by_role).toBe('lead');

    const updated = await regRepo.findOne({ where: { id: 'reg-confirmed' } });
    expect(updated.status).toBe(RegistrationStatus.ATTENDED);
    expect(updated.checked_in_at).toBeTruthy();
  });

  it('404 — unknown QR hash', async () => {
    await scan('totally-unknown-hash').expect(404);
  });

  it('400 — cancelled ticket', async () => {
    await scan('cancelled-hash').expect(400);
  });

  it('400 — already attended (double scan)', async () => {
    await scan('attended-hash').expect(400);
  });

  it('400 — pending (unpaid) ticket', async () => {
    await scan('pending-hash').expect(400);
  });

  it('403 — user with no club membership cannot scan', async () => {
    await scan(QR_HASH, 'stranger').expect(403);
  });

  it('400 — event not yet started (check-in window not open)', async () => {
    // Create a future event and a confirmed reg for it
    await eventRepo.save({
      id: 'evt-future',
      title: 'Future',
      price: 0,
      capacity: 50,
      start_time: hoursFromNow(5),
      end_time: hoursFromNow(7),
      club_id: CLUB_ID,
    });
    await regRepo.save({
      id: 'reg-future',
      user_id: STUDENT_ID,
      event_id: 'evt-future',
      qr_code_hash: 'future-hash',
      status: RegistrationStatus.CONFIRMED,
    });
    await membershipRepo.save({
      id: 'm-future',
      user_id: SCANNER_ID,
      club_id: CLUB_ID,
      role: 'lead',
    });

    await scan('future-hash').expect(400);
  });
});
