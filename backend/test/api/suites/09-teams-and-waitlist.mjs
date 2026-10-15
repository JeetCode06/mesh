// Teams for team events, and the waitlist.
import { API, call, check, login, sleep } from '../lib.mjs';
const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const leadMe = (await call('GET', '/auth/me', lead)).data;
const memberMe = (await call('GET', '/auth/me', member)).data;

const club = (await call('POST', '/clubs', lead, { name: `Team Club ${Date.now().toString(36)}`, description: 'Teams' })).data;
const start = Date.now() + 5 * 3600e3;
const base = { clubId: club.id, startTime: new Date(start).toISOString(), endTime: new Date(start + 3600e3).toISOString(), venue: 'Lab', status: 'published' };

// ── Teams
const ev = (await call('POST', '/events', lead, { ...base, title: 'Team hack', capacity: 0, allowTeams: true, maxTeamSize: 2 })).data;
check('team event created', ev?.allow_teams === true, JSON.stringify(ev).slice(0, 120));

const solo = (await call('POST', '/events', lead, { ...base, title: 'Solo talk', capacity: 0 })).data;
check('teams refused on solo events', (await call('POST', '/teams', member, { eventId: solo.id, name: 'Nope' })).status === 400);

const reg = await call('POST', '/registrations', member, { eventId: ev.id });
check('member registers first', reg.status === 201);
const t = await call('POST', '/teams', member, { eventId: ev.id, name: '  Byte Me ' });
check('member starts a team', t.status === 201 && t.data?.name === 'Byte Me' && t.data.is_captain, JSON.stringify(t.data).slice(0, 160));
check('member details are trimmed', Object.keys(t.data.members[0]).sort().join() === 'avatar_url,id,is_captain,name,status,user_id', Object.keys(t.data.members[0]).join());
check('cannot start a second team', (await call('POST', '/teams', member, { eventId: ev.id, name: 'Two' })).status === 409);

const regs = (await call('GET', `/events/${ev.id}/registrations`, lead)).data;
const mineReg = regs.registrations.find((r) => r.user?.id === memberMe.id);
check('existing ticket linked to the team', mineReg?.team_id === t.data.id, mineReg?.team_id);

check('not captain cannot invite', (await call('POST', `/teams/${t.data.id}/invite`, lead, { email: 'demo.member@nitc.ac.in' })).status === 403);
check('unknown email explained', (await call('POST', `/teams/${t.data.id}/invite`, member, { email: 'ghost@nitc.ac.in' })).status === 404);
await call('POST', '/inbox/read', lead, {});
const inv = await call('POST', `/teams/${t.data.id}/invite`, member, { email: 'DEMO.LEAD@nitc.ac.in' });
check('captain invites (email case-insensitive)', inv.status === 201, `(${inv.status}) ${JSON.stringify(inv.data)}`);
await sleep(400);
check('invitee told in inbox', (await call('GET', '/inbox', lead)).data.data.some((i) => i.kind === 'team_invite'));
const invites = (await call('GET', '/teams/invites/pending', lead)).data;
const myInvite = invites.find((i) => i.team.id === t.data.id);
check('invite listed', !!myInvite && myInvite.invited_by === memberMe.name);

// Lead starts own team? They have a pending invite; joining another team must still be possible.
check('full team refuses more invites', (await call('POST', `/teams/${t.data.id}/invite`, member, { email: 'demo.lead@nitc.ac.in' })).status === 400);
check('only the invitee accepts', (await call('PATCH', `/teams/members/${myInvite.invite_id}/accept`, member)).status === 403);
check('invitee accepts', (await call('PATCH', `/teams/members/${myInvite.invite_id}/accept`, lead)).status === 200);
await sleep(400);
check('captain told someone joined', (await call('GET', '/inbox', member)).data.data.some((i) => i.kind === 'team_joined'));

const leadReg = await call('POST', '/registrations', lead, { eventId: ev.id });
check('teammate registers and lands in the team', leadReg.status === 201 && leadReg.data.team_id === t.data.id, JSON.stringify(leadReg.data?.team_id));
check('fake teamId refused', (await call('POST', '/registrations', member, { eventId: solo.id, teamId: t.data.id })).status === 400);

const view = (await call('GET', `/teams/event/${ev.id}/mine`, lead)).data;
const leadRow = view.members.find((m) => m.user_id === leadMe.id);
check('teammate sees the team', view.id === t.data.id && !view.is_captain && leadRow.status === 'ACCEPTED');
check('teammate leaves', (await call('DELETE', `/teams/members/${leadRow.id}`, lead)).status === 200);
check('their ticket is no longer in the team', (await call('GET', `/events/${ev.id}/registrations`, lead)).data.registrations.find((r) => r.user?.id === leadMe.id)?.team_id === null);
check('no team after leaving', (await call('GET', `/teams/event/${ev.id}/mine`, lead)).data === null);
const capRow = (await call('GET', `/teams/event/${ev.id}/mine`, member)).data.members.find((m) => m.is_captain);
check('captain ends the team', (await call('DELETE', `/teams/members/${capRow.id}`, member)).status === 200);
check('team gone', (await call('GET', `/teams/event/${ev.id}/mine`, member)).data === null);

// ── Waitlist
const full = (await call('POST', '/events', lead, { ...base, title: 'Tiny room', capacity: 1 })).data;
const first = await call('POST', '/registrations', lead, { eventId: full.id });
check('first seat taken', first.data?.status === 'CONFIRMED', first.data?.status);
const second = await call('POST', '/registrations', member, { eventId: full.id });
check('second person waitlisted', second.data?.position === 1, JSON.stringify(second.data));
const pos = (await call('GET', `/waitlist/my-position/${full.id}`, member)).data;
check('position shown with entry id', pos?.position === 1 && !!pos.id);
check('not waiting → null', (await call('GET', `/waitlist/my-position/${full.id}`, lead)).data === null);
const list = (await call('GET', `/waitlist/event/${full.id}`, lead)).data;
check('organiser sees the queue, trimmed', list.data[0]?.user?.email === 'demo.member@nitc.ac.in' && !('failed_login_attempts' in list.data[0].user));
check('member cannot see the queue', (await call('GET', `/waitlist/event/${full.id}`, member)).status === 403);
await call('POST', '/inbox/read', member, {});
const cancel = await call('DELETE', `/registrations/${first.data.id}`, lead);
check('first person cancels', cancel.status === 200, `(${cancel.status}) ${JSON.stringify(cancel.data).slice(0, 100)}`);
await sleep(500);
check('next in line promoted', (await call('GET', `/waitlist/my-position/${full.id}`, member)).data === null);
check('promoted person told', (await call('GET', '/inbox', member)).data.data.some((i) => i.kind === 'waitlist_promoted'));
