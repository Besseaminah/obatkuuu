import test from 'node:test';
import assert from 'node:assert/strict';
import { vapid, simpan, jatuhTempo, kirimSemua, sahEndpoint } from '../netlify/lib/push.mjs';

const gudang = () => {
  const m = new Map();
  return {
    m,
    get: async k => m.has(k) ? structuredClone(m.get(k)) : null,
    setJSON: async (k, v, o) => { if (!(o?.onlyIfNew && m.has(k))) m.set(k, structuredClone(v)); },
    delete: async k => { m.delete(k); },
    list: async ({ prefix }) => ({ blobs: [...m.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) })
  };
};
const body = { subscription: { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'a', auth: 'b' } }, dates: ['2026-12-25'], tz: 420 };

test('kunci VAPID dibuat sekali', async () => {
  const s = gudang();
  assert.equal((await vapid(s)).publicKey, (await vapid(s)).publicKey);
});
test('hanya layanan push resmi yang diterima', async () => {
  assert.equal(sahEndpoint('https://fcm.googleapis.com/fcm/send/x'), true);
  assert.equal(sahEndpoint('https://jahat.example.com/x'), false);
  assert.equal(await simpan(gudang(), { ...body, dates: ['besok'] }), false);
});
test('dikirim jam 07.00 lokal, sekali per hari', async () => {
  const s = gudang(), terkirim = [];
  await simpan(s, body);
  const kirim = async (_, p) => terkirim.push(p);
  assert.equal(await kirimSemua(s, kirim, new Date('2026-12-24T23:00:00Z')), 0); // 06.00 WIB
  assert.equal(await kirimSemua(s, kirim, new Date('2026-12-25T00:00:00Z')), 1); // 07.00 WIB
  await simpan(s, body); // sinkron ulang tidak boleh mengirim dobel
  assert.equal(await kirimSemua(s, kirim, new Date('2026-12-25T01:00:00Z')), 0);
});
test('langganan mati dihapus', async () => {
  const s = gudang();
  await simpan(s, body);
  await kirimSemua(s, async () => { throw Object.assign(new Error(), { statusCode: 410 }); }, new Date('2026-12-25T02:00:00Z'));
  assert.equal(s.m.size, 0);
});
