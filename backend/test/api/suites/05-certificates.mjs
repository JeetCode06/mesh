// Certificate designs, issuing and public verification.
import { API, call, check, login, raw, sleep } from '../lib.mjs';
import { readFileSync } from 'node:fs';

const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const club = (await call('GET', '/clubs', lead)).data.data.find((c) => c.name === 'Demo Club');

const start = Date.now() + 30 * 60 * 1000;
const ev = await call('POST', '/events', lead, { clubId: club.id, title: `Cert test ${Date.now()}`, capacity: 0, startTime: new Date(start).toISOString(), endTime: new Date(start + 2 * 3600e3).toISOString(), venue: 'Lab', status: 'published' });
check('event starting soon', ev.status === 201, `(${ev.status} ${ev.data?.message ?? ''})`);
const reg = await call('POST', '/registrations', member, { eventId: ev.data.id });
check('member registered', reg.data?.status === 'CONFIRMED', `(${reg.data?.status ?? reg.data?.message})`);
const ci = await call('POST', `/scan/registrations/${reg.data.id}`, lead);
check('checked in by hand', ci.status === 201 || ci.status === 200, `(${ci.status} ${ci.data?.message ?? ''})`);

// A 400x300 PNG template, generated with sharp from the backend's deps.
const sharp = (await import('sharp')).default;
const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#fff8e7' } }).png().toBuffer();
const fd = new FormData();
fd.append('template', new Blob([png], { type: 'image/png' }), 'template.png');
fd.append('fields', JSON.stringify([
  { variable: 'student_name', x: 50, y: 120, fontSize: 24, color: '#000000', align: 'center', bold: true, width: 300 },
  { variable: 'certificate_id', x: 50, y: 260, fontSize: 10, align: 'center', width: 300 },
]));
const tpl = await call('POST', `/certificates/template/${ev.data.id}`, lead, fd);
check('template saved', tpl.status === 201, `(${tpl.status} ${tpl.data?.message ?? ''})`);

const fd2 = new FormData();
fd2.append('fields', JSON.stringify([{ variable: 'student_name', x: 60, y: 120, fontSize: 26, align: 'center', width: 300 }, { variable: 'certificate_id', x: 50, y: 260, fontSize: 10, align: 'center', width: 300 }]));
check('fields-only update keeps the artwork', (await call('POST', `/certificates/template/${ev.data.id}`, lead, fd2)).status === 201);
const fd3 = new FormData();
fd3.append('fields', JSON.stringify([{ variable: 'secret_field', x: 1, y: 1, fontSize: 10 }]));
check('unknown variable refused', (await call('POST', `/certificates/template/${ev.data.id}`, lead, fd3)).status === 400);

const preview = await raw(`/certificates/preview/${ev.data.id}`, lead);
const previewBytes = Buffer.from(await preview.arrayBuffer());
check('preview is a PDF', preview.status === 200 && previewBytes.subarray(0, 4).toString() === '%PDF', `(${preview.status})`);

const gen = await call('POST', '/certificates/generate', lead, { eventId: ev.data.id });
check('issuing queued', !!gen.data?.jobId, `(${gen.status} ${gen.data?.message ?? ''})`);
let status = '';
for (let i = 0; i < 30; i++) {
  status = (await call('GET', `/certificates/job/${gen.data.jobId}`, lead)).data?.status;
  if (status === 'completed' || status === 'failed') break;
  await sleep(1000);
}
check('issuing completed', status === 'completed', `(${status})`);

const mine = (await call('GET', '/certificates/my-certs', member)).data;
const cert = mine.find((c) => c.registration?.event?.id === ev.data.id);
check('member has the certificate with a code', !!cert?.verification_code, `(${cert?.verification_code})`);
const dl = await raw(`/certificates/${cert.id}/download`, member);
const dlBytes = Buffer.from(await dl.arrayBuffer());
check('member downloads the PDF', dl.status === 200 && dlBytes.subarray(0, 4).toString() === '%PDF');
check('others cannot download it', (await raw(`/certificates/${cert.id}/download`, lead)).status === 403);

const v = await call('GET', `/certificates/verify/${cert.verification_code.toLowerCase()}`);
check('code verifies signed out', v.data?.valid === true && v.data.issued_to === 'Demo Member', JSON.stringify(v.data));
await call('PATCH', `/certificates/${cert.id}/revoke`, lead, { revoked: true });
check('withdrawn certificate fails verification', (await call('GET', `/certificates/verify/${cert.verification_code}`)).data?.revoked === true);
check('unknown code', (await call('GET', '/certificates/verify/NOPE-123')).data?.valid === false);
