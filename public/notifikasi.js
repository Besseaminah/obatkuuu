// Notifikasi OBATKU. Memakai TA dan window.OBATKU dari index.html.
(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
  const wadah = document.querySelector('#v-obat .pad');
  if (!wadah) return;
  const kotak = document.createElement('div');
  kotak.className = 'box';
  kotak.innerHTML = '<p style="margin:0 0 6px"><b>Notifikasi batas pakai</b></p><p class="small" id="nInfo" role="status"></p><button type="button" class="btn" id="nTombol"></button>';
  wadah.append(kotak);
  const info = kotak.querySelector('#nInfo'), tombol = kotak.querySelector('#nTombol');
  const iOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const terpasang = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const didukung = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  function tanggal() {
    const { S, prod, load } = window.OBATKU;
    const hari = TA.today(), set = new Set();
    for (const it of load() || []) {
      const p = !it.contoh && prod(it.kode);
      if (!p) continue;
      const r = TA.hitung(it, p, S.aturan);
      if (r.stop === 'rusak') continue;
      if (r.batas) { set.add(TA.add(r.batas, -3)); set.add(r.batas); }
      if (p.antibiotik && it.selesai) set.add(it.selesai);
    }
    return [...set].filter(d => d >= hari).sort().slice(0, 200);
  }

  const langganan = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
  const kirim = (method, body) => fetch('/api/push', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then(r => { if (!r.ok) throw new Error('server ' + r.status); });
  const sinkron = sub => kirim('POST', { subscription: sub.toJSON(), dates: tanggal(), tz: -new Date().getTimezoneOffset() });
  const keByte = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

  async function tampil(pesan) {
    if (!didukung) {
      tombol.classList.add('hide');
      info.textContent = iOS && !terpasang
        ? 'Di iPhone: buka di Safari, ketuk Bagikan, pilih Tambahkan ke Layar Utama, lalu buka OBATKU dari ikon itu.'
        : 'Browser ini belum mendukung notifikasi. Gunakan pengingat kalender.';
      return;
    }
    const aktif = !!(await langganan());
    tombol.textContent = aktif ? 'Matikan notifikasi' : 'Aktifkan notifikasi';
    info.textContent = pesan || (aktif
      ? 'Aktif. Pengingat dikirim sekitar jam 07.00 pada H-3, hari H, dan akhir terapi antibiotik.'
      : 'Jika diaktifkan, server menyimpan alamat notifikasi HP-mu, tanggal pengingat, dan zona waktu. Nama obat tidak dikirim.');
  }

  tombol.addEventListener('click', async () => {
    tombol.disabled = true;
    let pesan;
    try {
      const sub = await langganan();
      if (sub) {
        await kirim('DELETE', { endpoint: sub.endpoint });
        await sub.unsubscribe();
      } else if (await Notification.requestPermission() !== 'granted') {
        pesan = 'Izin notifikasi ditolak. Ubah di pengaturan HP atau browser.';
      } else {
        const { publicKey } = await (await fetch('/api/push')).json();
        const baru = await (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keByte(publicKey) });
        try { await sinkron(baru); } catch (e) { await baru.unsubscribe(); throw e; }
      }
    } catch (e) {
      console.error(e);
      pesan = 'Gagal. Periksa koneksi internet, lalu coba lagi.';
    }
    tombol.disabled = false;
    tampil(pesan);
  });

  // Kirim ulang tanggal setiap kali daftar obat berubah.
  let terakhir = '', tunda;
  async function cek() {
    if (!didukung || !window.OBATKU?.S) return;
    const sub = await langganan();
    if (!sub) return;
    const kini = sub.endpoint + tanggal().join();
    if (kini === terakhir) return;
    try { await sinkron(sub); terakhir = kini; }
    catch (e) { console.error(e); info.textContent = 'Pengingat belum tersinkron. Buka lagi saat ada internet.'; }
  }
  const jadwalkan = () => { clearTimeout(tunda); tunda = setTimeout(cek, 800); };
  ['click', 'change', 'visibilitychange'].forEach(n => document.addEventListener(n, jadwalkan, true));
  addEventListener('online', jadwalkan);
  jadwalkan();
  tampil();
})();
