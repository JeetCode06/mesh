// Browser push: registering a browser, and inbox notes delivered to it.
//
// The API sends to a stand-in push service on this machine (the runner makes
// a certificate only the test API trusts). This suite decrypts what arrives
// the way a browser would.
import { createECDH, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { join } from 'node:path';
import ece from 'http_ece';
import { call, check, login, sleep } from '../lib.mjs';

const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const club = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');

const key = await call('GET', '/push/key', member);
check('the server gives its push key', typeof key.data?.public_key === 'string' && key.data.public_key.length > 80);
check('the key needs signing in', (await call('GET', '/push/key')).status === 401);

// A browser's keys.
const browser = createECDH('prime256v1');
browser.generateKeys();
const keys = { p256dh: browser.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') };

check('push services must be https', (await call('POST', '/push/subscriptions', member, { endpoint: 'http://push.example.com/x', keys })).status === 400);
check('keys are required', (await call('POST', '/push/subscriptions', member, { endpoint: 'https://push.example.com/x' })).status === 400);

const certs = process.env.MESH_TEST_PUSH_CERTS;
if (!certs) {
  console.log('SKIP  delivery checks (no openssl to make a test certificate)');
} else {
  const received = [];
  let reply = 201;
  const server = createServer(
    { key: readFileSync(join(certs, 'key.pem')), cert: readFileSync(join(certs, 'cert.pem')) },
    (req, res) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        received.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks) });
        res.writeHead(reply).end();
      });
    },
  );
  await new Promise((r) => server.listen(0, 'localhost', r));
  const endpoint = `https://localhost:${server.address().port}/send/member`;

  const waitFor = async (n) => {
    for (let i = 0; i < 50 && received.length < n; i++) await sleep(100);
    return received.length >= n;
  };
  const announce = (title) => call('POST', '/announcements', lead, { club_id: club.id, title });

  const sub = await call('POST', '/push/subscriptions', member, { endpoint, keys });
  check('member turns on notifications', sub.status === 204, `(${sub.status})`);

  await announce('Push check: workshop moved');
  check('an inbox note reaches the browser', await waitFor(1), `(${received.length})`);
  const push = received[0];
  check('signed with the server key', push?.headers.authorization?.startsWith(`vapid t=`) && push.headers.authorization.includes(key.data.public_key));
  check('encrypted for the browser', push?.headers['content-encoding'] === 'aes128gcm');
  let note = null;
  try {
    note = JSON.parse(ece.decrypt(push.body, { version: 'aes128gcm', privateKey: browser, authSecret: keys.auth }).toString());
  } catch (err) {
    note = { error: String(err) };
  }
  check('the browser can read it', note?.title?.includes('workshop moved'), JSON.stringify(note));

  check('the lead who posted is not pushed', received.every((r) => r.path === '/send/member'));

  // The browser went away: the push service answers 410 and Mesh forgets it.
  reply = 410;
  await announce('Push check: second note');
  await waitFor(2);
  reply = 201;
  await announce('Push check: third note');
  await sleep(1500);
  check('a browser that is gone is forgotten', received.length === 2, `(${received.length} deliveries)`);

  // Turning it off.
  await call('POST', '/push/subscriptions', member, { endpoint, keys });
  const off = await call('DELETE', '/push/subscriptions', member, { endpoint });
  check('member turns notifications off', off.status === 204, `(${off.status})`);
  await announce('Push check: after turning off');
  await sleep(1500);
  check('nothing is sent after turning off', received.length === 2, `(${received.length} deliveries)`);

  // A shared computer: whoever subscribed last owns the browser.
  await call('POST', '/push/subscriptions', member, { endpoint, keys });
  await call('POST', '/push/subscriptions', lead, { endpoint, keys });
  await announce('Push check: shared computer');
  await sleep(1500);
  check('a browser only notifies its latest user', received.length === 2, `(${received.length} deliveries)`);
  await call('DELETE', '/push/subscriptions', lead, { endpoint });

  server.close();
}
