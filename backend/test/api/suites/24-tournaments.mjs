// Sports: knockout brackets and leagues, scored live, winners as achievements.
import { call, check, newStudent, sleep } from '../lib.mjs';

const stamp = Date.now().toString(36);
const host = await newStudent(`lead@sp${stamp}.ac.in`, { name: `Sports College ${stamp}`, short_name: `SP${stamp.slice(-4)}`, city: 'Chennai', state: 'Tamil Nadu' });
const volunteer = await newStudent(`vol@sp${stamp}.ac.in`);
const stranger = await newStudent(`nobody@sp${stamp}.ac.in`);
const players = [];
for (let i = 1; i <= 5; i++) players.push(await newStudent(`p${i}@sp${stamp}.ac.in`));

const club = (await call('POST', '/clubs', host, { name: `Sports Club ${stamp}`, description: 'Games.' })).data;
await call('POST', `/clubs/${club.id}/join`, volunteer);
const volId = (await call('GET', '/auth/me', volunteer)).data.id;
await call('PATCH', `/clubs/${club.id}/members/${volId}/role`, host, { role: 'volunteer' });
const start = Date.now() + 86400e3;
const base = { clubId: club.id, venue: 'Ground', status: 'published', audience: 'open', capacity: 0, startTime: new Date(start).toISOString(), endTime: new Date(start + 2 * 86400e3).toISOString() };

// ── A knockout
const chess = (await call('POST', '/events', host, { ...base, title: `Chess open ${stamp}` })).data;
check('nothing to see before set-up', (await call('GET', `/events/${chess.id}/tournament`)).data.tournament === null);
check('only organisers set up a tournament', (await call('PUT', `/events/${chess.id}/tournament`, volunteer, { format: 'knockout' })).status === 403);
const setup = await call('PUT', `/events/${chess.id}/tournament`, host, { format: 'knockout', sport: 'Chess' });
check('the host makes it a knockout', setup.status === 200 && setup.data.tournament.format === 'knockout' && setup.data.rounds.length === 0);
check('one entrant is not enough for a draw', (await call('POST', `/events/${chess.id}/tournament/draw`, host, {})).status === 400);
for (const p of players) await call('POST', '/registrations', p, { eventId: chess.id });
check('organisers see who would be drawn', (await call('GET', `/events/${chess.id}/tournament`, host)).data.candidates?.length === 5);

const drawn = (await call('POST', `/events/${chess.id}/tournament/draw`, host, { shuffle: true })).data;
check('the draw makes a bracket for five', drawn.entrants.length === 5 && drawn.rounds.map((r) => r.name).join() === 'Quarter-finals,Semi-finals,Final', drawn.rounds.map((r) => r.name).join());
const r1 = drawn.rounds[0].matches;
check('three byes go straight through', r1.filter((m) => m.bye && m.status === 'finished').length === 3);
check('bye winners wait in the next round', drawn.rounds[1].matches.flatMap((m) => [m.home, m.away]).filter(Boolean).length === 3);

const real = r1.find((m) => !m.bye);
const score = (m, body, who = volunteer) => call('PUT', `/matches/${m.id}/score`, who, body);
check('people outside the club cannot keep score', (await score(real, { home_score: 1, away_score: 0, status: 'live' }, stranger)).status === 403);
const live = await score(real, { home_score: 0, away_score: 0, status: 'live' });
check('a volunteer starts the match live', live.status === 200 && live.data.rounds[0].matches.find((m) => m.id === real.id).status === 'live');
check('a level knockout needs a tiebreak', (await score(real, { home_score: 1, away_score: 1, status: 'finished' })).status === 400);
const done = (await score(real, { home_score: 1, away_score: 1, status: 'finished', winner: 'away' })).data;
const through = done.rounds[0].matches.find((m) => m.id === real.id);
check('the winner goes through on the tiebreak', through.winner_id === real.away.id && done.rounds[1].matches.some((m) => m.home?.id === real.away.id || m.away?.id === real.away.id));
check('the draw is fixed once matches are played', (await call('POST', `/events/${chess.id}/tournament/draw`, host, {})).status === 409);
check('no winners before the final', (await call('POST', `/events/${chess.id}/tournament/finish`, host)).status === 400);

// Play on: the home side wins every remaining match.
const semi = done.rounds[1].matches.find((m) => m.home?.id === real.away.id || m.away?.id === real.away.id);
await score(semi, { home_score: 0, away_score: 0, status: 'live' });
check('a result is fixed once the next match starts', (await score(real, { home_score: 2, away_score: 0, status: 'finished' })).status === 409);
for (let guard = 0; guard < 6; guard++) {
  const state = (await call('GET', `/events/${chess.id}/tournament`)).data;
  const next = state.rounds.flatMap((r) => r.matches).find((m) => m.home && m.away && m.status !== 'finished');
  if (!next) break;
  await score(next, { home_score: 2, away_score: 1, status: 'finished' }, host);
}
const fin = await call('POST', `/events/${chess.id}/tournament/finish`, host);
check('the host declares the winners after the final', fin.status === 201 && fin.data.awards.map((a) => a.title).join() === 'Champions, Chess,Runners-up, Chess', JSON.stringify(fin.data.awards));
const final = fin.data.rounds[2].matches[0];
const champ = fin.data.entrants.find((e) => e.id === final.winner_id);
const champToken = players[(await Promise.all(players.map((p) => call('GET', '/auth/me', p)))).findIndex((r) => r.data.name === champ.name)];
await sleep(400);
check('the champion is told and it is on their profile', (await call('GET', '/inbox', champToken)).data.data.some((i) => i.kind === 'achievement'));
check('scores are final afterwards', (await score(final, { home_score: 0, away_score: 5, status: 'finished' }, host)).status === 409);
check('anyone sees the bracket, signed out too', (await call('GET', `/events/${chess.id}/tournament`)).status === 200);

// ── A league of teams
const football = (await call('POST', '/events', host, { ...base, title: `Football league ${stamp}`, allowTeams: true, maxTeamSize: 5 })).data;
await call('PUT', `/events/${football.id}/tournament`, host, { format: 'league', sport: 'Football' });
for (const [i, p] of players.slice(0, 3).entries()) {
  await call('POST', '/registrations', p, { eventId: football.id });
  await call('POST', '/teams', p, { eventId: football.id, name: `FC ${i + 1}` });
}
const league = (await call('POST', `/events/${football.id}/tournament/draw`, host, {})).data;
check('a league of three teams: three matchdays, one match each', league.entrants.map((e) => e.name).join() === 'FC 1,FC 2,FC 3' && league.rounds.length === 3 && league.rounds.every((r) => r.matches.length === 1));
check('with an empty table', league.standings.length === 3 && league.standings.every((r) => r.played === 0));
const games = league.rounds.flatMap((r) => r.matches);
const fc = (n) => league.entrants.find((e) => e.name === `FC ${n}`).id;
const result = (m, h, a) => score(m, { home_score: h, away_score: a, status: 'finished' }, host);
// FC 1 beats everyone; FC 2 and FC 3 draw.
for (const m of games) {
  const pair = [m.home.id, m.away.id];
  if (pair.includes(fc(1))) await result(m, m.home.id === fc(1) ? 3 : 0, m.home.id === fc(1) ? 0 : 3);
  else if (m === games.at(-1)) break;
  else await result(m, 1, 1);
}
const midway = (await call('GET', `/events/${football.id}/tournament`)).data;
check('no winners until every match is played', midway.rounds.flatMap((r) => r.matches).some((m) => m.status !== 'finished') ? (await call('POST', `/events/${football.id}/tournament/finish`, host)).status === 400 : true);
for (const m of midway.rounds.flatMap((r) => r.matches).filter((x) => x.status !== 'finished')) await result(m, 1, 1);
const table = (await call('GET', `/events/${football.id}/tournament`)).data.standings;
check('the table ranks by points', table[0].name === 'FC 1' && table[0].points === 6 && table[1].points === 1, JSON.stringify(table.map((r) => [r.name, r.points])));
check('a level league match is fine', table[1].drawn === 1);
const leagueEnd = await call('POST', `/events/${football.id}/tournament/finish`, host);
check('the league crowns its top three', leagueEnd.data.awards.length === 3 && leagueEnd.data.awards[0].title === 'Champions, Football');

// ── One kind of contest per event
const quiz = (await call('POST', '/events', host, { ...base, title: `Quiz ${stamp}` })).data;
await call('PUT', `/events/${quiz.id}/competition`, host, { rubric: [{ label: 'Answers', max: 10 }] });
check('a competition cannot also be a tournament', (await call('PUT', `/events/${quiz.id}/tournament`, host, { format: 'league' })).status === 409);
check('nor the other way round', (await call('PUT', `/events/${chess.id}/competition`, host, { rubric: [{ label: 'x', max: 1 }] })).status === 409);
