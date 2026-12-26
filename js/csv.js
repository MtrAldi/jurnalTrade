/* Utilitas Import & Export CSV/JSON (MT4/MT5, TradingView, Binance, JurnalTrade) */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    const metrics = require('./metrics.js');
    module.exports = factory(metrics);
  } else {
    root.JTCSV = factory(root.JTMetrics);
  }
})(typeof self !== 'undefined' ? self : this, function (M) {

  const EXPORT_HEADERS = [
    'id', 'account_id', 'pair', 'direction', 'lot_size', 'risk_amount',
    'entry_time', 'exit_time', 'session', 'entry_price', 'sl_price',
    'tp_price', 'exit_price', 'spread_cost', 'commission', 'swap',
    'gross_pnl', 'net_pnl', 'r_multiple', 'status', 'setup_tag',
    'htf', 'ltf', 'confluences', 'followed_plan', 'emotion_tag',
    'screenshot_before_url', 'screenshot_after_url', 'notes'
  ];

  function detectDelimiter(text) {
    const firstLine = (text || '').split(/\r?\n/).find((l) => l.trim().length > 0) || '';
    const counts = {
      ',': (firstLine.match(/,/g) || []).length,
      ';': (firstLine.match(/;/g) || []).length,
      '\t': (firstLine.match(/\t/g) || []).length
    };
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] || ',';
  }

  /**
   * Parser CSV RFC-4180 sederhana (mendukung quoted fields dan escaped quotes)
   */
  function parseCSV(text) {
    const cleanText = String(text || '').replace(/^\uFEFF/, '');
    const delimiter = detectDelimiter(cleanText);
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < cleanText.length; i++) {
      const ch = cleanText[i];
      const next = cleanText[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field.trim());
          if (row.some((c) => c !== '')) rows.push(row);
          row = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field.trim());
          if (row.some((c) => c !== '')) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some((c) => c !== '')) rows.push(row);

    if (rows.length === 0) return { headers: [], rows: [], delimiter };
    return { headers: rows[0], rows: rows.slice(1), delimiter };
  }

  function normHeader(h) {
    return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  /**
   * Normalisasi format tanggal MT4/MT5 ("2026.12.01 14:30:00") atau umum ke ISO string
   */
  function parseFlexibleDate(val) {
    if (!val) return new Date().toISOString();
    const s = String(val).trim();
    // MT4/MT5 format: 2026.12.01 14:30(:00)
    const mtMatch = s.match(/^(\d{4})\.(\d{2})\.(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (mtMatch) {
      const [, y, m, d, hh, mm, ss = '00'] = mtMatch;
      const iso = `${y}-${m}-${d}T${hh}:${mm}:${ss}Z`;
      const dt = new Date(iso);
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
    // Unix timestamp ms or s
    if (/^\d{10,13}$/.test(s)) {
      const n = Number(s);
      const dt = new Date(s.length === 10 ? n * 1000 : n);
      if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    }
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString();
    return new Date().toISOString();
  }

  function parseFlexibleNumber(val) {
    if (val === null || val === undefined || val === '') return null;
    let s = String(val).trim().replace(/[$¢\s]/g, '');
    // Handle comma decimal vs thousand separator
    if (s.includes(',') && s.includes('.')) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (s.includes(',') && !s.includes('.')) {
      // e.g., 1,25 -> 1.25
      s = s.replace(',', '.');
    }
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  /**
   * Deteksi otomatis preset kolom CSV & format sumber
   */
  function detectPreset(headers) {
    const norms = headers.map(normHeader);
    const has = (...keys) => keys.some((k) => norms.includes(k));
    const findIdx = (...keys) => {
      for (const k of keys) {
        const idx = norms.indexOf(k);
        if (idx !== -1) return idx;
      }
      return -1;
    };

    let format = 'generic';
    if (has('setup_tag', 'setuptag') || (has('r_multiple', 'rmultiple') && has('emotion_tag', 'emotiontag'))) {
      format = 'jurnaltrade';
    } else if (has('position', 'ticket', 'order') && has('symbol') && has('profit') && has('volume')) {
      format = 'mt';
    } else if (has('realizedprofit', 'realizedpnl') || has('positionside')) {
      format = 'binance';
    } else if (has('pl', 'closingtime') || (has('fillprice') && has('side'))) {
      format = 'tradingview';
    }

    // Handle duplicate "Price" columns in MT4/MT5 (entry price then exit price)
    const priceIndices = norms.reduce((acc, h, i) => {
      if (h === 'price' || h === 'openprice' || h === 'entryprice') acc.push(i);
      return acc;
    }, []);
    const timeIndices = norms.reduce((acc, h, i) => {
      if (h === 'time' || h === 'opentime' || h === 'entrytime') acc.push(i);
      return acc;
    }, []);

    let entryPrice = findIdx('entryprice', 'openprice', 'avgentryprice', 'fillprice', 'price');
    let exitPrice = findIdx('exitprice', 'closeprice', 'avgprice', 'closingprice');
    if (exitPrice === -1 && priceIndices.length >= 2) {
      entryPrice = priceIndices[0];
      exitPrice = priceIndices[1];
    }

    let entryTime = findIdx('entrytime', 'opentime', 'time');
    let exitTime = findIdx('exittime', 'closetime', 'closingtime', 'updatetime');
    if (exitTime === -1 && timeIndices.length >= 2) {
      entryTime = timeIndices[0];
      exitTime = timeIndices[1];
    }
    if (exitTime === -1 && entryTime !== -1) exitTime = entryTime;

    const mapping = {
      pair: findIdx('pair', 'symbol', 'instrument', 'asset', 'ticker'),
      direction: findIdx('direction', 'type', 'side', 'positionside', 'action'),
      lot_size: findIdx('lotsize', 'volume', 'qty', 'quantity', 'size', 'amount'),
      entry_time: entryTime,
      exit_time: exitTime,
      entry_price: entryPrice,
      exit_price: exitPrice,
      sl_price: findIdx('slprice', 'sl', 'stoploss'),
      tp_price: findIdx('tpprice', 'tp', 'takeprofit'),
      commission: findIdx('commission', 'fee', 'fees'),
      spread_cost: findIdx('spreadcost', 'spread'),
      swap: findIdx('swap'),
      profit: findIdx('netpnl', 'profit', 'realizedprofit', 'realizedpnl', 'pl', 'pnl'),
      risk_amount: findIdx('riskamount', 'risk'),
      setup_tag: findIdx('setuptag', 'setup', 'strategy'),
      htf: findIdx('htf'),
      ltf: findIdx('ltf'),
      emotion_tag: findIdx('emotiontag', 'emotion', 'emosi'),
      followed_plan: findIdx('followedplan', 'discipline'),
      notes: findIdx('notes', 'comment', 'catatan')
    };

    return { format, mapping };
  }

  function normalizeDirection(raw) {
    const s = String(raw || '').toLowerCase();
    if (s.includes('sell') || s.includes('short')) return 'sell';
    if (s.includes('buy') || s.includes('long')) return 'buy';
    return null;
  }

  /**
   * Konversi baris CSV menjadi objek trade siap simpan
   */
  function mapRowsToTrades(rows, mapping, account, opts = {}) {
    const genId = opts.genId || (() => `tr_imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    const jpyUsdRate = opts.jpyUsdRate || 150;
    const profitIsNet = Boolean(opts.profitIsNet);
    const trades = [];
    const skipped = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const get = (k) => (mapping[k] !== undefined && mapping[k] >= 0 ? r[mapping[k]] : '');

      const pair = String(get('pair') || '').trim().toUpperCase().replace(/^([^A-Z0-9]+)/, '');
      const rawDir = get('direction');
      const dir = normalizeDirection(rawDir) || 'buy';

      // Lewati baris balance/deposit/credit di laporan MT4/MT5
      if (/balance|deposit|credit|withdraw/i.test(String(rawDir))) {
        skipped.push({ row: i + 2, reason: 'Baris balance/deposit' });
        continue;
      }
      if (!pair) {
        skipped.push({ row: i + 2, reason: 'Pair/Symbol kosong' });
        continue;
      }

      const lotSize = parseFlexibleNumber(get('lot_size')) || 0;
      const entryTime = parseFlexibleDate(get('entry_time'));
      const exitTime = get('exit_time') ? parseFlexibleDate(get('exit_time')) : entryTime;
      const entryPrice = parseFlexibleNumber(get('entry_price'));
      const exitPrice = parseFlexibleNumber(get('exit_price'));
      const slPrice = parseFlexibleNumber(get('sl_price'));
      const tpPrice = parseFlexibleNumber(get('tp_price'));
      const commission = Math.abs(parseFlexibleNumber(get('commission')) || 0);
      const spreadCost = Math.abs(parseFlexibleNumber(get('spread_cost')) || 0);
      const swap = parseFlexibleNumber(get('swap')) || 0;
      const riskAmount = parseFlexibleNumber(get('risk_amount')) || 0;
      const rawProfit = parseFlexibleNumber(get('profit'));

      let manualGross = null;
      if (rawProfit !== null) {
        // Pada MT4/MT5 & Binance Realized Profit, kolom "Profit" biasanya gross sebelum komisi/swap.
        // Jika profitIsNet = true (mis. JurnalTrade export), balikkan biaya untuk mendapat gross akurat.
        manualGross = profitIsNet ? (rawProfit + commission + spreadCost - swap) : rawProfit;
      }

      const base = {
        id: genId(),
        account_id: account ? account.id : '',
        pair,
        direction: dir,
        lot_size: lotSize,
        risk_amount: riskAmount,
        entry_time: entryTime,
        exit_time: exitTime,
        session: M.detectSession(entryTime),
        entry_price: entryPrice,
        sl_price: slPrice,
        tp_price: tpPrice,
        exit_price: exitPrice,
        spread_cost: spreadCost,
        commission,
        swap,
        manual_gross_pnl: manualGross,
        setup_tag: get('setup_tag') || '',
        htf: get('htf') || '',
        ltf: get('ltf') || '',
        confluences: [],
        followed_plan: parseFollowedPlan(get('followed_plan')),
        emotion_tag: get('emotion_tag') || 'Tenang',
        screenshot_before_url: '',
        screenshot_after_url: '',
        notes: get('notes') || 'Diimpor dari CSV',
        created_at: new Date().toISOString()
      };

      const computed = M.computeTradeMetrics(base, account, jpyUsdRate);
      trades.push(Object.assign(base, {
        gross_pnl: computed.gross_pnl,
        net_pnl: computed.net_pnl,
        r_multiple: computed.r_multiple,
        planned_rr: computed.planned_rr,
        status: computed.status
      }));
    }

    return { trades, skipped };
  }

  function parseFollowedPlan(raw) {
    if (raw === '' || raw === null || raw === undefined) return true;
    const s = String(raw).toLowerCase().trim();
    if (s === 'false' || s === '0' || s === 'tidak' || s === 'no' || s === 'n') return false;
    return true;
  }

  function escapeCSVField(val) {
    const s = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function tradesToCSV(trades) {
    const lines = [EXPORT_HEADERS.join(',')];
    for (const t of trades) {
      const row = EXPORT_HEADERS.map((h) => {
        if (h === 'confluences') {
          return escapeCSVField(Array.isArray(t.confluences) ? t.confluences.join('; ') : (t.confluences || ''));
        }
        if (h === 'screenshot_before_url' || h === 'screenshot_after_url') {
          // Hindari data URL base64 raksasa merusak CSV Excel
          const v = t[h] || '';
          return escapeCSVField(v.startsWith('data:') ? '[embedded-image]' : v);
        }
        return escapeCSVField(t[h]);
      });
      lines.push(row.join(','));
    }
    return lines.join('\r\n');
  }

  return {
    EXPORT_HEADERS,
    detectDelimiter,
    parseCSV,
    parseFlexibleDate,
    parseFlexibleNumber,
    detectPreset,
    mapRowsToTrades,
    tradesToCSV
  };
});
