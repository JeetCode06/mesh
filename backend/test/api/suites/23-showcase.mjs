// Club pages built from blocks, and achievements on club, college and personal pages.
import { API, call, check, newStudent } from '../lib.mjs';

const stamp = Date.now().toString(36);
const short = `SH${stamp.slice(-4)}`;
const lead = await newStudent(`lead@sh${stamp}.ac.in`, { name: `Show College ${stamp}`, short_name: short, city: 'Kochi', state: 'Kerala' });
const member = await newStudent(`member@sh${stamp}.ac.in`);
const outsider = await newStudent(`out@sh${stamp}.ac.in`);
const memberId = (await call('GET', '/auth/me', member)).data.id;
const outsiderId = (await call('GET', '/auth/me', outsider)).data.id;
const club = (await call('POST', '/clubs', lead, { name: `Robotics ${stamp}`, description: 'We build robots.' })).data;
await call('POST', `/clubs/${club.id}/join`, member);
const slug = (await call('GET', `/clubs/${club.id}`)).data.college.slug;

// ── The default page
const first = await call('GET', `/clubs/${club.id}/page`);
check('anyone sees a club page, signed out too', first.status === 200 && first.data.blocks.map((b) => b.type).join() === 'about,events,achievements' && !first.data.customised && !first.data.can_edit, JSON.stringify(first.data).slice(0, 160));
check('the core team may edit it', (await call('GET', `/clubs/${club.id}/page`, lead)).data.can_edit === true);
check('members may not', (await call('GET', `/clubs/${club.id}/page`, member)).data.can_edit === false);

// ── Building it
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const fd = new FormData();
fd.append('file', new Blob([png], { type: 'image/png' }), 'robot.png');
const photo = (await (await fetch(API + '/upload/image', { method: 'POST', headers: { authorization: 'Bearer ' + lead }, body: fd })).json()).data.url;

const blocks = [
  { id: 'hello', type: 'text', title: 'Who we are', body: 'Since 2019.' },
  { id: 'nums', type: 'stats', items: [{ value: '120+', label: 'Members' }, { value: '14', label: 'Robots' }] },
  { id: 'wins', type: 'achievements', title: 'Trophies' },
  { id: 'team', type: 'team' },
  { id: 'pics', type: 'gallery', items: [{ image_url: photo, label: 'Our first bot' }] },
  { id: 'money', type: 'sponsors', items: [{ label: 'Acme', url: 'https://acme.example' }] },
  { id: 'web', type: 'links', items: [{ label: 'GitHub', url: 'https://github.com/robotics' }] },
  { id: 'secret', type: 'text', body: 'Draft notes', hidden: true },
];
const save = (body, who = lead) => call('PUT', `/clubs/${club.id}/page`, who, { blocks: body });
check('members cannot change the page', (await save(blocks, member)).status === 403);
check('unknown blocks are refused', (await save([{ id: 'x', type: 'marquee' }])).status === 400);
check('every block needs its own id', (await save([{ id: 'a', type: 'about' }, { id: 'a', type: 'events' }])).status === 400);
check('images must be uploaded to Mesh', (await save([{ id: 'g', type: 'gallery', items: [{ image_url: 'https://tracker.example/pixel.png' }] }])).status === 400);
check('links must be https', (await save([{ id: 'l', type: 'links', items: [{ label: 'Site', url: 'http://robotics.example' }] }])).status === 400);
check('up to 20 blocks', (await save(Array.from({ length: 21 }, (_, i) => ({ id: `t${i}`, type: 'text', body: 'x' })))).status === 400);
const saved = await save(blocks);
check('the core team arranges the page', saved.status === 200 && saved.data.customised && saved.data.blocks.length === 8, JSON.stringify(saved.data).slice(0, 200));

const pub = (await call('GET', `/clubs/${club.id}/page`)).data;
check('blocks show in the order chosen', pub.blocks.map((b) => b.id).join() === 'hello,nums,wins,team,pics,money,web');
check('hidden blocks stay off the public page', !pub.blocks.some((b) => b.id === 'secret'));
check('the team block lists leads and core team', pub.team?.length === 1 && pub.team[0].role === 'lead');

// ── Achievements by hand
const base = { title: 'Winner', event_name: 'National Robocon 2026', awarded_on: '2026-09-12', rank: 1, proof_url: 'https://robocon.example/results' };
check('only the core team adds achievements', (await call('POST', `/clubs/${club.id}/achievements`, member, base)).status === 403);
check('only club members can be named', (await call('POST', `/clubs/${club.id}/achievements`, lead, { ...base, user_ids: [outsiderId] })).status === 400);
const added = await call('POST', `/clubs/${club.id}/achievements`, lead, { ...base, description: 'Line follower', user_ids: [memberId] });
check('a lead adds a win from outside Mesh', added.status === 201 && added.data.event_name === 'National Robocon 2026' && added.data.people[0]?.id === memberId, JSON.stringify(added.data).slice(0, 160));
check("it shows on the club's page", (await call('GET', `/clubs/${club.id}/page`)).data.achievements.some((a) => a.id === added.data.id));
check('on the person’s achievements', (await call('GET', `/people/${memberId}/achievements`, outsider)).data.some((a) => a.id === added.data.id));
check('and on the college page', (await call('GET', `/colleges/${slug}/achievements`)).data.some((a) => a.id === added.data.id));
const edited = await call('PATCH', `/achievements/${added.data.id}`, lead, { title: 'Champions' });
check('the club edits it', edited.data.title === 'Champions');

// ── Wins at competitions on Mesh
const host = await newStudent(`host@hx${stamp}.ac.in`, { name: `Host College ${stamp}`, short_name: `HX${stamp.slice(-4)}`, city: 'Pune', state: 'Maharashtra' });
const hostClub = (await call('POST', '/clubs', host, { name: `Hack Host ${stamp}`, description: 'Hosts.' })).data;
const start = Date.now() + 2 * 86400e3;
const ev = (await call('POST', '/events', host, { clubId: hostClub.id, title: `Botathon ${stamp}`, venue: 'Lab', status: 'published', audience: 'open', capacity: 0, startTime: new Date(start).toISOString(), endTime: new Date(start + 86400e3).toISOString() })).data;
await call('PUT', `/events/${ev.id}/competition`, host, { rubric: [{ label: 'Build', max: 10 }] });
await call('POST', '/registrations', member, { eventId: ev.id });
const entry = (await call('PUT', `/events/${ev.id}/submission`, member, { title: 'Sweepbot' })).data.entry;
await call('POST', `/events/${ev.id}/results`, host, { awards: [{ submission_id: entry.id, title: 'Winner', rank: 1 }] });

const mine = (await call('GET', `/people/${memberId}/achievements`, member)).data.find((a) => a.from_competition);
check('a competition win belongs to the winner, not the host club', mine && mine.club === null && mine.awarded_by?.id === hostClub.id && mine.event?.title === `Botathon ${stamp}`);
check('the winner’s club can see it to add', (await call('GET', `/clubs/${club.id}/achievements/claimable`, lead)).data.some((a) => a.id === mine.id));
check('other clubs cannot take it', (await call('POST', `/achievements/${mine.id}/credit`, host, { club_id: hostClub.id })).status === 403);
const credited = await call('POST', `/achievements/${mine.id}/credit`, lead, { club_id: club.id });
check('the club puts it on its page', credited.status === 201 && credited.data.club?.id === club.id);
const tweak = (await call('PATCH', `/achievements/${mine.id}`, lead, { title: 'Grand champion', description: 'Beat 40 teams' })).data;
check('the club adds words but keeps the published award', tweak.title === 'Winner' && tweak.description === 'Beat 40 teams');
await call('POST', `/events/${ev.id}/results`, host, { awards: [{ submission_id: entry.id, title: 'Winner', rank: 1 }] });
check('it stays on the page when results are published again', (await call('GET', `/clubs/${club.id}/achievements`)).data.some((a) => a.from_competition));

// ── Taking things off
const off = (await call('GET', `/clubs/${club.id}/achievements`)).data.find((a) => a.from_competition);
await call('DELETE', `/achievements/${off.id}`, lead);
check('taking a competition win off the page keeps it for the winner', !(await call('GET', `/clubs/${club.id}/achievements`)).data.some((a) => a.from_competition) && (await call('GET', `/people/${memberId}/achievements`, member)).data.some((a) => a.from_competition));
check('members cannot delete', (await call('DELETE', `/achievements/${added.data.id}`, member)).status === 403);
await call('DELETE', `/achievements/${added.data.id}`, lead);
check('one added by hand is deleted', !(await call('GET', `/people/${memberId}/achievements`, member)).data.some((a) => a.id === added.data.id));
