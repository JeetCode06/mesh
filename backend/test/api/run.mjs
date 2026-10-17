#!/usr/bin/env node
// End-to-end API tests: `npm run test:api` (from backend/).
//
// Starts a throwaway copy of the API on its own database and Redis
// database, seeds it, runs every suite in suites/ against it over HTTP, then
// shuts it down and drops the database. Your own data is never touched.
//
// Needs Postgres, Redis and S3-compatible storage running (docker compose up
// in backend/) and the settings in backend/.env.
//
// Options: --no-build  reuse an existing dist/ build
//          --keep      leave the test database in place afterwards
//          <names>     only run suites whose file name contains one of these
import 'dotenv/config';
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import webpush from 'web-push';

const here = dirname(fileURLToPath(import.meta.url));
const backend = join(here, '..', '..');
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const only = args.filter((a) => !a.startsWith('--'));

const PORT = process.env.MESH_TEST_PORT ?? '3100';
const DB_NAME = process.env.MESH_TEST_DB ?? 'mesh_api_test';
process.env.MESH_API_URL = `http://localhost:${PORT}/api/v1`;

const { results } = await import('./lib.mjs');
const { seed, scenario } = await import('./setup.mjs');
const { checkSchema } = await import('./schema.mjs');

const db = () =>
  new pg.Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USERNAME ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'postgres',
    database: 'postgres',
  });

async function resetDatabase(create) {
  const client = db();
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
  if (create) await client.query(`CREATE DATABASE "${DB_NAME}"`);
  await client.end();
}

const run = (cmd, env) => {
  const r = spawnSync(cmd, { cwd: backend, shell: true, stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`"${cmd}" failed`);
};

/**
 * A certificate for the stand-in push service the push suite runs, trusted
 * only by the test API. Without openssl the suite skips its delivery checks.
 */
function pushCertificate() {
  const dir = mkdtempSync(join(tmpdir(), 'mesh-push-'));
  const r = spawnSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost',
    '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem'),
  ], { stdio: 'ignore' });
  if (r.status !== 0) {
    rmSync(dir, { recursive: true, force: true });
    return null;
  }
  return dir;
}

const pushCertDir = pushCertificate();
if (pushCertDir) process.env.MESH_TEST_PUSH_CERTS = pushCertDir;
const vapid = webpush.generateVAPIDKeys();

// Razorpay goes to a stand-in the Razorpay suite runs on this port.
process.env.MESH_TEST_RAZORPAY_PORT ??= String(Number(PORT) + 1);
process.env.MESH_TEST_RAZORPAY_KEY_SECRET = 'mesh_test_key_secret';
process.env.MESH_TEST_RAZORPAY_WEBHOOK_SECRET = 'mesh_test_webhook_secret';

const testEnv = {
  DB_NAME,
  PORT,
  REDIS_DB: process.env.MESH_TEST_REDIS_DB ?? '15',
  NODE_ENV: 'development',
  API_PUBLIC_URL: `http://localhost:${PORT}`,
  FRONTEND_URL: 'http://localhost:3001',
  MESH_OPERATORS: 'demo.lead@nitc.ac.in',
  MESH_OPERATOR_NAME: 'Mesh test operators',
  MESH_CONTACT_EMAIL: 'privacy@mesh.test',
  MAX_NEW_CLUBS_PER_DAY: '10',
  WEBHOOKS_ALLOW_PRIVATE: 'true',
  COLLEGE_CONFIG: process.env.COLLEGE_CONFIG ?? '../config/college.nitc.yaml',
  VAPID_PUBLIC_KEY: vapid.publicKey,
  VAPID_PRIVATE_KEY: vapid.privateKey,
  VAPID_EMAIL: 'tests@mesh.local',
  RAZORPAY_KEY_ID: 'rzp_test_mesh',
  RAZORPAY_KEY_SECRET: process.env.MESH_TEST_RAZORPAY_KEY_SECRET,
  RAZORPAY_WEBHOOK_SECRET: process.env.MESH_TEST_RAZORPAY_WEBHOOK_SECRET,
  RAZORPAY_WEBHOOK_IPS: '',
  RAZORPAY_API_URL: `http://localhost:${process.env.MESH_TEST_RAZORPAY_PORT}`,
  ...(pushCertDir ? { NODE_EXTRA_CA_CERTS: join(pushCertDir, 'cert.pem') } : {}),
};

let api;
let failedSuites = 0;
try {
  console.log(`\n▶ Fresh database ${DB_NAME}`);
  await resetDatabase(true);
  run('npm run migration:run', { DB_NAME });
  if (!flag('--no-build') || !existsSync(join(backend, 'dist', 'main.js'))) run('npm run build');
  console.log('\n── schema');
  await checkSchema(backend, DB_NAME);

  console.log(`▶ Starting the API on port ${PORT} (log: test/api/api.log)`);
  const log = createWriteStream(join(here, 'api.log'));
  api = spawn('node', ['dist/main'], { cwd: backend, env: { ...process.env, ...testEnv } });
  api.stdout.pipe(log);
  api.stderr.pipe(log);
  const deadline = Date.now() + 120_000;
  for (;;) {
    if (api.exitCode !== null) throw new Error('The API exited while starting; see test/api/api.log');
    const ok = await fetch(`http://localhost:${PORT}/api/v1/health`).then((r) => r.ok, () => false);
    if (ok) break;
    if (Date.now() > deadline) throw new Error('The API did not become healthy in 2 minutes');
    await new Promise((r) => setTimeout(r, 1000));
  }

  await seed();
  const suites = readdirSync(join(here, 'suites'))
    .filter((f) => f.endsWith('.mjs'))
    .sort()
    .filter((f) => only.length === 0 || only.some((o) => f.includes(o)));

  let scenarioReady = false;
  for (const file of suites) {
    // Suites numbered 10 and up use the richer demo scenario.
    if (!scenarioReady && Number(file.slice(0, 2)) >= 10) {
      await scenario();
      scenarioReady = true;
    }
    console.log(`\n── ${file}`);
    const before = results();
    try {
      await import(pathToFileURL(join(here, 'suites', file)).href);
      if (results().fail > before.fail) failedSuites++;
    } catch (err) {
      failedSuites++;
      console.log(`FAIL  ${file} stopped: ${err?.stack ?? err}`);
    }
  }
} catch (err) {
  failedSuites++;
  // Connection errors can have an empty message; say what was unreachable.
  const reason = err?.message || err?.errors?.[0]?.message || err?.code || String(err);
  console.error(`\n✗ ${reason}`);
  if (err?.code === 'ECONNREFUSED') console.error('  Is Postgres running? (docker compose up -d in backend/)');
} finally {
  api?.kill();
  if (pushCertDir) rmSync(pushCertDir, { recursive: true, force: true });
  if (!flag('--keep')) await resetDatabase(false).catch(() => {});
}

const { pass, fail } = results();
console.log(`\n${fail === 0 && failedSuites === 0 ? '✓' : '✗'} ${pass} passed, ${fail} failed${failedSuites ? `, ${failedSuites} suite(s) with problems` : ''}`);
process.exit(fail === 0 && failedSuites === 0 ? 0 : 1);
