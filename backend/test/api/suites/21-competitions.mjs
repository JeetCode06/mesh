// Hackathons: entries, judges scoring by private link, winners as achievements.
import { call, check, newStudent, sleep } from '../lib.mjs';

const stamp = Date.now().toString(36);
const college = (tag, city) => ({ name: `${tag} College ${stamp}`, short_name: `${tag}${stamp.slice(-4)}`, city, state: 'Kerala' });
const host = await newStudent(`lead@h${stamp}.ac.in`, college('H', 'Kochi'));
const captain = await newStudent(`cap@t${stamp}.ac.in`, college('T', 'Thrissur'));
const mate = await newStudent(`mate@t${stamp}.ac.in`);
const solo = await newStudent(`solo@s${stamp}.ac.in`, college('S', 'Kannur'));
const stranger = await newStudent(`nobody@s${stamp}.ac.in`);

const club = (await call('POST', '/clubs', host, { name: `Hack Club ${stamp}`, description: 'Hacks.' })).data;
const start = Date.now() + 2 * 86400e3;
const ev = (await call('POST', '/events', host, {
  clubId: club.id, title: `Hackathon ${stamp}`, venue: 'Lab', status: 'published', audience: 'open', capacity: 0,
  allowTeams: true, maxTeamSize: 3, startTime: new Date(start).toISOString(), endTime: new Date(start + 86400e3).toISOString(),
})).data;

// ── Setting up
check('not a competition yet', (await call('GET', `/events/${ev.id}/competition`, captain)).data.competition === null);
const rubric = [{ label: 'Idea', max: 10 }, { label: 'Build', max: 20 }];
check('only organisers set it up', (await call('PUT', `/events/${ev.id}/competition`, captain, { rubric })).status === 403);
check('criteria need different names', (await call('PUT', `/events/${ev.id}/competition`, host, { rubric: [rubric[0], rubric[0]] })).status === 400);
const setup = await call('PUT', `/events/${ev.id}/competition`, host, { rubric });
check('the host makes it a competition', setup.status === 200 && setup.data.out_of === 30 && setup.data.competition.rubric.map((c) => c.id).join() === 'c1,c2', JSON.stringify(setup.data).slice(0, 160));
const reordered = await call('PUT', `/events/${ev.id}/competition`, host, { rubric: [rubric[1], rubric[0], { label: 'Demo', max: 5 }] });
check('criteria keep their ids when reordered', reordered.data.competition.rubric.map((c) => c.id).join() === 'c2,c1,c3' && reordered.data.out_of === 35);

// ── Entering
check('registering comes first', (await call('PUT', `/events/${ev.id}/submission`, solo, { title: 'Early bird' })).status === 403);
await call('POST', '/registrations', captain, { eventId: ev.id });
const team = (await call('POST', '/teams', captain, { eventId: ev.id, name: 'Null Pointers' })).data;
await call('POST', `/teams/${team.id}/invite`, captain, { email: `mate@t${stamp}.ac.in` });
const invite = (await call('GET', '/teams/invites/pending', mate)).data.find((i) => i.team.id === team.id);
await call('PATCH', `/teams/members/${invite.invite_id}/accept`, mate);
const mateReg = await call('POST', '/registrations', mate, { eventId: ev.id });
check('a team from another college registers', mateReg.status === 201 && mateReg.data.team_id === team.id);

check('links must be https', (await call('PUT', `/events/${ev.id}/submission`, captain, { title: 'Pager', links: ['http://x.dev'] })).status === 400);
check('files must be uploaded to Mesh', (await call('PUT', `/events/${ev.id}/submission`, captain, { title: 'Pager', file_url: 'https://evil.example/x.pdf' })).status >= 400);
const entered = await call('PUT', `/events/${ev.id}/submission`, captain, { title: 'Pager', summary: 'Alerts for hostels', links: ['https://github.com/np/pager'] });
check('the captain enters for the team', entered.status === 200 && entered.data.entry?.title === 'Pager' && entered.data.open === true, JSON.stringify(entered.data).slice(0, 160));
const mateView = (await call('GET', `/events/${ev.id}/competition`, mate)).data;
check('a teammate sees the same entry', mateView.registered && mateView.entry?.id === entered.data.entry.id);
const edited = await call('PUT', `/events/${ev.id}/submission`, mate, { title: 'Pager 2', links: ['https://github.com/np/pager'] });
check('a teammate edits it; still one entry', edited.data.entry.id === entered.data.entry.id && edited.data.entry.title === 'Pager 2');

await call('POST', '/registrations', solo, { eventId: ev.id });
const soloEntry = (await call('PUT', `/events/${ev.id}/submission`, solo, { title: 'Mess menu bot' })).data.entry;
check('someone entering alone has their own entry', soloEntry && soloEntry.id !== entered.data.entry.id);

// ── Judges
check('only organisers invite judges', (await call('POST', `/events/${ev.id}/judges`, captain, { name: 'Dr Rao', email: `rao@j${stamp}.org` })).status === 403);
const judgeA = await call('POST', `/events/${ev.id}/judges`, host, { name: 'Dr Rao', email: `Rao@j${stamp}.org` });
check('the host invites a judge, who gets a private link', judgeA.status === 201 && /\/judge\/[A-Za-z0-9_-]{20,}$/.test(judgeA.data.link));
check('the same judge twice is refused', (await call('POST', `/events/${ev.id}/judges`, host, { name: 'Dr Rao', email: `rao@j${stamp}.org` })).status === 409);
const judgeB = (await call('POST', `/events/${ev.id}/judges`, host, { name: 'Ms Iyer', email: `iyer@j${stamp}.org` })).data;
const tokenA = judgeA.data.link.split('/judge/')[1];
const tokenB = judgeB.link.split('/judge/')[1];

check('a made-up link is refused', (await call('GET', '/judging/notarealtokenatallreally')).status === 404);
const sheet = await call('GET', `/judging/${tokenA}`);
check('the judge sees the rubric and every entry, without an account', sheet.status === 200 && sheet.data.rubric.length === 3 && sheet.data.entries.length === 2);
check('entrants stay anonymous to judges', !JSON.stringify(sheet.data.entries).includes('Null Pointers'));

const pager = entered.data.entry.id;
check('marks over the maximum are refused', (await call('PUT', `/judging/${tokenA}/scores/${pager}`, undefined, { marks: { c1: 11, c2: 20, c3: 5 } })).status === 400);
check('every criterion needs a mark', (await call('PUT', `/judging/${tokenA}/scores/${pager}`, undefined, { marks: { c1: 5 } })).status === 400);
const scored = await call('PUT', `/judging/${tokenA}/scores/${pager}`, undefined, { marks: { c1: 9, c2: 18, c3: 4 }, comment: 'Solid' });
check('the judge scores an entry', scored.status === 200 && Number(scored.data.entries.find((e) => e.id === pager).my_score.total) === 31);
await call('PUT', `/judging/${tokenA}/scores/${soloEntry.id}`, undefined, { marks: { c1: 6, c2: 10, c3: 2 } });
await call('PUT', `/judging/${tokenB}/scores/${pager}`, undefined, { marks: { c1: 7, c2: 16, c3: 4 } });
await call('PUT', `/judging/${tokenB}/scores/${soloEntry.id}`, undefined, { marks: { c1: 8, c2: 12, c3: 3 } });

const board = (await call('GET', `/events/${ev.id}/competition/manage`, host)).data;
check('organisers see entries ranked by average', board.entries[0].id === pager && board.entries[0].average === 29 && board.entries[1].average === 20.5, JSON.stringify(board.entries.map((e) => e.average)));
check('with who entered and how many judged', board.entries[0].entrant === 'Null Pointers' && board.entries[0].judged_by === 2 && board.judges.every((j) => j.scored === 2));
check('participants cannot see the board', (await call('GET', `/events/${ev.id}/competition/manage`, captain)).status === 403);

// ── Results
check('nothing published yet', (await call('GET', `/events/${ev.id}/results`)).data.published === false);
check('awards must be for entries here', (await call('POST', `/events/${ev.id}/results`, host, { awards: [{ submission_id: club.id, title: 'Winner' }] })).status === 400);
const published = await call('POST', `/events/${ev.id}/results`, host, {
  awards: [{ submission_id: pager, title: 'Winner', rank: 1 }, { submission_id: soloEntry.id, title: 'Runner-up', rank: 2 }],
});
check('the host publishes the winners', published.status === 201 && published.data.published && published.data.awards[0].entry.team === 'Null Pointers');
check('the whole team is credited', published.data.awards[0].people.length === 2);
const pub = (await call('GET', `/events/${ev.id}/results`)).data;
check('anyone sees the results, signed out too', pub.awards.map((a) => a.title).join() === 'Winner,Runner-up');
await sleep(400);
check('winners are told in their inbox', (await call('GET', '/inbox', mate)).data.data.some((i) => i.kind === 'achievement'));
check('scores are final after results', (await call('PUT', `/judging/${tokenA}/scores/${pager}`, undefined, { marks: { c1: 1, c2: 1, c3: 1 } })).status === 409);
check('and entries are closed', (await call('PUT', `/events/${ev.id}/submission`, captain, { title: 'Too late' })).status === 400);
check('the rubric is fixed', (await call('PUT', `/events/${ev.id}/competition`, host, { rubric })).status === 409);
const again = await call('POST', `/events/${ev.id}/results`, host, { awards: [{ submission_id: soloEntry.id, title: 'Winner', rank: 1 }] });
check('publishing again replaces the awards', again.data.awards.length === 1 && again.data.awards[0].entry.title === 'Mess menu bot');

// ── Deadlines and removing judges
const ev2 = (await call('POST', '/events', host, { clubId: club.id, title: `Quiz ${stamp}`, venue: 'Hall', status: 'published', audience: 'open', capacity: 0, startTime: new Date(start).toISOString(), endTime: new Date(start + 3600e3).toISOString() })).data;
await call('PUT', `/events/${ev2.id}/competition`, host, { rubric, submissions_close_at: new Date(Date.now() - 60e3).toISOString() });
await call('POST', '/registrations', stranger, { eventId: ev2.id });
check('entries close at the deadline', (await call('PUT', `/events/${ev2.id}/submission`, stranger, { title: 'Late' })).status === 400);
const j2 = (await call('POST', `/events/${ev2.id}/judges`, host, { name: 'Dr Rao', email: `rao@j${stamp}.org` })).data;
check('a judge link only opens its own event', (await call('PUT', `/judging/${j2.link.split('/judge/')[1]}/scores/${pager}`, undefined, { marks: { c1: 1, c2: 1 } })).status === 404);
await call('DELETE', `/events/${ev2.id}/judges/${j2.id}`, host);
check('a removed judge’s link stops working', (await call('GET', `/judging/${j2.link.split('/judge/')[1]}`)).status === 404);
