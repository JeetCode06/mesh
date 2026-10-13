import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1772738920351 implements MigrationInterface {
  name = 'InitialSchema1772738920351';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `CREATE TABLE "colleges" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "domain_suffix" character varying, "logo_url" character varying, "location" character varying, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_7b65018b827e9fd33d1108afe90" UNIQUE ("name"), CONSTRAINT "PK_61a64e7dc0b7c9d5e433284037c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."club_memberships_role_enum" AS ENUM('member', 'volunteer', 'lead', 'admin')`,
    );
    await queryRunner.query(
      `CREATE TABLE "club_memberships" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "club_id" uuid NOT NULL, "user_id" uuid NOT NULL, "role" "public"."club_memberships_role_enum" NOT NULL DEFAULT 'member', "joined_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_a5c4e7c7f02b0f728ebaa6867b5" UNIQUE ("club_id", "user_id"), CONSTRAINT "PK_9477d0dd52aeb1544fa933dcdd8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "clubs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "description" character varying, "logo_url" character varying, "college_id" uuid NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_5faeec2f663968ba35f61fe46d6" UNIQUE ("name"), CONSTRAINT "PK_bb09bd0c8d5238aeaa8f86ee0d4" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "categories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "college_id" uuid, CONSTRAINT "UQ_8b0be371d28245da6e4f4b61878" UNIQUE ("name"), CONSTRAINT "PK_24dbc6126a28ff948da33e97d3b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."events_status_enum" AS ENUM('draft', 'published', 'cancelled', 'completed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "title" character varying NOT NULL, "description" text, "poster_url" character varying, "start_time" TIMESTAMP NOT NULL, "end_time" TIMESTAMP NOT NULL, "venue" character varying, "capacity" integer, "price" numeric(10,2) NOT NULL DEFAULT '0', "allow_teams" boolean NOT NULL DEFAULT false, "max_team_size" integer NOT NULL DEFAULT '1', "status" "public"."events_status_enum" NOT NULL DEFAULT 'draft', "deep_link_slug" character varying, "club_id" uuid NOT NULL, "category_id" uuid, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_86234a54815044497a6a1b9d45e" UNIQUE ("deep_link_slug"), CONSTRAINT "PK_40731c7151fe4be3116e45ddf73" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "registrations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "event_id" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'PENDING', "qr_code_hash" character varying, "razorpay_order_id" character varying, "team_id" character varying, "checked_in_at" TIMESTAMP, "registered_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_4a9503004f3598e35e0e5c46368" UNIQUE ("user_id", "event_id"), CONSTRAINT "PK_6013e724d7b22929da9cd7282d1" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."users_role_enum" AS ENUM('student', 'guest', 'faculty_advisor', 'admin')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "email" character varying NOT NULL, "password" character varying NOT NULL, "refreshTokenHash" character varying, "college_id" uuid, "avatar_url" character varying, "fcm_token" character varying, "department" character varying, "batch_year" integer, "roll_number" character varying, "role" "public"."users_role_enum" NOT NULL DEFAULT 'guest', "is_verified" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "transactions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "registration_id" uuid, "amount" numeric(10,2) NOT NULL, "gateway_txn_id" character varying, "status" character varying(20) NOT NULL DEFAULT 'pending', "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_a219afd8dd77ed80f5a862f1db9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "teams" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "event_id" uuid NOT NULL, "created_by" uuid NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_7e5523774a38b08a6236d322403" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "team_members" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "team_id" uuid NOT NULL, "user_id" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'PENDING', "joined_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ca3eae89dcf20c9fd95bf7460aa" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "waitlist" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "event_id" uuid NOT NULL, "user_id" uuid NOT NULL, "position" integer NOT NULL, "joined_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_2e0dddaf007556893f708c5a2f9" UNIQUE ("event_id", "user_id"), CONSTRAINT "PK_973cfbedc6381485681d6a6916c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "webhook_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "razorpay_event_id" character varying NOT NULL, "event_type" character varying NOT NULL, "processed_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_39dd6198f7408cb2b7c077ef45b" UNIQUE ("razorpay_event_id"), CONSTRAINT "PK_4cba37e6a0acb5e1fc49c34ebfd" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "event_feedback" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "event_id" uuid NOT NULL, "user_id" uuid NOT NULL, "rating" smallint NOT NULL, "comment" text, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_3a1243419dd39d8729dde15fb1d" UNIQUE ("event_id", "user_id"), CONSTRAINT "PK_45430c2b672fff2eef02db0fed1" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "faculty_advisors" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "department" character varying NOT NULL, "batch_year" integer NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_74fd2ea090dca83cf7c3ff5c780" UNIQUE ("user_id", "department", "batch_year"), CONSTRAINT "PK_4174ce87d82ad8eca496f48ccf6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "certificates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "registration_id" uuid NOT NULL, "certificate_url" character varying NOT NULL, "issued_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_e4c7e31e2144300bea7d89eb165" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "certificate_templates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "template_image_url" character varying NOT NULL, "template_width" integer NOT NULL, "template_height" integer NOT NULL, "fields" jsonb NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "eventId" uuid, "createdById" uuid, CONSTRAINT "REL_1a2f96de40c3d6f61360898cf4" UNIQUE ("eventId"), CONSTRAINT "PK_9704620367ce59e9aa60204ed30" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "verification_tokens" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "token" character varying(6) NOT NULL, "expires_at" TIMESTAMP NOT NULL, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_f2d4d7a2aa57ef199e61567db22" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_31d2079dc4079b80517d31cf4f" ON "verification_tokens" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "announcements" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "title" character varying NOT NULL, "body" text, "club_id" uuid, "college_id" uuid, "posted_by" uuid, "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_b3ad760876ff2e19d58e05dc8b0" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."activity_point_rules_category_enum" AS ENUM('INSTITUTE', 'DEPARTMENT')`,
    );
    await queryRunner.query(
      `CREATE TABLE "activity_point_rules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "activity_type" character varying NOT NULL, "label" character varying NOT NULL, "category" "public"."activity_point_rules_category_enum" NOT NULL, "points" integer NOT NULL, "max_points" integer, "description" character varying, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_4b2e5e3a8a46c66df4ba010601a" UNIQUE ("activity_type"), CONSTRAINT "PK_a9eee25257596e8eb085ca34dbf" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."point_disputes_category_enum" AS ENUM('INSTITUTE', 'DEPARTMENT')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."point_disputes_status_enum" AS ENUM('PENDING', 'APPROVED', 'REJECTED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "point_disputes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "faculty_advisor_id" uuid, "activity_details" text NOT NULL, "proof_url" character varying NOT NULL, "claimed_activity_type" character varying NOT NULL, "category" "public"."point_disputes_category_enum" NOT NULL, "status" "public"."point_disputes_status_enum" NOT NULL DEFAULT 'PENDING', "override_points" integer, "reviewer_note" text, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_102c47caf8f8a7cb64edc1f9f06" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "club_memberships" ADD CONSTRAINT "FK_f9b743befffd6f5e0ed0effeb91" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "club_memberships" ADD CONSTRAINT "FK_f15eb7c1ffac79a3500218c81e0" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "clubs" ADD CONSTRAINT "FK_dcc2e4e2e8f9567f39d23296568" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "categories" ADD CONSTRAINT "FK_9070f45858ceb113976db70f46b" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" ADD CONSTRAINT "FK_d54bb512a9336aa807b92d4505a" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" ADD CONSTRAINT "FK_643188b30e049632f80367be4e1" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "registrations" ADD CONSTRAINT "FK_6aacc9b213fd8c881af6c738ecf" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "registrations" ADD CONSTRAINT "FK_c082d66f7080c743a96c1e91807" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "FK_064c1a873d0a977909ff61e6d6b" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_e9acc6efa76de013e8c1553ed2b" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_5568af48b41803a8a9a3b7081d2" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "teams" ADD CONSTRAINT "FK_26d243fdc44c2b67e541b796a81" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "teams" ADD CONSTRAINT "FK_e9998d2ac53a30bf287cb328b26" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_members" ADD CONSTRAINT "FK_fdad7d5768277e60c40e01cdcea" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_members" ADD CONSTRAINT "FK_c2bf4967c8c2a6b845dadfbf3d4" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "waitlist" ADD CONSTRAINT "FK_a2f4e90f5687ded97d3167909b6" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "waitlist" ADD CONSTRAINT "FK_338590951b5bdafd304299dfb08" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "event_feedback" ADD CONSTRAINT "FK_c04f68822fb845b4a8e655e7b42" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "event_feedback" ADD CONSTRAINT "FK_28bd5574d581c603eebe84dde80" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "faculty_advisors" ADD CONSTRAINT "FK_f55e463551f13ed4f9eb238148b" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "certificates" ADD CONSTRAINT "FK_2709475ae00f4c6d19b976e3d9e" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "certificate_templates" ADD CONSTRAINT "FK_1a2f96de40c3d6f61360898cf44" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "certificate_templates" ADD CONSTRAINT "FK_c909d47e2087b398313746371d1" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "verification_tokens" ADD CONSTRAINT "FK_31d2079dc4079b80517d31cf4f2" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "announcements" ADD CONSTRAINT "FK_5137c393b8056250c7b47706f83" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "announcements" ADD CONSTRAINT "FK_dbcf85367541e0167c85a8902db" FOREIGN KEY ("college_id") REFERENCES "colleges"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "announcements" ADD CONSTRAINT "FK_f78c4f9c4c47b420371dbffd7a1" FOREIGN KEY ("posted_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "point_disputes" ADD CONSTRAINT "FK_565649e71c96a6410d895a49482" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "point_disputes" ADD CONSTRAINT "FK_c8f7fe903ec16143d666c2bd551" FOREIGN KEY ("faculty_advisor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "point_disputes" DROP CONSTRAINT "FK_c8f7fe903ec16143d666c2bd551"`,
    );
    await queryRunner.query(
      `ALTER TABLE "point_disputes" DROP CONSTRAINT "FK_565649e71c96a6410d895a49482"`,
    );
    await queryRunner.query(
      `ALTER TABLE "announcements" DROP CONSTRAINT "FK_f78c4f9c4c47b420371dbffd7a1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "announcements" DROP CONSTRAINT "FK_dbcf85367541e0167c85a8902db"`,
    );
    await queryRunner.query(
      `ALTER TABLE "announcements" DROP CONSTRAINT "FK_5137c393b8056250c7b47706f83"`,
    );
    await queryRunner.query(
      `ALTER TABLE "verification_tokens" DROP CONSTRAINT "FK_31d2079dc4079b80517d31cf4f2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "certificate_templates" DROP CONSTRAINT "FK_c909d47e2087b398313746371d1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "certificate_templates" DROP CONSTRAINT "FK_1a2f96de40c3d6f61360898cf44"`,
    );
    await queryRunner.query(
      `ALTER TABLE "certificates" DROP CONSTRAINT "FK_2709475ae00f4c6d19b976e3d9e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "faculty_advisors" DROP CONSTRAINT "FK_f55e463551f13ed4f9eb238148b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "event_feedback" DROP CONSTRAINT "FK_28bd5574d581c603eebe84dde80"`,
    );
    await queryRunner.query(
      `ALTER TABLE "event_feedback" DROP CONSTRAINT "FK_c04f68822fb845b4a8e655e7b42"`,
    );
    await queryRunner.query(
      `ALTER TABLE "waitlist" DROP CONSTRAINT "FK_338590951b5bdafd304299dfb08"`,
    );
    await queryRunner.query(
      `ALTER TABLE "waitlist" DROP CONSTRAINT "FK_a2f4e90f5687ded97d3167909b6"`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_members" DROP CONSTRAINT "FK_c2bf4967c8c2a6b845dadfbf3d4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "team_members" DROP CONSTRAINT "FK_fdad7d5768277e60c40e01cdcea"`,
    );
    await queryRunner.query(
      `ALTER TABLE "teams" DROP CONSTRAINT "FK_e9998d2ac53a30bf287cb328b26"`,
    );
    await queryRunner.query(
      `ALTER TABLE "teams" DROP CONSTRAINT "FK_26d243fdc44c2b67e541b796a81"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_5568af48b41803a8a9a3b7081d2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_e9acc6efa76de013e8c1553ed2b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP CONSTRAINT "FK_064c1a873d0a977909ff61e6d6b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "registrations" DROP CONSTRAINT "FK_c082d66f7080c743a96c1e91807"`,
    );
    await queryRunner.query(
      `ALTER TABLE "registrations" DROP CONSTRAINT "FK_6aacc9b213fd8c881af6c738ecf"`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" DROP CONSTRAINT "FK_643188b30e049632f80367be4e1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "events" DROP CONSTRAINT "FK_d54bb512a9336aa807b92d4505a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "categories" DROP CONSTRAINT "FK_9070f45858ceb113976db70f46b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "clubs" DROP CONSTRAINT "FK_dcc2e4e2e8f9567f39d23296568"`,
    );
    await queryRunner.query(
      `ALTER TABLE "club_memberships" DROP CONSTRAINT "FK_f15eb7c1ffac79a3500218c81e0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "club_memberships" DROP CONSTRAINT "FK_f9b743befffd6f5e0ed0effeb91"`,
    );
    await queryRunner.query(`DROP TABLE "point_disputes"`);
    await queryRunner.query(`DROP TYPE "public"."point_disputes_status_enum"`);
    await queryRunner.query(
      `DROP TYPE "public"."point_disputes_category_enum"`,
    );
    await queryRunner.query(`DROP TABLE "activity_point_rules"`);
    await queryRunner.query(
      `DROP TYPE "public"."activity_point_rules_category_enum"`,
    );
    await queryRunner.query(`DROP TABLE "announcements"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_31d2079dc4079b80517d31cf4f"`,
    );
    await queryRunner.query(`DROP TABLE "verification_tokens"`);
    await queryRunner.query(`DROP TABLE "certificate_templates"`);
    await queryRunner.query(`DROP TABLE "certificates"`);
    await queryRunner.query(`DROP TABLE "faculty_advisors"`);
    await queryRunner.query(`DROP TABLE "event_feedback"`);
    await queryRunner.query(`DROP TABLE "webhook_events"`);
    await queryRunner.query(`DROP TABLE "waitlist"`);
    await queryRunner.query(`DROP TABLE "team_members"`);
    await queryRunner.query(`DROP TABLE "teams"`);
    await queryRunner.query(`DROP TABLE "transactions"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    await queryRunner.query(`DROP TABLE "registrations"`);
    await queryRunner.query(`DROP TABLE "events"`);
    await queryRunner.query(`DROP TYPE "public"."events_status_enum"`);
    await queryRunner.query(`DROP TABLE "categories"`);
    await queryRunner.query(`DROP TABLE "clubs"`);
    await queryRunner.query(`DROP TABLE "club_memberships"`);
    await queryRunner.query(`DROP TYPE "public"."club_memberships_role_enum"`);
    await queryRunner.query(`DROP TABLE "colleges"`);
  }
}
