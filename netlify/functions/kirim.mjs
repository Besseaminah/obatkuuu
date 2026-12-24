import { getStore } from '@netlify/blobs';
import webpush from 'web-push';
import { vapid, kirimSemua } from '../lib/push.mjs';

export default async () => {
  const store = getStore({ name: 'obatku-push', consistency: 'strong' });
  const k = await vapid(store);
  webpush.setVapidDetails(process.env.URL || 'https://obatku.netlify.app', k.publicKey, k.privateKey);
  const n = await kirimSemua(store, (s, p) => webpush.sendNotification(s, p, { TTL: 86400 }));
  console.log('Notifikasi terkirim:', n);
};

export const config = { schedule: '@hourly' };
