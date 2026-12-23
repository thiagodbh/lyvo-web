// node test/meta-capi.test.cjs  (depois de npm run build)
const assert = require('assert');
const c = require('../lib/meta/capi');
const sha = (s) => require('crypto').createHash('sha256').update(s).digest('hex');

assert.strictEqual(c.normEmail('  Fulano@Gmail.COM '), 'fulano@gmail.com');
assert.strictEqual(c.normEmail('sem-arroba'), null);
assert.strictEqual(c.normPhone('(31) 99876-5432'), '5531998765432');
assert.strictEqual(c.normPhone('+55 31 99876-5432'), '5531998765432');
assert.strictEqual(c.normPhone('031998765432'), '5531998765432');
assert.strictEqual(c.normPhone('123'), null);

const ev = c.buildPurchase({
  eventId: 'lastlink_PAY123', eventTime: new Date('2026-12-22T15:00:00Z'), value: 197.9, currency: 'brl', planId: 'annual', orderId: 'PAY123',
  eventSourceUrl: 'https://meulyvo.com/?utm_content=ad1', email: 'Fulano@Gmail.com', phone: '31998765432', uid: 'uid_1',
  fbp: 'fb.1.1.2', fbc: 'fb.1.1.abc', ip: '200.1.2.3', userAgent: 'Mozilla/5.0',
});
assert.strictEqual(ev.event_name, 'Purchase');
assert.strictEqual(ev.event_time, 1797951600);
assert.strictEqual(ev.action_source, 'website');
assert.deepStrictEqual(ev.user_data.em, [sha('fulano@gmail.com')]);
assert.deepStrictEqual(ev.user_data.ph, [sha('5531998765432')]);
assert.deepStrictEqual(ev.user_data.external_id, [sha('uid_1')]);
assert.strictEqual(ev.user_data.client_ip_address, '200.1.2.3');
assert.strictEqual(ev.custom_data.currency, 'BRL');
assert.strictEqual(ev.custom_data.value, 197.9);
// nada além do permitido
assert.deepStrictEqual(Object.keys(ev.custom_data).sort(), ['content_ids', 'content_name', 'content_type', 'currency', 'order_id', 'value']);
assert.deepStrictEqual(Object.keys(ev.user_data).sort(), ['client_ip_address', 'client_user_agent', 'em', 'external_id', 'fbc', 'fbp', 'ph']);

(async () => {
  let sent;
  c.__setFetcher(async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return { ok: true, status: 200, text: async () => '{"events_received":1,"fbtrace_id":"x"}' }; });
  const r = await c.sendEvents('TOKEN_SECRETO', [ev], 'TEST123');
  assert.ok(r.ok);
  assert.strictEqual(sent.url, `https://graph.facebook.com/v27.0/1514829287274616/events`);
  assert.ok(!sent.url.includes('TOKEN'), 'token não pode ir na URL');
  assert.strictEqual(sent.body.test_event_code, 'TEST123');
  assert.strictEqual(sent.body.data[0].event_id, 'lastlink_PAY123');
  c.__setFetcher(async () => ({ ok: false, status: 400, text: async () => '{"error":{"message":"Invalid token TOKEN_SECRETO"}}' }));
  const bad = await c.sendEvents('TOKEN_SECRETO', [ev]);
  assert.ok(!bad.ok);
  assert.ok(!JSON.stringify(bad.body).includes('TOKEN_SECRETO'), 'resposta não pode carregar o token');
  const none = await c.sendEvents('', [ev]);
  assert.ok(!none.ok && /não configurado/.test(none.body.error.message));
  assert.strictEqual(c.backoffMs(1), 5 * 60e3); assert.strictEqual(c.backoffMs(20), 6 * 3600e3);
  const red = c.redact(ev);
  assert.ok(red.user_data.em[0].endsWith('…') && red.user_data.client_ip_address === '200.1.2.x');
  console.log('OK: meta capi — 22 verificações');
})().catch((e) => { console.error(e); process.exit(1); });
