/* Lapisan penyimpanan lokal IndexedDB (+ fallback localStorage) & generator data demo */
(function (root) {
  const C = root.JTConstants;
  const M = root.JTMetrics;

  const DB_NAME = 'jurnaltrade_db';
  const DB_VERSION = 1;
  const STORES = ['accounts', 'trades', 'reviews', 'playbook', 'settings'];
  const LS_KEY = 'jurnaltrade_fallback_v1';

  let dbInstance = null;
  let useFallback = false;

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function openDB() {
    if (dbInstance) return Promise.resolve(dbInstance);
    if (useFallback) return Promise.resolve(null);
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        useFallback = true;
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          for (const s of STORES) {
            if (!db.objectStoreNames.contains(s)) {
              db.createObjectStore(s, { keyPath: 'id' });
            }
          }
        };
        req.onsuccess = (e) => {
          dbInstance = e.target.result;
          resolve(dbInstance);
        };
        req.onerror = () => {
          useFallback = true;
          resolve(null);
        };
      } catch {
        useFallback = true;
        resolve(null);
      }
    });
  }

  function readFallback() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* abaikan */ }
    return { accounts: [], trades: [], reviews: [], playbook: [], settings: [] };
  }

  function writeFallback(data) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data));
    } catch (err) {
      console.warn('localStorage penuh atau tidak tersedia:', err);
    }
  }

  async function getAll(storeName) {
    const db = await openDB();
    if (!db) {
      return readFallback()[storeName] || [];
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function put(storeName, item) {
    const db = await openDB();
    if (!db) {
      const all = readFallback();
      const arr = all[storeName] || [];
      const idx = arr.findIndex((x) => x.id === item.id);
      if (idx >= 0) arr[idx] = item;
      else arr.push(item);
      all[storeName] = arr;
      writeFallback(all);
      return item;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve(item);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function bulkPut(storeName, items) {
    if (!items || !items.length) return;
    const db = await openDB();
    if (!db) {
      const all = readFallback();
      const map = new Map((all[storeName] || []).map((x) => [x.id, x]));
      for (const item of items) map.set(item.id, item);
      all[storeName] = Array.from(map.values());
      writeFallback(all);
      return;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const item of items) store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function remove(storeName, id) {
    const db = await openDB();
    if (!db) {
      const all = readFallback();
      all[storeName] = (all[storeName] || []).filter((x) => x.id !== id);
      writeFallback(all);
      return;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearStore(storeName) {
    const db = await openDB();
    if (!db) {
      const all = readFallback();
      all[storeName] = [];
      writeFallback(all);
      return;
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAll() {
    for (const s of STORES) {
      await clearStore(s);
    }
  }

  async function loadSnapshot() {
    const [accounts, trades, reviews, playbook, settingsRows] = await Promise.all([
      getAll('accounts'),
      getAll('trades'),
      getAll('reviews'),
      getAll('playbook'),
      getAll('settings')
    ]);
    const savedSettings = settingsRows.find((r) => r.id === 'app_settings');
    const settings = Object.assign(
      {},
      C.DEFAULT_SETTINGS,
      savedSettings ? savedSettings.value : {},
      {
        riskRules: Object.assign(
          {},
          C.DEFAULT_RISK_RULES,
          (savedSettings && savedSettings.value && savedSettings.value.riskRules) || {}
        )
      }
    );
    return { accounts, trades, reviews, playbook, settings };
  }

  async function saveSettings(settings) {
    return put('settings', { id: 'app_settings', value: settings });
  }

  async function exportAll() {
    const snap = await loadSnapshot();
    return {
      app: 'JurnalTrade',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: snap
    };
  }

  async function importAll(payload, mode = 'replace') {
    const data = payload && payload.data ? payload.data : payload;
    if (!data || (!Array.isArray(data.trades) && !Array.isArray(data.accounts))) {
      throw new Error('Format JSON tidak valid. Pastikan file berasal dari Backup JurnalTrade.');
    }
    if (mode === 'replace') {
      await clearAll();
    }
    if (Array.isArray(data.accounts)) await bulkPut('accounts', data.accounts);
    if (Array.isArray(data.trades)) await bulkPut('trades', data.trades);
    if (Array.isArray(data.reviews)) await bulkPut('reviews', data.reviews);
    if (Array.isArray(data.playbook)) await bulkPut('playbook', data.playbook);
    if (data.settings) await saveSettings(Object.assign({}, C.DEFAULT_SETTINGS, data.settings));
  }

  /**
   * Kompres gambar upload / clipboard ke WebP/JPEG ringan agar muat ribuan screenshot
   */
  function compressImage(file, maxWidth = 1280, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Gagal membaca file gambar'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Format gambar tidak didukung'));
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          let out = '';
          try {
            out = canvas.toDataURL('image/webp', quality);
            if (!out.startsWith('data:image/webp')) {
              out = canvas.toDataURL('image/jpeg', quality);
            }
          } catch {
            out = canvas.toDataURL('image/jpeg', quality);
          }
          resolve(out);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Generator data demo realistis (berbahasa Indonesia) agar grafik, heatmap,
   * reports, playbook, dan review langsung hidup pada kunjungan pertama.
   */
  function buildDemoData() {
    const now = new Date();
    const accStdId = 'acc_std_01';
    const accCentId = 'acc_cent_01';
    const accDemoId = 'acc_crypto_01';

    const accounts = [
      {
        id: accStdId,
        name: 'Akun Utama Standard',
        type: 'standard',
        currency: 'USD',
        initial_balance: 5000,
        created_at: new Date(now.getTime() - 65 * 86400000).toISOString()
      },
      {
        id: accCentId,
        name: 'Akun Cent XAU',
        type: 'cent',
        currency: 'USC',
        initial_balance: 10000,
        created_at: new Date(now.getTime() - 50 * 86400000).toISOString()
      },
      {
        id: accDemoId,
        name: 'Binance Testnet Futures',
        type: 'demo',
        currency: 'USD',
        initial_balance: 2500,
        created_at: new Date(now.getTime() - 40 * 86400000).toISOString()
      }
    ];

    const accMap = { [accStdId]: accounts[0], [accCentId]: accounts[1], [accDemoId]: accounts[2] };

    // Pola deterministik agar hasil demo selalu rapi & realistis (campuran win, loss, BE, FOMO leak)
    const blueprint = [
      { dayAgo: 46, utcH: 9,  acc: accStdId, pair: 'EURUSD', dir: 'buy',  lot: 0.25, risk: 50,  r: 2.2,  setup: 'Order Block', htf: 'H4', ltf: 'M15', plan: true,  emo: 'Tenang',        conf: ['Searah Trend (HTF)', 'Sesi London / NY', 'FVG / Order Block'], note: 'Entry rapi setelah sweep low London open.' },
      { dayAgo: 44, utcH: 14, acc: accStdId, pair: 'XAUUSD', dir: 'sell', lot: 0.05, risk: 50,  r: -1.0, setup: 'CHoCH',       htf: 'H1', ltf: 'M5',  plan: true,  emo: 'Tenang',        conf: ['CHoCH / BOS Valid', 'Sesi London / NY'], note: 'Kena SL wajar karena volatilitas NY open.' },
      { dayAgo: 43, utcH: 13, acc: accStdId, pair: 'XAUUSD', dir: 'buy',  lot: 0.05, risk: 50,  r: 2.8,  setup: 'FVG (Fair Value Gap)', htf: 'H4', ltf: 'M15', plan: true, emo: 'Disiplin', conf: ['Searah Trend (HTF)', 'Sweep Liquidity', 'FVG / Order Block', 'Risk:Reward >= 1:2'], note: 'Wait for retrace ke FVG H1, hold sampai TP2.' },
      { dayAgo: 41, utcH: 3,  acc: accStdId, pair: 'USDJPY', dir: 'buy',  lot: 0.20, risk: 45,  r: -0.9, setup: 'EMA Pullback', htf: 'H1', ltf: 'M15', plan: false, emo: 'FOMO',        conf: ['Searah Trend (HTF)'], note: 'Kejar harga di sesi Asia yang tipis.' },
      { dayAgo: 39, utcH: 10, acc: accStdId, pair: 'GBPUSD', dir: 'sell', lot: 0.20, risk: 50,  r: 1.9,  setup: 'Liquidity Sweep', htf: 'H4', ltf: 'M15', plan: true, emo: 'Tenang', conf: ['Sweep Liquidity', 'Sesi London / NY', 'CHoCH / BOS Valid'], note: 'High sesi Asia disapu lalu displacement turun kuat.' },
      { dayAgo: 38, utcH: 15, acc: accCentId, pair: 'XAUUSDc', dir: 'buy', lot: 0.10, risk: 100, r: 2.5, setup: 'Order Block', htf: 'H1', ltf: 'M5', plan: true, emo: 'Disiplin', conf: ['Searah Trend (HTF)', 'FVG / Order Block'], note: 'Test setup baru di akun Cent.' },
      { dayAgo: 36, utcH: 11, acc: accStdId, pair: 'EURUSD', dir: 'sell', lot: 0.25, risk: 50,  r: 0.0,  setup: 'BOS Continuation', htf: 'H4', ltf: 'M15', plan: true, emo: 'Tenang', conf: ['Searah Trend (HTF)', 'Sesi London / NY'], note: 'Geser SL ke BE sebelum berita CPI.' },
      { dayAgo: 34, utcH: 16, acc: accStdId, pair: 'XAUUSD', dir: 'sell', lot: 0.08, risk: 75,  r: -1.1, setup: 'Breakout Retest', htf: 'H1', ltf: 'M5', plan: false, emo: 'Revenge Trade', conf: [], note: 'Naikkan lot karena kesal trade sebelumnya BE.' },
      { dayAgo: 33, utcH: 9,  acc: accDemoId, pair: 'BTCUSDT', dir: 'buy', lot: 0.05, risk: 40, r: 3.1, setup: 'FVG (Fair Value Gap)', htf: 'D1', ltf: 'H1', plan: true, emo: 'Disiplin', conf: ['Searah Trend (HTF)', 'FVG / Order Block', 'Risk:Reward >= 1:2'], note: 'Breakout range mingguan terkonfirmasi.' },
      { dayAgo: 31, utcH: 4,  acc: accStdId, pair: 'EURUSD', dir: 'buy',  lot: 0.20, risk: 50,  r: -1.0, setup: 'SNR Bounce', htf: 'H4', ltf: 'M15', plan: false, emo: 'Ragu-ragu', conf: ['Support / Resistance Kuat'], note: 'Entry tanpa menunggu konfirmasi M15.' },
      { dayAgo: 29, utcH: 14, acc: accStdId, pair: 'XAUUSD', dir: 'buy',  lot: 0.05, risk: 50,  r: 2.4,  setup: 'Order Block', htf: 'H4', ltf: 'M15', plan: true, emo: 'Tenang', conf: ['Searah Trend (HTF)', 'Sweep Liquidity', 'Sesi London / NY', 'Tidak Ada News High Impact'], note: 'Eksekusi sesuai playbook, TP tercapai 2 jam.' },
      { dayAgo: 28, utcH: 13, acc: accCentId, pair: 'XAUUSDc', dir: 'sell', lot: 0.10, risk: 100, r: -1.0, setup: 'CHoCH', htf: 'H1', ltf: 'M5', plan: true, emo: 'Tenang', conf: ['CHoCH / BOS Valid'], note: 'False CHoCH, stop tersentuh bersih.' },
      { dayAgo: 26, utcH: 10, acc: accStdId, pair: 'GBPUSD', dir: 'buy',  lot: 0.25, risk: 50,  r: 0.75, setup: 'EMA Pullback', htf: 'H1', ltf: 'M15', plan: true, emo: 'Ragu-ragu', conf: ['Searah Trend (HTF)', 'Sesi London / NY'], note: 'Cut profit terlalu cepat karena takut retrace.' },
      { dayAgo: 25, utcH: 14, acc: accStdId, pair: 'XAUUSD', dir: 'buy',  lot: 0.05, risk: 50,  r: 2.6,  setup: 'Liquidity Sweep', htf: 'H1', ltf: 'M5', plan: true, emo: 'Disiplin', conf: ['Sweep Liquidity', 'Sesi London / NY', 'FVG / Order Block'], note: 'Setup A+ di pembukaan New York.' },
      { dayAgo: 23, utcH: 2,  acc: accDemoId, pair: 'BTCUSDT', dir: 'sell', lot: 0.04, risk: 40, r: -1.0, setup: 'Breakout Retest', htf: 'H4', ltf: 'M30', plan: false, emo: 'FOMO', conf: [], note: 'Short setelah dump panjang tanpa retest.' },
      { dayAgo: 21, utcH: 9,  acc: accStdId, pair: 'EURUSD', dir: 'buy',  lot: 0.25, risk: 50,  r: 1.8,  setup: 'Order Block', htf: 'H4', ltf: 'M15', plan: true, emo: 'Tenang', conf: ['Searah Trend (HTF)', 'FVG / Order Block', 'Sesi London / NY'], note: 'Sesi London stabil, target liquidity sebelumnya.' },
      { dayAgo: 19, utcH: 15, acc: accStdId, pair: 'XAUUSD', dir: 'sell', lot: 0.05, risk: 50,  r: 3.4,  setup: 'Liquidity Sweep', htf: 'H4', ltf: 'M5', plan: true, emo: 'Disiplin', conf: ['Sweep Liquidity', 'CHoCH / BOS Valid', 'Risk:Reward >= 1:2', 'Sesi London / NY'], note: 'Best trade bulan ini! Sabar tunggu EQH tersapu.' },
      { dayAgo: 18, utcH: 16, acc: accStdId, pair: 'XAUUSD', dir: 'sell', lot: 0.06, risk: 60,  r: -1.05, setup: 'Order Block', htf: 'H1', ltf: 'M5', plan: false, emo: 'Overconfident', conf: ['Sesi London / NY'], note: 'Overconfident setelah menang besar, entry ke-2 terlalu cepat.' },
      { dayAgo: 16, utcH: 10, acc: accStdId, pair: 'USDJPY', dir: 'buy',  lot: 0.20, risk: 50,  r: 1.5,  setup: 'BOS Continuation', htf: 'H4', ltf: 'M15', plan: true, emo: 'Tenang', conf: ['Searah Trend (HTF)', 'CHoCH / BOS Valid'], note: 'Mengikuti momentum bullish.' },
      { dayAgo: 14, utcH: 13, acc: accCentId, pair: 'XAUUSDc', dir: 'buy', lot: 0.12, risk: 120, r: 2.1, setup: 'FVG (Fair Value Gap)', htf: 'H1', ltf: 'M5', plan: true, emo: 'Disiplin', conf: ['FVG / Order Block', 'Sesi London / NY'], note: 'Mitigasi FVG bersih di sesi NY.' },
      { dayAgo: 13, utcH: 12, acc: accDemoId, pair: 'ETHUSDT', dir: 'buy', lot: 0.80, risk: 45, r: 2.3, setup: 'Order Block', htf: 'H4', ltf: 'M15', plan: true, emo: 'Tenang', conf: ['Searah Trend (HTF)', 'FVG / Order Block'], note: 'ETH ikuti breakout BTC.' },
      { dayAgo: 11, utcH: 14, acc: accStdId, pair: 'XAUUSD', dir: 'buy',  lot: 0.05, risk: 50,  r: -1.0, setup: 'FVG (Fair Value Gap)', htf: 'H1', ltf: 'M15', plan: true, emo: 'Tenang', conf: ['Searah Trend (HTF)', 'Sesi London / NY'], note: 'Stop tersentuh sebelum harga lanjut naik.' },
      { dayAgo: 10, utcH: 9,  acc: accStdId, pair: 'EURUSD', dir: 'sell', lot: 0.25, risk: 50,  r: 2.0,  setup: 'Order Block', htf: 'H4', ltf: 'M15', plan: true, emo: 'Disiplin', conf: ['Searah Trend (HTF)', 'Sesi London / NY', 'FVG / Order Block'], note: 'Rejection kuat dari supply H4.' },
      { dayAgo: 9,  utcH: 15, acc: accStdId, pair: 'XAUUSD', dir: 'buy',  lot: 0.05, risk: 50,  r: 0.65, setup: 'CHoCH', htf: 'H1', ltf: 'M5', plan: true, emo: 'Ragu-ragu', conf: ['CHoCH / BOS Valid'], note: 'Tutup manual di +0.65R karena news.' },
      { dayAgo: 7,  utcH: 11, acc: accStdId, pair: 'GBPUSD', dir: 'buy',  lot: 0.20, risk: 50,  r: -1.0, setup: 'EMA Pullback', htf: 'H1', ltf: 'M15', plan: false, emo: 'Serakah', conf: ['Searah Trend (HTF)'], note: 'Geser TP terlalu jauh & tidak kunci profit di +1.5R.' },
      { dayAgo: 6,  utcH: 14, acc: accStdId, pair: 'XAUUSD', dir: 'sell', lot: 0.05, risk: 50,  r: 2.7,  setup: 'Liquidity Sweep', htf: 'H4', ltf: 'M15', plan: true, emo: 'Tenang', conf: ['Sweep Liquidity', 'Sesi London / NY', 'Risk:Reward >= 1:2'], note: 'Setup textbook sesuai katalog playbook.' },
      { dayAgo: 5,  utcH: 4,  acc: accStdId, pair: 'USDJPY', dir: 'sell', lot: 0.20, risk: 50,  r: -0.95, setup: 'SNR Bounce', htf: 'H1', ltf: 'M15', plan: false, emo: 'FOMO', conf: [], note: 'Counter-trend di sesi Asia.' },
      { dayAgo: 4,  utcH: 10, acc: accStdId, pair: 'EURUSD', dir: 'buy',  lot: 0.25, risk: 50,  r: 1.9,  setup: 'FVG (Fair Value Gap)', htf: 'H4', ltf: 'M15', plan: true, emo: 'Disiplin', conf: ['Searah Trend (HTF)', 'FVG / Order Block', 'Sesi London / NY'], note: 'Re-entry bersih di London morning.' },
      { dayAgo: 3,  utcH: 13, acc: accCentId, pair: 'XAUUSDc', dir: 'buy', lot: 0.15, risk: 150, r: 2.2, setup: 'Order Block', htf: 'H1', ltf: 'M5', plan: true, emo: 'Tenang', conf: ['Searah Trend (HTF)', 'Sesi London / NY'], note: 'Konsisten ikuti aturan 1% risk.' },
      { dayAgo: 2,  utcH: 14, acc: accStdId, pair: 'XAUUSD', dir: 'buy',  lot: 0.05, risk: 50,  r: 2.5,  setup: 'Order Block', htf: 'H4', ltf: 'M15', plan: true, emo: 'Disiplin', conf: ['Searah Trend (HTF)', 'FVG / Order Block', 'Sweep Liquidity', 'Sesi London / NY'], note: 'Setup sempurna, hold penuh ke TP.' },
      { dayAgo: 1,  utcH: 9,  acc: accDemoId, pair: 'BTCUSDT', dir: 'buy', lot: 0.05, risk: 40, r: 1.8, setup: 'BOS Continuation', htf: 'H4', ltf: 'M30', plan: true, emo: 'Tenang', conf: ['Searah Trend (HTF)', 'CHoCH / BOS Valid'], note: 'Trend continuation bersih.' }
    ];

    const basePrices = {
      EURUSD: [1.08500, 0.00200],
      GBPUSD: [1.26800, 0.00250],
      USDJPY: [151.200, 0.300],
      XAUUSD: [2650.00, 10.00],
      XAUUSDc: [2650.00, 10.00],
      BTCUSDT: [96500.0, 800.0],
      ETHUSDT: [3420.00, 56.25]
    };

    const trades = blueprint.map((b, i) => {
      const entryDate = new Date(now);
      entryDate.setUTCDate(now.getUTCDate() - b.dayAgo);
      entryDate.setUTCHours(b.utcH, (i * 13) % 45, 0, 0);
      const exitDate = new Date(entryDate.getTime() + (45 + (i % 5) * 35) * 60000);

      const [baseP, slDist] = basePrices[b.pair] || [100, 1];
      const dirMult = b.dir === 'buy' ? 1 : -1;
      const entryPrice = M.round(baseP + ((i % 7) - 3) * slDist * 0.4, b.pair.includes('USD') && !b.pair.includes('XAU') && !b.pair.includes('JPY') && !b.pair.includes('BTC') && !b.pair.includes('ETH') ? 5 : 2);
      const slPrice = M.round(entryPrice - dirMult * slDist, 5);
      const tpPrice = M.round(entryPrice + dirMult * slDist * 2.5, 5);
      const exitPrice = M.round(entryPrice + dirMult * slDist * b.r, 5);

      const gross = M.round(b.risk * b.r, 2);
      const commission = b.acc === accDemoId ? 1.8 : (b.acc === accCentId ? 0 : 1.5);
      const swap = (i % 6 === 0) ? -0.6 : 0;

      const t = {
        id: `tr_demo_${String(i + 1).padStart(3, '0')}`,
        account_id: b.acc,
        pair: b.pair,
        direction: b.dir,
        lot_size: b.lot,
        risk_amount: b.risk,
        entry_time: entryDate.toISOString(),
        exit_time: exitDate.toISOString(),
        session: M.detectSession(entryDate),
        entry_price: entryPrice,
        sl_price: slPrice,
        tp_price: tpPrice,
        exit_price: exitPrice,
        spread_cost: 0,
        commission,
        swap,
        manual_gross_pnl: gross,
        setup_tag: b.setup,
        htf: b.htf,
        ltf: b.ltf,
        confluences: b.conf,
        followed_plan: b.plan,
        emotion_tag: b.emo,
        screenshot_before_url: '',
        screenshot_after_url: '',
        notes: b.note,
        created_at: entryDate.toISOString()
      };
      const comp = M.computeTradeMetrics(t, accMap[b.acc]);
      return Object.assign(t, {
        gross_pnl: comp.gross_pnl,
        net_pnl: comp.net_pnl,
        r_multiple: comp.r_multiple,
        planned_rr: comp.planned_rr,
        status: comp.status
      });
    });

    const playbook = [
      {
        id: 'pb_checklist_main',
        kind: 'checklist',
        title: 'Checklist Entry Wajib',
        checklist_items: [
          { id: 'c1', text: 'Bias HTF (H4/H1) sudah jelas arah trendnya', done: false },
          { id: 'c2', text: 'Harga sudah menyapu likuiditas (Asia High/Low atau EQH/EQL)', done: false },
          { id: 'c3', text: 'Ada konfirmasi CHoCH / BOS + FVG atau Order Block di LTF', done: false },
          { id: 'c4', text: 'Sedang berada di sesi London atau New York (likuiditas tinggi)', done: false },
          { id: 'c5', text: 'Tidak ada berita High Impact USD dalam 30 menit ke depan', done: false },
          { id: 'c6', text: 'Risk:Reward minimal 1:2 dan risiko maksimal 1% modal', done: false },
          { id: 'c7', text: 'Kondisi emosi tenang (bukan FOMO / Revenge Trade)', done: false }
        ],
        created_at: now.toISOString()
      },
      {
        id: 'pb_setup_01',
        kind: 'setup',
        title: 'Order Block',
        htf: 'H4',
        ltf: 'M15',
        risk_rules: 'Risiko maks 1% | Target minimal 1:2 R',
        description: 'Tunggu BOS searah trend H4, tandai Order Block valid yang memiliki FVG (imbalance) di depannya, lalu masuk pada retracement pertama saat sesi London/NY.',
        reference_image_url: '',
        created_at: now.toISOString()
      },
      {
        id: 'pb_setup_02',
        kind: 'setup',
        title: 'Liquidity Sweep',
        htf: 'H1',
        ltf: 'M5',
        risk_rules: 'Risiko maks 1% | SL di luar sweep wick',
        description: 'Tunggu harga menembus High/Low sesi sebelumnya lalu ditutup kembali masuk range (fakeout). Konfirmasi dengan CHoCH tajam pada M5 dan masuk di FVG.',
        reference_image_url: '',
        created_at: now.toISOString()
      },
      {
        id: 'pb_setup_03',
        kind: 'setup',
        title: 'FVG (Fair Value Gap)',
        htf: 'H4',
        ltf: 'M15',
        risk_rules: 'Risiko maks 0.75–1% | Hold ke liquidity terdekat',
        description: 'Identifikasi 3-candle imbalance dengan momentum displacement tinggi setelah struktur pecah. Entry di 50% FVG (CE) atau tepi atas gap.',
        reference_image_url: '',
        created_at: now.toISOString()
      }
    ];

    const wStart = new Date(now.getTime() - 14 * 86400000).toISOString().slice(0, 10);
    const wEnd = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
    const reviews = [
      {
        id: 'rev_demo_01',
        period_type: 'weekly',
        start_date: wStart,
        end_date: wEnd,
        rating: 4,
        mistakes: '1. Entry FOMO di sesi Asia pada pair USDJPY.\n2. Cut profit terlalu cepat di GBPUSD (+0.75R) karena ragu.\n3. Overconfident setelah kemenangan besar di XAUUSD.',
        wins: '1. Disiplin menunggu sweep liquidity sebelum entry London/NY.\n2. Stop loss selalu dipasang sejak awal eksekusi.\n3. Konsisten mencatat evaluasi emosi di setiap transaksi.',
        focus_next: 'Hindari membuka posisi di sesi Asia. Terapkan aturan jeda 30 menit setelah menang > 2R atau setelah kena loss untuk mencegah overconfidence dan revenge trade.',
        created_at: now.toISOString()
      }
    ];

    return {
      accounts,
      trades,
      reviews,
      playbook,
      settings: Object.assign({}, C.DEFAULT_SETTINGS, { defaultAccountId: accStdId })
    };
  }

  root.JTDB = {
    uid,
    openDB,
    getAll,
    put,
    bulkPut,
    remove,
    clearStore,
    clearAll,
    loadSnapshot,
    saveSettings,
    exportAll,
    importAll,
    compressImage,
    buildDemoData
  };
})(typeof self !== 'undefined' ? self : this);
