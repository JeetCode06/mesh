// UPI payments, the ledger, budgets and expense claims.
import { API, call, check, login, sleep } from '../lib.mjs';
const utr = () => String(Date.now()).slice(-9) + String(Math.floor(Math.random() * 900) + 100);

const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const memberMe = (await call('GET', '/auth/me', member)).data;
const demo = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');
const hack = (await call('GET', '/events/managed', lead)).data.find((e) => e.title === 'Weekend Hackathon');

// Start clean: earlier runs' registrations for the hackathon.
for (const tok of [lead, member]) {
  const mine = (await call('GET', '/registrations/my-tickets?limit=100', tok)).data.data.filter((r) => r.event.id === hack.id && r.status !== 'CANCELLED');
  for (const r of mine) {
    // A payment being checked can't be cancelled; have the lead send it back first.
    if (r.status === 'PENDING_PAYMENT') await call('POST', `/clubs/${demo.id}/payments/${r.id}/reject`, lead, { reason: 'Test cleanup' });
    await call('DELETE', `/registrations/${r.id}`, tok);
  }
}

// ── Without any payment set up
const club0 = (await call('GET', `/clubs/${demo.id}`, lead)).data;
await call('PATCH', `/clubs/${demo.id}/settings`, lead, { ...club0.settings, upi_id: undefined, modules: { ...club0.settings.modules, funds: false } });
// The test server has Razorpay keys, so a club without a UPI ID falls back to it.
const none = await call('POST', '/registrations', member, { eventId: hack.id });
check('without a UPI ID, paid events go through the server’s Razorpay', none.status === 201 && none.data.payment_method === 'RAZORPAY' && none.data.status === 'PENDING', `(${none.status}) ${JSON.stringify(none.data).slice(0, 90)}`);
await call('DELETE', `/registrations/${none.data.id}`, member);

// ── Turn on funds with a UPI ID
const set = await call('PATCH', `/clubs/${demo.id}/settings`, lead, { ...club0.settings, upi_id: 'democlub@okaxis', modules: { ...club0.settings.modules, funds: true } });
check('lead sets a UPI ID and turns funds on', set.status === 200 && set.data.settings.upi_id === 'democlub@okaxis');
check('my-membership says the lead handles money', (await call('GET', `/clubs/${demo.id}/my-membership`, lead)).data.can_manage_funds === true);

const before = (await call('GET', `/events/${hack.id}`, lead)).data.registered_count;
const reg = await call('POST', '/registrations', member, { eventId: hack.id });
check('member registers: payment pending over UPI', reg.status === 201 && reg.data.status === 'PENDING_PAYMENT' && reg.data.payment_method === 'UPI', JSON.stringify({ s: reg.data?.status, m: reg.data?.payment_method }));
check('seat is held while they pay', (await call('GET', `/events/${hack.id}`, lead)).data.registered_count === before + 1);

const pay = (await call('GET', `/registrations/${reg.data.id}/payment`, member)).data;
check('payment details: link, QR, amount, reference', pay.upi_link?.startsWith('upi://pay?pa=democlub%40okaxis') && pay.qr?.startsWith('data:image/png') && pay.amount === 100 && /^MSH-/.test(pay.ref), pay.upi_link);
check('payment shows how long the seat is held', !!pay.hold_until);
check('others cannot see the payment', (await call('GET', `/registrations/${reg.data.id}/payment`, lead)).status === 403);

check('nonsense UTR refused', (await call('POST', `/registrations/${reg.data.id}/utr`, member, { utr: 'paid!' })).status === 400);
await call('POST', '/inbox/read', lead, {});
const u1 = utr();
const sub = await call('POST', `/registrations/${reg.data.id}/utr`, member, { utr: u1.replace(/(\d{4})/g, '$1 ') });
check('member reports the UTR (spaces ignored)', sub.status === 201 && sub.data.utr === u1, JSON.stringify(sub.data?.utr));
await sleep(400);
check('treasurers are told there is a payment to check', (await call('GET', '/inbox', lead)).data.data.some((i) => i.kind === 'payment_to_check'));
check('cannot cancel while the payment is being checked', (await call('DELETE', `/registrations/${reg.data.id}`, member)).status === 400);

// ── Treasurer view
const sum1 = (await call('GET', `/clubs/${demo.id}/funds`, lead)).data;
check('summary counts the payment to check', sum1.payments_to_check >= 1 && sum1.upi_id === 'democlub@okaxis', JSON.stringify(sum1));
check('members cannot see the funds', (await call('GET', `/clubs/${demo.id}/funds`, member)).status === 403);
const pending = (await call('GET', `/clubs/${demo.id}/payments`, lead)).data;
const row = pending.find((p) => p.id === reg.data.id);
check('payment listed with payer, ref and UTR', row?.utr === u1 && row.user.email === 'demo.member@nitc.ac.in' && row.amount_paise === 10000);

// ── Not found, resubmit
await call('POST', '/inbox/read', member, {});
check('treasurer says the payment wasn’t found', (await call('POST', `/clubs/${demo.id}/payments/${reg.data.id}/reject`, lead, { reason: 'No ₹100 credit with that UTR. Please check it.' })).status === 200);
const afterReject = (await call('GET', `/registrations/${reg.data.id}/payment`, member)).data;
check('payer sees why and can resend', afterReject.utr === null && afterReject.note?.startsWith('No ₹100') && afterReject.status === 'PENDING_PAYMENT');
await sleep(400);
check('payer told in inbox', (await call('GET', '/inbox', member)).data.data.some((i) => i.kind === 'payment_not_found'));

// The same bank transaction can't pay for two tickets.
const leadReg = await call('POST', '/registrations', lead, { eventId: hack.id });
await call('POST', `/registrations/${reg.data.id}/utr`, member, { utr: u1 });
check('one UTR, one ticket', (await call('POST', `/registrations/${leadReg.data.id}/utr`, lead, { utr: u1 })).status === 409);
const seatsWithLead = (await call('GET', `/events/${hack.id}`, lead)).data.registered_count;
check('cancelling an unpaid UPI hold gives the seat back', (await call('DELETE', `/registrations/${leadReg.data.id}`, lead)).status === 200 && (await call('GET', `/events/${hack.id}`, lead)).data.registered_count === seatsWithLead - 1);

// ── Confirm
await call('POST', '/inbox/read', member, {});
const conf = await call('POST', `/clubs/${demo.id}/payments/confirm`, lead, { registration_ids: [reg.data.id] });
check('treasurer confirms', conf.data?.confirmed === 1, JSON.stringify(conf.data));
const ticket = (await call('GET', `/registrations/${reg.data.id}`, member)).data;
check('ticket confirmed with a QR', ticket.status === 'CONFIRMED' && (await call('GET', `/registrations/${reg.data.id}/qr`, member)).status === 200);
await sleep(400);
check('payer told the ticket is ready', (await call('GET', '/inbox', member)).data.data.some((i) => i.kind === 'payment_confirmed'));
check('confirming twice does nothing', (await call('POST', `/clubs/${demo.id}/payments/confirm`, lead, { registration_ids: [reg.data.id] })).data.confirmed === 0);
const ledger = (await call('GET', `/clubs/${demo.id}/ledger`, lead)).data;
const income = ledger.find((l) => l.source === 'registration' && l.description.includes(pay.ref));
check('income posted to the ledger, linked to the event', income?.amount_paise === 10000 && income.event?.id === hack.id && income.category === 'Registration fees', income?.description);

// ── Cancel a paid ticket, come back, pay again
await call('POST', '/inbox/read', lead, {});
check('payer cancels the paid ticket', (await call('DELETE', `/registrations/${reg.data.id}`, member)).status === 200);
await sleep(400);
const refund = (await call('GET', '/inbox', lead)).data.data.find((i) => i.kind === 'refund_due');
check('treasurers are told a refund is due', refund?.body.includes('100.00') && refund.body.includes(pay.ref), refund?.body);
const again = await call('POST', '/registrations', member, { eventId: hack.id });
check('they can register again', again.status === 201 && again.data.id === reg.data.id && again.data.status === 'PENDING_PAYMENT' && again.data.payment_ref !== pay.ref, JSON.stringify({ s: again.status, st: again.data?.status }));
await call('POST', `/registrations/${again.data.id}/utr`, member, { utr: utr() });
check('and their second payment is confirmed', (await call('POST', `/clubs/${demo.id}/payments/confirm`, lead, { registration_ids: [again.data.id] })).data.confirmed === 1);
const incomes = (await call('GET', `/clubs/${demo.id}/ledger`, lead)).data.filter((l) => l.source === 'registration' && l.event?.id === hack.id);
check('both payments are in the ledger', incomes.length >= 2, String(incomes.length));

// ── Ledger by hand
const fd = new FormData();
fd.append('file', new Blob([Buffer.from('%PDF-1.4\n%%EOF')], { type: 'application/pdf' }), 'bill.pdf');
const receipt = (await (await fetch(`${API}/upload/document`, { method: 'POST', headers: { authorization: `Bearer ${lead}` }, body: fd })).json()).data?.url;
const exp = await call('POST', `/clubs/${demo.id}/ledger`, lead, { kind: 'expense', category: 'Food', amount_paise: 45000, description: 'Snacks for the hackathon', occurred_on: new Date().toISOString(), event_id: hack.id, receipt_url: receipt });
check('treasurer records an expense with a receipt', exp.status === 201 && exp.data.receipt_url === receipt, `(${exp.status})`);
check('receipts must be uploaded through Mesh', (await call('POST', `/clubs/${demo.id}/ledger`, lead, { kind: 'expense', category: 'Food', amount_paise: 1, description: 'x', occurred_on: '2026-10-01', receipt_url: 'https://example.com/x.pdf' })).status === 400);
check('payment entries can’t be deleted', (await call('DELETE', `/ledger/${income.id}`, lead)).status === 400);
const csv = await call('GET', `/clubs/${demo.id}/ledger.csv`, lead);
check('CSV export', csv.status === 200 && csv.data.includes('Snacks for the hackathon') && csv.data.includes('450.00') && /attachment/.test(csv.headers.get('content-disposition')), csv.headers.get('content-disposition'));

// ── Budget
const bud = await call('PUT', `/events/${hack.id}/budget`, lead, { lines: [ { kind: 'expense', category: 'Food', planned_paise: 40000 }, { kind: 'income', category: 'Registration fees', planned_paise: 500000, note: '50 people' } ] });
const food = bud.data?.lines?.find((l) => l.category === 'Food');
check('budget saved with actuals alongside', food?.planned_paise === 40000 && food.actual_paise >= 45000, JSON.stringify(bud.data?.totals));
check('members cannot see budgets', (await call('GET', `/events/${hack.id}/budget`, member)).status === 403);

// ── Reimbursement
await call('POST', '/inbox/read', lead, {});
const claim = await call('POST', `/clubs/${demo.id}/reimbursements`, member, { amount_paise: 23000, category: 'Printing', description: 'Posters for the hackathon', event_id: hack.id, receipt_url: receipt });
check('member claims an expense', claim.status === 201 && claim.data.status === 'pending');
await sleep(400);
check('treasurer told', (await call('GET', '/inbox', lead)).data.data.some((i) => i.kind === 'reimbursement_requested'));
check('member sees only their claims and cannot decide', (await call('GET', `/clubs/${demo.id}/reimbursements`, member)).data.can_decide === false && (await call('PATCH', `/reimbursements/${claim.data.id}`, member, { status: 'paid' })).status === 403);
check('treasurer approves', (await call('PATCH', `/reimbursements/${claim.data.id}`, lead, { status: 'approved', note: 'Will pay on Friday' })).data?.status === 'approved');
check('then pays', (await call('PATCH', `/reimbursements/${claim.data.id}`, lead, { status: 'paid' })).data?.status === 'paid');
check('paid twice refused', (await call('PATCH', `/reimbursements/${claim.data.id}`, lead, { status: 'paid' })).status === 400);
const ledger2 = (await call('GET', `/clubs/${demo.id}/ledger`, lead)).data;
check('reimbursement posted as an expense', ledger2.some((l) => l.source === 'reimbursement' && l.amount_paise === 23000 && l.description.startsWith('Reimbursed Demo Member')));
const sum2 = (await call('GET', `/clubs/${demo.id}/funds`, lead)).data;
check('balance adds up', sum2.balance_paise === sum2.income_paise - sum2.expense_paise, JSON.stringify(sum2));

// ── Treasurers
check('treasurers must be core team', (await call('PATCH', `/clubs/${demo.id}/members/${memberMe.id}/funds`, lead, { can_manage_funds: true })).status === 400);
check('only leads choose treasurers', (await call('PATCH', `/clubs/${demo.id}/members/${memberMe.id}/funds`, member, { can_manage_funds: true })).status === 403);

// Tidy: drop the manual test expense.
await call('DELETE', `/ledger/${exp.data.id}`, lead);
