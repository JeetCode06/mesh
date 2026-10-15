// Public images and private documents.
import { API, call, check, login, sleep } from '../lib.mjs';
const t = await login('demo.lead@nitc.ac.in');
const auth = { authorization: 'Bearer ' + t };
const managed = (await (await fetch(API + '/events/managed', { headers: auth })).json()).data;
check('managed events include drafts and cancelled', managed.some((e) => e.status !== 'published'), `(${managed.length})`);

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const upload = async (path, bytes, type, name) => {
  const fd = new FormData();
  fd.append('file', new Blob([bytes], { type }), name);
  return fetch(API + path, { method: 'POST', headers: auth, body: fd });
};

const up = (await (await upload('/upload/image', png, 'image/png', 'p.png')).json()).data;
check('public upload returns an API file link', up.url.startsWith(API + '/files/public/'), up.url);
const redirect = await fetch(up.url, { redirect: 'manual' });
check('public file redirects to storage', redirect.status === 302);
const img = await fetch(up.url);
check('public image loads', img.status === 200 && (img.headers.get('content-type') ?? '').startsWith('image/'), `(${img.status} ${img.headers.get('content-type')})`);

const doc = (await (await upload('/upload/document', png, 'image/png', 'proof.png')).json()).data;
check('private upload is under /files/private', doc.url.includes('/files/private/'));
check('private file refuses anonymous', (await fetch(doc.url, { redirect: 'manual' })).status === 401);
check('private file opens when signed in', (await fetch(doc.url, { redirect: 'manual', headers: auth })).status === 302);

const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
check('pdf refused as a public image', (await upload('/upload/image', pdf, 'application/pdf', 'x.pdf')).status === 400);

const start = Date.now() + 86400e3 * 90 + Math.floor(Math.random() * 1e7);
const ev = await (await fetch(API + '/events', {
  method: 'POST',
  headers: { ...auth, 'content-type': 'application/json' },
  body: JSON.stringify({ clubId: managed[0].club_id, title: 'Poster test', capacity: 5, startTime: new Date(start).toISOString(), endTime: new Date(start + 7200e3).toISOString(), posterUrl: up.url }),
})).json();
check('event accepts its own poster link', ev.success === true, ev.message ?? '');
