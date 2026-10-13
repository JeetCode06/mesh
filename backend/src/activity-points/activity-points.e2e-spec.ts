import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { TypeOrmModule, getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';

import { ActivityPointsModule } from './activity-points.module';
import {
  ActivityPointRule,
  ActivityCategory,
} from './entities/activity-point-rule.entity';
import { PointDispute, DisputeStatus } from './entities/point-dispute.entity';
import { User } from '../users/entities/user.entity';

/**
 * E2E spec for /activity-points endpoints.
 *
 * Uses SQLite :memory: with synchronize:true.
 * Covers: rules CRUD, student claim flow, point totals, leaderboard.
 *
 * corrected endpoint paths (/claim→/claims, /my-points→/mine)
 *         and leaderboard test uses FA role instead of student.
 */

const JWT_SECRET = 'e2e-ap-secret';

describe('ActivityPoints (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let ruleRepo: any;
  let disputeRepo: any;

  const ADMIN_ID = 'admin-1';
  const STUDENT_ID = 'student-1';
  const FA_ID = 'fa-1';

  function authAs(userId: string, role = 'student') {
    return `Bearer ${jwtService.sign({ sub: userId, role })}`;
  }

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
          entities: [ActivityPointRule, PointDispute, User],
          synchronize: true,
        }),
        JwtModule.register({
          secret: JWT_SECRET,
          signOptions: { expiresIn: '1h' },
        }),
        ActivityPointsModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    jwtService = moduleRef.get<JwtService>(JwtService);
    ruleRepo = moduleRef.get(getRepositoryToken(ActivityPointRule));
    disputeRepo = moduleRef.get(getRepositoryToken(PointDispute));

    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.init();

    // Seed a rule
    await ruleRepo.save({
      id: 'rule-seed',
      activity_type: 'event_volunteer',
      label: 'Student volunteer at event',
      category: ActivityCategory.INSTITUTE,
      points: 2,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  // ── GET /activity-points/rules ─────────────────────────────────────────────

  it('200 GET /activity-points/rules — returns array including seeded rule', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/activity-points/rules')
      .set('Authorization', authAs(STUDENT_ID))
      .expect(200);

    expect(Array.isArray(body)).toBe(true);
    expect(body.some((r: any) => r.activity_type === 'event_volunteer')).toBe(
      true,
    );
  });

  // ── POST /activity-points/rules ────────────────────────────────────────────

  it('201 POST /activity-points/rules — admin creates a new rule', async () => {
    const { body } = await request(app.getHttpServer())
      .post('/activity-points/rules')
      .set('Authorization', authAs(ADMIN_ID, 'admin'))
      .send({
        activityType: 'nss_annual_camp',
        label: 'NSS Annual Camp',
        category: ActivityCategory.INSTITUTE,
        points: 20,
      })
      .expect(201);

    expect(body.activity_type).toBe('nss_annual_camp');
    expect(body.points).toBe(20);
  });

  it('409 POST /activity-points/rules — duplicate activity_type', async () => {
    await request(app.getHttpServer())
      .post('/activity-points/rules')
      .set('Authorization', authAs(ADMIN_ID, 'admin'))
      .send({
        activityType: 'event_volunteer',
        label: 'Dup',
        category: ActivityCategory.INSTITUTE,
        points: 2,
      })
      .expect(409);
  });

  // ── POST /activity-points/claims ───────────────────────────────────────────
  // was /activity-points/claim (404) — correct path is /claims

  it('201 POST /activity-points/claims — creates PENDING dispute', async () => {
    const { body } = await request(app.getHttpServer())
      .post('/activity-points/claims')
      .set('Authorization', authAs(STUDENT_ID))
      .send({
        claimedActivityType: 'event_volunteer',
        activityDetails: 'Volunteered at TechFest 2026',
        proofUrl: 'https://example.com/cert.pdf',
      })
      .expect(201);

    expect(body.status).toBe(DisputeStatus.PENDING);
    expect(body.user_id).toBe(STUDENT_ID);
    expect(body.category).toBe(ActivityCategory.INSTITUTE);
  });

  it('400 POST /activity-points/claims — unknown activity_type', async () => {
    await request(app.getHttpServer())
      .post('/activity-points/claims')
      .set('Authorization', authAs(STUDENT_ID))
      .send({
        claimedActivityType: 'invented_activity',
        activityDetails: 'details',
        proofUrl: '',
      })
      .expect(400);
  });

  // ── GET /activity-points/mine ─────────────────────────────────────────────
  // was /activity-points/my-points (404) — correct path is /mine

  it('200 GET /activity-points/mine — returns totals and minimums_met flags', async () => {
    // Approve the claim created above
    await disputeRepo.update(
      { user_id: STUDENT_ID },
      { status: DisputeStatus.APPROVED },
    );

    const { body } = await request(app.getHttpServer())
      .get('/activity-points/mine')
      .set('Authorization', authAs(STUDENT_ID))
      .expect(200);

    expect(body).toHaveProperty('total_points');
    expect(body).toHaveProperty('minimums_met');
    expect(body.minimums_met).toHaveProperty('institute');
    expect(body.minimums_met).toHaveProperty('department');
    expect(body.minimums_met).toHaveProperty('total');
    expect(body.institute_points).toBeGreaterThan(0); // 2 pts from volunteer claim
  });

  // ── GET /activity-points/leaderboard ──────────────────────────────────────
  // was using student role — endpoint requires FACULTY_ADVISOR or ADMIN

  it('200 GET /activity-points/leaderboard — FA can view ranked array', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/activity-points/leaderboard')
      .set('Authorization', authAs(FA_ID, 'FACULTY_ADVISOR'))
      .expect(200);

    expect(Array.isArray(body)).toBe(true);
  });

  it('403 GET /activity-points/leaderboard — student is forbidden', async () => {
    await request(app.getHttpServer())
      .get('/activity-points/leaderboard')
      .set('Authorization', authAs(STUDENT_ID))
      .expect(403);
  });
});
