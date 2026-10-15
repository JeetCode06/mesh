// Paperwork kits, letters, signed copies and readiness.
import { API, call, check, login, sleep } from '../lib.mjs';
const DAY = 86400e3;

const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const memberMe = (await call('GET', '/auth/me', member)).data;
const demo = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');
const ev = (await call('GET', '/events/managed', lead)).data.find((e) => e.title === 'Line Follower Challenge');

// ── Start clean: earlier runs' items and kits
for (const i of (await call('GET', `/events/${ev.id}/paperwork`, lead)).data.items) await call('DELETE', `/paperwork/${i.id}`, lead);
for (const k of (await call('GET', `/clubs/${demo.id}/paperwork-kits`, lead)).data.club) await call('DELETE', `/paperwork-kits/${k.id}`, lead);

// ── Kits
const kits = await call('GET', `/clubs/${demo.id}/paperwork-kits`, lead);
check('college kits listed', kits.data?.college?.length === 2 && kits.data.college[0].items.length === 4, JSON.stringify(kits.data?.college?.map((k) => k.name)));
check('letter fields listed', kits.data.letter_fields.includes('event.title'));
check('members cannot manage kits', (await call('GET', `/clubs/${demo.id}/paperwork-kits`, member)).status === 403);
check('broken letter refused', (await call('POST', `/clubs/${demo.id}/paperwork-kits`, lead, { name: 'Bad', items: [{ title: 'X', signer: 'Y', letter: 'Hi {{#each}}' }] })).status === 400);
const kit = await call('POST', `/clubs/${demo.id}/paperwork-kits`, lead, { name: 'Lab session', description: 'Workshops in the ECE lab', items: [{ title: 'Lab access', signer: 'Lab in-charge', lead_days: 4, letter: 'Dear {{signer}}, {{club.name}} needs the lab on {{event.date}}.' }] });
check('club kit created', kit.status === 201 && kit.data.items[0].lead_days === 4);

// ── Apply to an event
const applied = await call('POST', `/events/${ev.id}/paperwork/apply-kit`, lead, { kit_id: 'college:0' });
const items = applied.data?.items ?? [];
check('college kit applied', items.length === 4, `(${applied.status}) ${items.map((i) => i.title).join(', ')}`);
const perm = items.find((i) => i.title === 'Event permission');
check('due a week before the start', perm && Math.abs(new Date(perm.due_at).getTime() - (new Date(ev.start_time).getTime() - 7 * DAY)) < 1000);
check('optional item kept optional', items.find((i) => i.title === 'Department approval')?.mandatory === false);
check('applying again adds nothing', (await call('POST', `/events/${ev.id}/paperwork/apply-kit`, lead, { kit_id: 'college:0' })).data.items.length === 4);
check('club kit applies too', (await call('POST', `/events/${ev.id}/paperwork/apply-kit`, lead, { kit_id: kit.data.id })).data.items.length === 5);
const one = await call('POST', `/events/${ev.id}/paperwork`, lead, { title: 'Sound system', signer: 'Electrical section', lead_days: 1 });
check('single item added', one.status === 201 && one.data.mandatory === true);
const summary0 = (await call('GET', `/events/${ev.id}/paperwork`, lead)).data.summary;
check('readiness 0/6', summary0.total === 6 && summary0.signed === 0, JSON.stringify(summary0));

// ── Assign and chase
await call('POST', '/inbox/read', member, {});
const asg = await call('PATCH', `/paperwork/${perm.id}`, lead, { assignee_id: memberMe.id });
check('assigned to member', asg.data?.assignee?.id === memberMe.id);
await sleep(400);
const note = (await call('GET', '/inbox', member)).data.data.find((i) => i.kind === 'paperwork_assigned');
check('member told, linked to the event page', note?.link === `/events/${ev.id}`, note?.link);
const theirs = (await call('GET', `/events/${ev.id}/paperwork`, member)).data;
check('member sees the list but cannot manage', theirs.can_manage === false && theirs.items.length === 6);

const pdfRes = await fetch(`${API}/paperwork/${perm.id}/letter`, { headers: { authorization: `Bearer ${member}` } });
const pdf = Buffer.from(await pdfRes.arrayBuffer());
check('assignee downloads the letter PDF', pdfRes.status === 200 && pdf.subarray(0, 4).toString() === '%PDF', `(${pdfRes.status}) ${pdfRes.headers.get('content-disposition')}`);
check('printing marks it letter-ready', (await call('GET', `/events/${ev.id}/paperwork`, lead)).data.items.find((i) => i.id === perm.id).status === 'letter_ready');
const noLetter = items.find((i) => i.title === 'Department approval');
check('items without a letter say so', (await call('GET', `/paperwork/${noLetter.id}/letter`, lead)).status === 400);
check('unassigned members cannot print', (await call('GET', `/paperwork/${noLetter.id}/letter`, member)).status === 403);

check('assignee cannot change the signer', (await call('PATCH', `/paperwork/${perm.id}`, member, { signer: 'Nobody' })).status === 403);
check('assignee cannot touch others’ items', (await call('PATCH', `/paperwork/${noLetter.id}`, member, { status: 'signed' })).status === 403);
check('outside links refused as signed copies', (await call('PATCH', `/paperwork/${perm.id}`, member, { signed_scan_url: 'https://example.com/x.pdf' })).status === 400);

const fd = new FormData();
fd.append('file', new Blob([pdf], { type: 'application/pdf' }), 'signed.pdf');
const up = await fetch(`${API}/upload/document`, { method: 'POST', headers: { authorization: `Bearer ${member}` }, body: fd });
const scanUrl = (await up.json()).data?.url;
check('signed scan uploaded', up.status === 201 && !!scanUrl, scanUrl);
const signed = await call('PATCH', `/paperwork/${perm.id}`, member, { signed_scan_url: scanUrl, status: 'signed', notes: 'Signed by Dr. X in her cabin.' });
check('assignee marks it signed with the scan', signed.data?.status === 'signed' && !!signed.data.signed_at && signed.data.signed_scan_url === scanUrl);
const summary1 = (await call('GET', `/events/${ev.id}/paperwork`, lead)).data.summary;
check('readiness moves to 1/6', summary1.signed === 1 && summary1.mandatory_signed === 1, JSON.stringify(summary1));

// ── Private file links
const link = await call('GET', `${scanUrl}?link=1`, lead);
check('signed-in users get a short-lived link', link.status === 200 && /^https?:\/\//.test(link.data?.url ?? ''), link.data?.url?.slice(0, 60));
const fileRes = await fetch(link.data.url);
check('the link opens the file', fileRes.status === 200 && Buffer.from(await fileRes.arrayBuffer()).subarray(0, 4).toString() === '%PDF');
check('signed-out users cannot', (await call('GET', `${scanUrl}?link=1`, null)).status === 401);

// ── Tidy up and toggles
check('lead removes an item', (await call('DELETE', `/paperwork/${one.data.id}`, lead)).status === 204);
check('member cannot remove items', (await call('DELETE', `/paperwork/${noLetter.id}`, member)).status === 403);
check('lead deletes the club kit', (await call('DELETE', `/paperwork-kits/${kit.data.id}`, lead)).status === 204);
check('event keeps the kit’s items', (await call('GET', `/events/${ev.id}/paperwork`, lead)).data.items.some((i) => i.title === 'Lab access'));
const cl = (await call('GET', `/clubs/${demo.id}`, lead)).data;
await call('PATCH', `/clubs/${demo.id}/settings`, lead, { ...cl.settings, modules: { ...cl.settings.modules, paperwork: false } });
check('paperwork off refuses new items', (await call('POST', `/events/${ev.id}/paperwork`, lead, { title: 'X', signer: 'Y' })).status === 400);
await call('PATCH', `/clubs/${demo.id}/settings`, lead, { ...cl.settings, modules: { ...cl.settings.modules, paperwork: true } });
