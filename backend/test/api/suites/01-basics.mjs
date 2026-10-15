// Operators, categories, club roles, announcements, points and the report.
import { API, call, check, login, sleep } from '../lib.mjs';
const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');

check('operator flag from MESH_OPERATORS', (await call('GET', '/operators/me', lead)).data.is_operator === true);
check('non-operator is not an operator', (await call('GET', '/operators/me', member)).data.is_operator === false);
check('queue monitor is operator-only', (await call('GET', '/operators/queues', member)).status === 403);

const cats = (await call('GET', '/categories')).data;
check('categories come from config', cats.length === 8 && cats.some((c) => c.name === 'Workshop'), `(${cats.length})`);

const clubs = (await call('GET', '/clubs', lead)).data.data;
const demo = clubs.find((c) => c.name === 'Demo Club');
const memberMe = (await call('GET', '/auth/me', member)).data;
const leadMe = (await call('GET', '/auth/me', lead)).data;

// Club roles
check('member cannot assign roles', (await call('PATCH', `/clubs/${demo.id}/members/${memberMe.id}/role`, member, { role: 'volunteer' })).status === 403);
check('only lead cannot step down', (await call('PATCH', `/clubs/${demo.id}/members/${leadMe.id}/role`, lead, { role: 'member' })).status === 400);

// Announcements
check('member cannot post announcement', (await call('POST', '/announcements', member, { title: 'Hi', club_id: demo.id })).status === 403);
const ann = await call('POST', '/announcements', lead, { title: 'Welcome', club_id: demo.id });
check('lead can post announcement', ann.status === 201, `(${ann.status})`);

// Start a club
const robotics = await call('POST', '/clubs', member, { name: `Robotics ${Date.now()}` });
check('anyone can start a club', robotics.status === 201, `(${robotics.status})`);
const myRole = (await call('GET', '/clubs/my-memberships', member)).data.find((m) => m.club.id === robotics.data.id)?.role;
check('founder becomes lead', myRole === 'lead', `(${myRole})`);

// Points: semester claim confirmed by lead
const sem = `${new Date().getFullYear()}-odd`;
const claim = await call('POST', `/clubs/${demo.id}/confirm-semester?semester=${sem}`, member);
check('member confirms semester membership', claim.status === 201, `(${claim.status} ${JSON.stringify(claim.data).slice(0, 120)})`);
const before = (await call('GET', '/activity-points/mine', member)).data;
const verify = await call('PATCH', `/clubs/${demo.id}/member-confirmations/${claim.data.id}/verify`, lead);
check('lead verifies claim', verify.status === 200, `(${verify.status})`);
const after = (await call('GET', '/activity-points/mine', member)).data;
check('verified claim becomes confirmed points', after.confirmed.total > before.confirmed.total, `(${before.confirmed.total} -> ${after.confirmed.total})`);

const report = await call('GET', '/activity-points/report', member);
check('report downloads as .docx', report.status === 200 && Buffer.from(report.data).subarray(0, 2).toString() === 'PK', `(${report.status}, ${report.data.byteLength} bytes)`);
check('removed admin routes are gone', (await call('GET', '/admin/dashboard', lead)).status === 404);
check('removed faculty routes are gone', (await call('GET', '/faculty/disputes/pending', lead)).status === 404);
