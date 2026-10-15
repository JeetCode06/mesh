// Sign-in options, club settings and verification, roles, connections.
import { API, call, check, login, sleep } from '../lib.mjs';
const lead = await login('demo.lead@nitc.ac.in'), member = await login('demo.member@nitc.ac.in');
const leadMe = (await call('GET', '/auth/me', lead)).data, memberMe = (await call('GET', '/auth/me', member)).data;
const demo = (await call('GET', '/clubs', lead)).data.data.find((c) => c.name === 'Demo Club');

check('meta exposes auth options', (await call('GET', '/meta')).data.auth?.password_enabled === true);
check('google sign-in off without client id', (await call('POST', '/auth/google', null, { credential: 'a.b.c' })).status === 403);

const hack = await call('PATCH', `/clubs/${demo.id}`, lead, { is_verified: true, description: 'Updated' });
const after = (await call('GET', `/clubs/${demo.id}`, lead)).data;
check('lead cannot self-verify through club update', hack.status === 200 && after.is_verified === false && after.description === 'Updated');
const s = await call('PATCH', `/clubs/${demo.id}/settings`, lead, { tagline: 'Hello', color: '#123456', modules: { funds: true }, links: [{ label: 'Site', url: 'https://example.edu' }] });
check('lead saves settings', s.status === 200 && s.data.settings.modules.funds === true, `(${s.status})`);
check('bad settings rejected', (await call('PATCH', `/clubs/${demo.id}/settings`, lead, { color: 'orange' })).status === 400);
check('member cannot change settings', (await call('PATCH', `/clubs/${demo.id}/settings`, member, { tagline: 'x' })).status === 403);
check('lead sets a position', (await call('PATCH', `/clubs/${demo.id}/members/${memberMe.id}/position`, lead, { position: 'Treasurer' })).status === 200);
check('operator verifies club', (await call('POST', `/operators/clubs/${demo.id}/verify`, lead, { verified: true })).data?.is_verified === true);
check('non-operator cannot verify', (await call('POST', `/operators/clubs/${demo.id}/verify`, member, { verified: true })).status === 403);
check('core role exists', (await call('PATCH', `/clubs/${demo.id}/members/${memberMe.id}/role`, lead, { role: 'core' })).data?.role === 'core');
const post = await call('POST', '/announcements', member, { title: 'Core can post', club_id: demo.id });
check('core member posts announcement', post.status === 201, `(${post.status})`);
const feed = (await call('GET', `/announcements?club_id=${demo.id}`, member)).data.data;
check('feed shows author without email', feed.length > 0 && feed.every((a) => !a.author || a.author.email === undefined));
await call('PATCH', `/clubs/${demo.id}/members/${memberMe.id}/role`, lead, { role: 'member' });

await call('DELETE', `/connections/${memberMe.id}`, lead);
check('search finds people', (await call('GET', '/people/search?q=demo', lead)).data.some((p) => p.id === memberMe.id));
check('stranger sees no contact', (await call('GET', `/people/${memberMe.id}`, lead)).data.contact === null);
check('request sent', (await call('POST', `/connections/${memberMe.id}`, lead)).data.connection === 'requested');
check('request listed for them', (await call('GET', '/connections/requests', member)).data.some((p) => p.id === leadMe.id));
check('accepted', (await call('POST', `/connections/${leadMe.id}/accept`, member)).data.connection === 'connected');
await call('PATCH', `/users/${memberMe.id}`, member, { phone: '+919876543210', show_phone: false });
let prof = (await call('GET', `/people/${memberMe.id}`, lead)).data;
check('connection sees email, phone hidden', prof.contact?.email === memberMe.email && prof.contact.phone === null);
await call('PATCH', `/users/${memberMe.id}`, member, { show_phone: true });
prof = (await call('GET', `/people/${memberMe.id}`, lead)).data;
check('phone shown once allowed', prof.contact?.phone === '+919876543210');
check('profile lists clubs with position', prof.clubs.some((c) => c.position === 'Treasurer'));
