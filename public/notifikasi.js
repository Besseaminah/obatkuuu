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
    for (const it of load()) {
      const p = prod(it.kode);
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

  // Pilihan pengguna: 'aktif' = mau notifikasi, 'mati' = sengaja dimatikan, jangan ditawarkan lagi.
  const KUNCI = 'ta.notif.v1';
  const pilihan = () => { try { return localStorage.getItem(KUNCI); } catch { return null; } };
  const catat = v => { try { localStorage.setItem(KUNCI, v); } catch {} };
  const $ = id => document.getElementById(id);
  const PRIVASI = 'Server hanya menyimpan alamat notifikasi HP-mu, tanggal pengingat, dan zona waktu. Nama obat tidak dikirim.';
  const CARA_IOS = 'Di iPhone: buka di Safari, ketuk Bagikan, pilih Tambahkan ke Layar Utama, lalu buka OBATKU dari ikon itu.';

  // Harus dipanggil langsung dari ketukan: browser hanya menampilkan izin setelah ada ketukan pengguna.
  let proses = null;
  const pasang = () => proses ||= (async () => {
    if (await Notification.requestPermission() !== 'granted') return 'Izin notifikasi belum diberikan. Izinkan di pengaturan HP atau browser, lalu coba lagi.';
    catat('aktif');
    try {
      const { publicKey } = await (await fetch('/api/push')).json();
      const reg = await navigator.serviceWorker.ready;
      const baru = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keByte(publicKey) });
      try { await sinkron(baru); } catch (e) { await baru.unsubscribe(); throw e; }
      return '';
    } catch (e) {
      console.error(e);
      return 'Notifikasi gagal dipasang. Periksa koneksi internet, lalu coba lagi.';
    }
  })().finally(() => { proses = null; });

  async function pasangDanTampil() {
    [tombol, $('nPasang')].forEach(b => { b.disabled = true; });
    const gagal = await pasang();
    [tombol, $('nPasang')].forEach(b => { b.disabled = false; });
    if (!gagal) {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification('OBATKU', { body: 'Notifikasi sudah terpasang. Kamu akan diingatkan saat obat mendekati batas pakai.', icon: 'icon-192.png', tag: 'obatku' }).catch(console.error);
    }
    await tampil(gagal);
    await kartu(gagal);
  }

  // Kartu di Beranda bagi yang notifikasinya belum terpasang.
  async function kartu(pesan) {
    const perluIkon = !didukung && iOS && !terpasang;
    const perlu = pilihan() !== 'mati' && (perluIkon || (didukung && !(await langganan())));
    $('nKartu').classList.toggle('hide', !perlu);
    $('nPasang').classList.toggle('hide', !didukung);
    $('nKartuInfo').textContent = pesan || (perluIkon ? CARA_IOS : 'Ketuk sekali untuk diingatkan pada H-3 dan hari H. ' + PRIVASI);
  }

  function saatMulai() {
    const teks = $('nMulai');
    if (didukung && pilihan() !== 'mati') teks.textContent = 'Notifikasi langsung dipasang saat kamu masuk. Pilih Izinkan jika diminta. ' + PRIVASI;
    else if (!didukung && iOS && !terpasang) teks.textContent = 'Agar notifikasi bisa dipasang. ' + CARA_IOS;
    else teks.textContent = '';
    teks.classList.toggle('hide', !teks.textContent);
  }

  document.querySelectorAll('[data-role]').forEach(b => b.addEventListener('click', async () => {
    if (!didukung || pilihan() === 'mati') return;
    if (Notification.permission === 'granted' && await langganan()) return;
    pasangDanTampil();
  }));
  $('nPasang').addEventListener('click', pasangDanTampil);
  $('nNanti').addEventListener('click', () => { catat('mati'); saatMulai(); kartu(); });

  async function tampil(pesan) {
    if (!didukung) {
      tombol.classList.add('hide');
      info.textContent = iOS && !terpasang
        ? CARA_IOS
        : 'Browser ini belum mendukung notifikasi. Gunakan pengingat kalender.';
      return;
    }
    const aktif = !!(await langganan());
    tombol.textContent = aktif ? 'Matikan notifikasi' : 'Aktifkan notifikasi';
    info.textContent = pesan || (aktif
      ? 'Aktif. Pengingat dikirim sekitar jam 07.00 pada H-3, hari H, dan akhir terapi antibiotik.'
      : 'Belum aktif. ' + PRIVASI);
  }

  tombol.addEventListener('click', async () => {
    // Tanpa izin pasti belum berlangganan; langsung minta izin selagi ketukan masih berlaku.
    if (Notification.permission !== 'granted') return pasangDanTampil();
    const sub = await langganan();
    if (!sub) return pasangDanTampil();
    tombol.disabled = true;
    let pesan;
    try {
      await kirim('DELETE', { endpoint: sub.endpoint });
      await sub.unsubscribe();
      catat('mati');
    } catch (e) {
      console.error(e);
      pesan = 'Gagal. Periksa koneksi internet, lalu coba lagi.';
    }
    tombol.disabled = false;
    tampil(pesan); saatMulai(); kartu();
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

  (async () => {
    saatMulai();
    // Izin sudah ada tetapi langganan hilang (mis. pemasangan lalu gagal karena offline): pasang ulang diam-diam.
    if (didukung && pilihan() === 'aktif' && Notification.permission === 'granted' && !(await langganan())) await pasang();
    await tampil();
    await kartu();
  })();
})();
