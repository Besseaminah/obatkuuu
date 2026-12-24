import { getStore } from '@netlify/blobs';
import { vapid, simpan, kunci, sahEndpoint } from '../lib/push.mjs';

export default async req => {
  const store = getStore({ name: 'obatku-push', consistency: 'strong' });
  if (req.method === 'GET') return Response.json({ publicKey: (await vapid(store)).publicKey });
  const teks = await req.text();
  if (teks.length > 10000) return new Response('Terlalu besar', { status: 413 });
  let body;
  try { body = JSON.parse(teks); } catch { return new Response('Bukan JSON', { status: 400 }); }
  if (req.method === 'POST') return (await simpan(store, body)) ? new Response(null, { status: 204 }) : new Response('Data tidak sah', { status: 400 });
  if (req.method === 'DELETE' && sahEndpoint(body?.endpoint)) {
    await store.delete(kunci(body.endpoint));
    return new Response(null, { status: 204 });
  }
  return new Response('Tidak didukung', { status: 405 });
};

export const config = { path: '/api/push' };
