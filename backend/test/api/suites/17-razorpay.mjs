// Razorpay payments: Checkout, the webhook, refunds and late payments.
//
// The test API talks to a stand-in Razorpay served here, so the whole path
// runs: orders, Checkout's signature, fetching the payment, the signed
// webhook, refunds.
import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { call, check, login, sleep } from '../lib.mjs';

const KEY_SECRET = process.env.MESH_TEST_RAZORPAY_KEY_SECRET;
const WEBHOOK_SECRET = process.env.MESH_TEST_RAZORPAY_WEBHOOK_SECRET;
const id = (prefix) => `${prefix}_${randomBytes(7).toString('hex')}`;

// ── The stand-in Razorpay API
const orders = new Map();
const payments = new Map();
const refunds = [];
const seen = [];
const server = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : {};
    const auth = Buffer.from((req.headers.authorization ?? '').replace('Basic ', ''), 'base64').toString();
    seen.push({ method: req.method, path: req.url, auth, body });
    const send = (status, data) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    if (auth !== `rzp_test_mesh:${KEY_SECRET}`) return send(401, { error: { description: 'bad key' } });

    let m;
    if (req.method === 'POST' && req.url === '/v1/orders') {
      const order = { id: id('order'), entity: 'order', amount: body.amount, currency: body.currency, receipt: body.receipt, status: 'created' };
      orders.set(order.id, order);
      return send(200, order);
    }
    if (req.method === 'GET' && (m = req.url.match(/^\/v1\/orders\/([^/]+)$/))) {
      return orders.has(m[1]) ? send(200, orders.get(m[1])) : send(404, { error: { description: 'no order' } });
    }
    if (req.method === 'GET' && (m = req.url.match(/^\/v1\/payments\/([^/]+)$/))) {
      return payments.has(m[1]) ? send(200, payments.get(m[1])) : send(404, { error: { description: 'no payment' } });
    }
    if (req.method === 'POST' && (m = req.url.match(/^\/v1\/payments\/([^/]+)\/capture$/))) {
      const p = payments.get(m[1]);
      p.status = 'captured';
      return send(200, p);
    }
    if (req.method === 'POST' && (m = req.url.match(/^\/v1\/payments\/([^/]+)\/refund$/))) {
      const refund = { id: id('rfnd'), payment_id: m[1], amount: payments.get(m[1])?.amount };
      refunds.push(refund);
      return send(200, refund);
    }
    send(404, { error: { description: `not in the stand-in: ${req.method} ${req.url}` } });
  });
});
await new Promise((r) => server.listen(Number(process.env.MESH_TEST_RAZORPAY_PORT), 'localhost', r));

/** What Checkout does: the payer pays, Razorpay signs order|payment. */
function pay(orderId, { amount, status = 'captured' } = {}) {
  const order = orders.get(orderId);
  const payment = { id: id('pay'), entity: 'payment', order_id: orderId, amount: amount ?? order.amount, currency: 'INR', status };
  payments.set(payment.id, payment);
  order.status = 'paid';
  const signature = createHmac('sha256', KEY_SECRET).update(`${orderId}|${payment.id}`).digest('hex');
  return { order_id: orderId, payment_id: payment.id, signature };
}

/** Razorpay's payment.captured webhook, signed. */
async function webhook(paymentId, { secret = WEBHOOK_SECRET } = {}) {
  const payment = payments.get(paymentId);
  const body = JSON.stringify({
    entity: 'event',
    event: 'payment.captured',
    event_id: id('evt'),
    created_at: Math.floor(Date.now() / 1000),
    payload: { payment: { entity: payment } },
  });
  const res = await fetch(`${process.env.MESH_API_URL}/payments/razorpay/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-razorpay-signature': createHmac('sha256', secret).update(body).digest('hex') },
    body,
  });
  return res.status;
}

const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const demo = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');
const hack = (await call('GET', '/events/managed', lead)).data.find((e) => e.title === 'Weekend Hackathon');
const price = Math.round(Number(hack.price) * 100);

// Razorpay is used when the club has no UPI ID of its own.
const settings = (await call('GET', `/clubs/${demo.id}`, lead)).data.settings;
await call('PATCH', `/clubs/${demo.id}/settings`, lead, { ...settings, upi_id: undefined, modules: { ...settings.modules, funds: false } });
const cleanUp = async () => {
  for (const tok of [lead, member]) {
    const mine = (await call('GET', '/registrations/my-tickets?limit=100', tok)).data.data.filter((r) => r.event.id === hack.id && r.status !== 'CANCELLED');
    for (const r of mine) await call('DELETE', `/registrations/${r.id}`, tok);
  }
};
await cleanUp();

try {
  // ── Checkout in the browser
  const before = (await call('GET', `/events/${hack.id}`, lead)).data.registered_count;
  const reg = (await call('POST', '/registrations', member, { eventId: hack.id })).data;
  check('paid registration waits for Razorpay', reg.payment_method === 'RAZORPAY' && reg.status === 'PENDING', `${reg.payment_method} ${reg.status}`);

  const order = await call('POST', '/payments/razorpay/order', member, { registrationId: reg.id });
  check('member gets an order for the event price', order.status === 201 && order.data.amount === price && order.data.key_id === 'rzp_test_mesh' && orders.has(order.data.order_id), JSON.stringify(order.data));
  check('Mesh asked Razorpay with its keys, in paise', seen.some((s) => s.path === '/v1/orders' && s.body.amount === price));
  check('asking again reuses the open order', (await call('POST', '/payments/razorpay/order', member, { registrationId: reg.id })).data.order_id === order.data.order_id);
  check('nobody else can pay for it', (await call('POST', '/payments/razorpay/order', lead, { registrationId: reg.id })).status === 403);

  const result = pay(order.data.order_id);
  check('a forged signature is refused', (await call('POST', '/payments/razorpay/verify', member, { ...result, signature: 'f'.repeat(64) })).status === 400);
  check('someone else can’t claim the payment', (await call('POST', '/payments/razorpay/verify', lead, result)).status === 404);
  const verified = await call('POST', '/payments/razorpay/verify', member, result);
  check('Checkout’s payment confirms the ticket', verified.status === 201 && verified.data.status === 'CONFIRMED', JSON.stringify(verified.data));
  check('ticket is confirmed with a QR', (await call('GET', `/registrations/${reg.id}`, member)).data.status === 'CONFIRMED');
  check('the seat is taken', (await call('GET', `/events/${hack.id}`, lead)).data.registered_count === before + 1);

  check('the webhook for the same payment is accepted', [200, 201].includes(await webhook(result.payment_id)));
  const txns = (await call('GET', '/transactions', member)).data.data.filter((t) => t.gateway_txn_id === result.payment_id);
  check('the payment is recorded once', txns.length === 1, `(${txns.length})`);
  check('an unsigned webhook is refused', (await webhook(result.payment_id, { secret: 'wrong' })) === 400);

  // ── Refunds are for the club, not the payer
  const txn = txns[0];
  check('the payer can’t refund themselves', (await call('POST', `/payments/razorpay/refund/${txn.id}`, member)).status === 403);
  const refund = await call('POST', `/payments/razorpay/refund/${txn.id}`, lead);
  check('the lead refunds it', refund.status === 201 && refunds.some((r) => r.payment_id === result.payment_id), `(${refund.status})`);
  check('not twice', (await call('POST', `/payments/razorpay/refund/${txn.id}`, lead)).status === 400);

  // ── The webhook alone (the browser never came back)
  await call('DELETE', `/registrations/${reg.id}`, member);
  const reg2 = (await call('POST', '/registrations', member, { eventId: hack.id })).data;
  const order2 = (await call('POST', '/payments/razorpay/order', member, { registrationId: reg2.id })).data;
  check('a new registration gets a new order', order2.order_id !== order.data.order_id);
  const paid2 = pay(order2.order_id);
  check('webhook accepted', [200, 201].includes(await webhook(paid2.payment_id)));
  check('the webhook confirms the ticket', (await call('GET', `/registrations/${reg2.id}`, member)).data.status === 'CONFIRMED');

  // ── Paying after the registration was cancelled
  await call('DELETE', `/registrations/${reg2.id}`, member);
  const reg3 = (await call('POST', '/registrations', member, { eventId: hack.id })).data;
  const order3 = (await call('POST', '/payments/razorpay/order', member, { registrationId: reg3.id })).data;
  await call('DELETE', `/registrations/${reg3.id}`, member);
  await call('POST', '/inbox/read', member, {});
  const late = pay(order3.order_id);
  await webhook(late.payment_id);
  await sleep(500);
  check('a late payment is refunded automatically', refunds.some((r) => r.payment_id === late.payment_id));
  check('the payer is told', (await call('GET', '/inbox', member)).data.data.some((i) => i.kind === 'payment_refunded'));
  check('the cancelled registration stays cancelled', (await call('GET', `/registrations/${reg3.id}`, member)).data.status === 'CANCELLED');

  // ── Payment for the wrong amount
  const reg4 = (await call('POST', '/registrations', member, { eventId: hack.id })).data;
  const order4 = (await call('POST', '/payments/razorpay/order', member, { registrationId: reg4.id })).data;
  const short = pay(order4.order_id, { amount: price - 100 });
  await call('POST', '/payments/razorpay/verify', member, short);
  check('a short payment does not confirm', (await call('GET', `/registrations/${reg4.id}`, member)).data.status !== 'CONFIRMED');
  check('and is sent back', refunds.some((r) => r.payment_id === short.payment_id));
} finally {
  await cleanUp();
  await call('PATCH', `/clubs/${demo.id}/settings`, lead, settings);
  server.close();
}
