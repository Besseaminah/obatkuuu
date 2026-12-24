import { createHash } from 'node:crypto';
import webpush from 'web-push';

// Server hanya menyimpan alamat notifikasi, tanggal pengingat, dan zona waktu.
// Nama obat dan data pasien tidak pernah dikirim ke server.
const HOST = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
const TANGGAL = /^\d{4}-\d{2}-\d{2}$/;
export const JAM_KIRIM = 7; // jam lokal pengguna

export const kunci = endpoint => 'sub/' + createHash('sha256').update(endpoint).digest('hex');

export function sahEndpoint(e) {
  try { const u = new URL(e); return u.protocol === 'https:' && HOST.some(r => r.test(u.hostname)); }
  catch { return false; }
}

export async function vapid(store) {
  let k = await store.get('vapid', { type: 'json' });
  if (!k) {
    await store.setJSON('vapid', webpush.generateVAPIDKeys(), { onlyIfNew: true });
    k = await store.get('vapid', { type: 'json' });
  }
  return k;
}

export async function simpan(store, body) {
  const s = body?.subscription;
  const tz = Number(body?.tz);
  if (!s || !sahEndpoint(s.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return false;
  if (!Array.isArray(body.dates) || body.dates.length > 200 || !body.dates.every(d => typeof d === 'string' && TANGGAL.test(d))) return false;
  if (!Number.isInteger(tz) || Math.abs(tz) > 14 * 60) return false;
  const key = kunci(s.endpoint);
  const lama = await store.get(key, { type: 'json' });
  await store.setJSON(key, {
    subscription: { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } },
    dates: [...new Set(body.dates)], tz, sent: lama?.sent ?? []
  });
  return true;
}

// tz = menit di depan UTC (WIB 420, WITA 480, WIT 540)
export function jatuhTempo(rec, now = new Date()) {
  const lokal = new Date(now.getTime() + rec.tz * 60000);
  const hari = lokal.toISOString().slice(0, 10);
  return lokal.getUTCHours() >= JAM_KIRIM && rec.dates.includes(hari) && !rec.sent.includes(hari) ? hari : null;
}

export async function kirimSemua(store, kirim, now = new Date()) {
  const { blobs } = await store.list({ prefix: 'sub/' });
  let terkirim = 0;
  for (const { key } of blobs) {
    const rec = await store.get(key, { type: 'json' });
    const hari = rec && jatuhTempo(rec, now);
    if (!hari) continue;
    try {
      await kirim(rec.subscription, JSON.stringify({ title: 'OBATKU', body: 'Ada obat yang mendekati atau mencapai batas pakai. Buka OBATKU untuk melihat.' }));
      await store.setJSON(key, { ...rec, sent: [...rec.sent, hari].slice(-200) });
      terkirim++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await store.delete(key);
      else console.error('Gagal mengirim', e.statusCode || e.message);
    }
  }
  return terkirim;
}
