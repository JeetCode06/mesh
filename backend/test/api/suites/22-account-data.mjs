// A student's own data: downloading a copy, and deleting their account.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { call, check, dbQuery, newStudent, TEST_PASSWORD } from '../lib.mjs';

const backend = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { PERSONAL_DATA, NOT_EXPORTED } = createRequire(import.meta.url)(join(backend, 'dist', 'users', 'account-data.js'));

const stamp = Date.now().toString(36);
const email = `leaving@d${stamp}.ac.in`;
const me = await newStudent(email, { name: `D College ${stamp}`, short_name: `D${stamp.slice(-4)}`, city: 'Kochi', state: 'Kerala' });
const friend = await newStudent(`friend@d${stamp}.ac.in`);
const friendId = (await call('GET', '/auth/me', friend)).data.id;

// Some history: a club they lead, a past event they went to, an upcoming one.
const club = (await call('POST', '/clubs', me, { name: `Leaving Club ${stamp}`, description: 'Bye.' })).data;
const soon = Date.now() + 3 * 86400e3;
const base = { clubId: club.id, venue: 'Hall', status: 'published', capacity: 0, startTime: new Date(soon).toISOString(), endTime: new Date(soon + 3600e3).toISOString() };
const past = (await call('POST', '/events', me, { ...base, title: 'Old talk', registrationForm: [{ id: 'why', label: 'Why come?', type: 'short_text', required: false }] })).data;
const pastReg = (await call('POST', '/registrations', friend, { eventId: past.id, answers: { why: 'my phone is 99999' } })).data;
await dbQuery(`UPDATE events SET start_time = now() - interval '10 days', end_time = now() - interval '10 days' + interval '1 hour' WHERE id = $1`, [past.id]);
const upcoming = (await call('POST', '/events', me, { ...base, title: 'New talk' })).data;
const ticket = (await call('POST', '/registrations', friend, { eventId: upcoming.id })).data;
await call('POST', `/clubs/${club.id}/follow`, friend);
await call('PATCH', '/users/' + friendId, friend, { phone: '9876543210' });

// ── Export
const fkRows = await dbQuery(`
  SELECT tc.table_name || '.' || kcu.column_name AS ref
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name
    JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name
   WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'users'`);
const covered = new Set([...PERSONAL_DATA.flatMap((s) => s.source.split(' ')), ...NOT_EXPORTED]);
const missing = fkRows.map((r) => r.ref).filter((ref) => !covered.has(ref));
check('every table that points at a person is in the export (or deliberately not)', missing.length === 0, missing.join(', '));

check('signed-out people get nothing', (await call('GET', '/users/me/export')).status === 401);
const exp = await call('GET', '/users/me/export', friend);
check('a student downloads their data', exp.status === 200 && exp.data.profile.email === `friend@d${stamp}.ac.in` && exp.data.profile.phone === '9876543210', `(${exp.status})`);
check('with their registrations, answers included', exp.data.registrations?.some((r) => r.event === 'Old talk' && r.answers?.why === 'my phone is 99999'));
check('and the clubs they follow', exp.data.clubs_followed?.some((f) => f.club === `Leaving Club ${stamp}`));
const text = JSON.stringify(exp.data);
check('no secrets in it', !/"(password|qr_salt|qr_code_hash|refreshTokenHash|token_version)"/.test(text));
check('nothing about other people', !text.includes(email));

// ── Deleting
check('the only lead must hand the club over first', /only lead/.test((await call('DELETE', '/users/me', me)).data?.message ?? ''));
await call('POST', `/clubs/${club.id}/join`, friend);
await call('PATCH', `/clubs/${club.id}/members/${friendId}/role`, me, { role: 'lead' });

const blocked = await call('DELETE', '/users/me', friend);
check('an upcoming ticket must be cancelled first', blocked.status === 400 && blocked.data.message.includes('New talk'), JSON.stringify(blocked.data));
await call('DELETE', `/registrations/${ticket.id}`, friend);
const del = await call('DELETE', '/users/me', friend);
check('then the account is deleted', del.status === 200 && del.data.deleted === true, JSON.stringify(del.data));
check('their sign-in stops working at once', (await call('GET', '/auth/me', friend)).status === 401);
check('and they cannot sign in again', (await call('POST', '/auth/login', null, { email: `friend@d${stamp}.ac.in`, password: TEST_PASSWORD })).status === 401);

const [row] = await dbQuery(`SELECT name, email, phone, roll_number, college_id, password FROM users WHERE id = $1`, [friendId]);
check('their details are erased', row.name === 'Deleted user' && row.email.endsWith('@removed.mesh') && row.phone === null && row.college_id === null && row.password === null);
const [reg] = await dbQuery(`SELECT status, answers FROM registrations WHERE id = $1`, [pastReg.id]);
check('past attendance stays for the club, without their answers', !!reg && Object.keys(reg.answers ?? {}).length === 0);
check('follows and memberships are gone', (await dbQuery(`SELECT 1 FROM club_follows WHERE user_id = $1 UNION ALL SELECT 1 FROM club_memberships WHERE user_id = $1`, [friendId])).length === 0);
check('the club keeps its other lead', (await call('GET', `/clubs/${club.id}`, me)).status === 200);
