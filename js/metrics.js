/* Mesin kalkulasi metrik trading murni (tanpa dependensi DOM) */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.JTMetrics = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {

  const BE_EPSILON = 0.00001;

  function toNum(v, fallback = 0) {
    if (v === null || v === undefined || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function toNullableNum(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  const _fmtCache = new Map();

  function getFormatter(timezone) {
    let fmt = _fmtCache.get(timezone);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
        weekday: 'short'
      });
      _fmtCache.set(timezone, fmt);
    }
    return fmt;
  }

  /**
   * Mendapatkan bagian tanggal & jam di zona waktu pilihan menggunakan Intl.DateTimeFormat (di-cache per timezone)
   */
  function getZonedParts(isoOrDate, timezone = 'Asia/Jakarta') {
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return null;
    try {
      const fmt = getFormatter(timezone);
      const parts = fmt.formatToParts(d);
      const map = {};
      for (const p of parts) map[p.type] = p.value;
      const hour = map.hour === '24' ? 0 : parseInt(map.hour, 10);
      const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
      return {
        year: parseInt(map.year, 10),
        month: parseInt(map.month, 10),
        day: parseInt(map.day, 10),
        hour,
        minute: parseInt(map.minute, 10),
        dayOfWeek: dayMap[map.weekday] !== undefined ? dayMap[map.weekday] : d.getUTCDay(),
        dateKey: `${map.year}-${map.month}-${map.day}`
      };
    } catch {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return {
        year: y,
        month: d.getUTCMonth() + 1,
        day: d.getUTCDate(),
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
        dayOfWeek: d.getUTCDay(),
        dateKey: `${y}-${m}-${day}`
      };
    }
  }

  /**
   * Deteksi sesi trading berdasarkan jam UTC (konsisten untuk semua zona waktu tampilan).
   * - Asia:     00:00–07:59 UTC (07:00–14:59 WIB) & 22:00–23:59 UTC (Sydney/late)
   * - London:   08:00–12:59 UTC (15:00–19:59 WIB)
   * - New York: 13:00–21:59 UTC (20:00–04:59 WIB)
   */
  function detectSession(isoOrDate) {
    if (!isoOrDate) return 'Asia';
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return 'Asia';
    const h = d.getUTCHours();
    if (h >= 8 && h < 13) return 'London';
    if (h >= 13 && h < 22) return 'New York';
    return 'Asia';
  }

  /**
   * Deteksi sesi detail (termasuk info overlap London/NY) untuk ditampilkan sebagai tooltip/badge
   */
  function detectSessionDetail(isoOrDate) {
    if (!isoOrDate) return { session: 'Asia', isOverlap: false };
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return { session: 'Asia', isOverlap: false };
    const h = d.getUTCHours();
    const isOverlap = h >= 12 && h < 16;
    return { session: detectSession(d), isOverlap };
  }

  /**
   * Estimasi contract size per 1 lot berdasarkan pair & tipe akun/mata uang.
   * Mengembalikan { size, quoteIsJPY, isCrypto, note }
   */
  function getInstrumentSpec(pair, accountType = 'standard', currency = 'USD', jpyUsdRate = 150) {
    const raw = String(pair || '').trim();
    const isCentSuffix = /USDc$/i.test(raw) || (raw.length === 7 && raw.endsWith('c'));
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const isCent = accountType === 'cent' || currency === 'USC' || isCentSuffix;

    // Gold (XAU) — cek sebelum crypto agar XAUUSDc tidak salah cocok dengan USDC
    if (clean.startsWith('XAU')) {
      // Standard: 1 lot = 100 oz (USD). Cent (USC): 1 lot = 1 oz = 100 cent-oz => dalam USC: diff * lot * 100
      return { size: 100, quoteFactor: 1, isCrypto: false, isCent, unitLabel: 'Lot' };
    }

    // Silver (XAG)
    if (clean.startsWith('XAG')) {
      return { size: 5000, quoteFactor: 1, isCrypto: false, isCent, unitLabel: 'Lot' };
    }

    // Indeks umum (NAS100, US30, SPX500, GER40)
    if (/^(NAS100|US100|US30|SPX500|US500|GER40|DAX|NDX)/.test(clean)) {
      return { size: 1, quoteFactor: 1, isCrypto: false, isCent, unitLabel: 'Lot' };
    }

    // Forex Cent 7 huruf berakhiran 'c' (mis. EURUSDc, GBPUSDc, USDJPYc) — jangan tertukar dengan crypto USDC
    const baseClean = isCentSuffix ? clean.slice(0, -1) : clean;

    // Pair berakhiran JPY (USDJPY, GBPJPY, EURJPY, dll.)
    if (baseClean.includes('JPY') && baseClean.indexOf('JPY') >= 3) {
      return {
        size: 100000,
        quoteFactor: 1 / Math.max(1, toNum(jpyUsdRate, 150)),
        isCrypto: false,
        isCent,
        unitLabel: 'Lot'
      };
    }

    // Crypto pairs (kuantitas langsung dalam unit koin, bukan lot broker)
    if (!isCentSuffix && /(USDT|USDC|BUSD|FDUSD|PERP)$/.test(clean) && !/^(EUR|GBP|AUD|NZD|USD|CAD|CHF)USDC$/.test(clean)) {
      return { size: 1, quoteFactor: 1, isCrypto: true, isCent: false, unitLabel: 'Qty' };
    }

    // Forex mayor / cross default (1 lot = 100.000 unit; pada akun Cent 1 lot = 1.000 unit = 100.000 cent-unit)
    return { size: 100000, quoteFactor: 1, isCrypto: false, isCent, unitLabel: 'Lot' };
  }

  /**
   * Hitung gross P/L dari parameter eksekusi.
   */
  function calculateGrossPnL({
    pair,
    direction,
    lotSize,
    entryPrice,
    exitPrice,
    accountType = 'standard',
    currency = 'USD',
    jpyUsdRate = 150
  }) {
    const dir = String(direction || 'buy').toLowerCase() === 'sell' ? -1 : 1;
    const lot = toNum(lotSize, 0);
    const entry = toNullableNum(entryPrice);
    const exit = toNullableNum(exitPrice);
    if (entry === null || exit === null || lot <= 0) return 0;
    const spec = getInstrumentSpec(pair, accountType, currency, jpyUsdRate);
    // Untuk pair XXXUSD pada akun USD atau XXXUSDc pada akun USC:
    // Diff * lot * size * quoteFactor
    // Contoh EURUSD Std: 0.10 lot, naik 0.0020 => 0.0020 * 0.1 * 100000 = $20
    // Contoh XAUUSD Std: 0.01 lot, naik 10.00 => 10 * 0.01 * 100 = $10
    // Contoh XAUUSDc Cent (USC): 0.10 lot, naik 10.00 => 10 * 0.10 * 100 = 100 USC ($1.00)
    // Contoh BTCUSDT: qty 0.05, naik 1000 => 1000 * 0.05 * 1 = $50
    let quoteFactor = spec.quoteFactor;
    const clean = String(pair || '').trim().toUpperCase().replace(/C$/, '');
    if (clean === 'USDJPY') {
      quoteFactor = exit > 0 ? 1 / exit : spec.quoteFactor;
    }
    return dir * (exit - entry) * lot * spec.size * quoteFactor;
  }

  /**
   * Hitung metrik turunan untuk 1 transaksi:
   * gross_pnl, net_pnl, r_multiple, planned_rr, status
   * Konvensi biaya:
   * - spread_cost: >= 0, dikurangi dari gross_pnl
   * - commission: >= 0, dikurangi dari gross_pnl (jika input negatif dari broker, tetap diperlakukan sebagai biaya dengan Math.abs)
   * - swap: bertanda (negatif = biaya swap, positif = kredit/bonus swap)
   */
  function computeTradeMetrics(trade, account = null, jpyUsdRate = 150) {
    const accountType = account ? account.type : (trade.account_type || 'standard');
    const currency = account ? account.currency : (trade.currency || 'USD');
    const dir = String(trade.direction || 'buy').toLowerCase() === 'sell' ? -1 : 1;

    const useManualGross = trade.manual_gross_pnl !== null && trade.manual_gross_pnl !== undefined && trade.manual_gross_pnl !== '';
    const grossPnL = useManualGross
      ? toNum(trade.manual_gross_pnl, 0)
      : calculateGrossPnL({
          pair: trade.pair,
          direction: trade.direction,
          lotSize: trade.lot_size,
          entryPrice: trade.entry_price,
          exitPrice: trade.exit_price,
          accountType,
          currency,
          jpyUsdRate
        });

    const spreadCost = Math.abs(toNum(trade.spread_cost, 0));
    const commission = Math.abs(toNum(trade.commission, 0));
    const swap = toNum(trade.swap, 0); // negatif = biaya, positif = dapat swap
    const totalFees = spreadCost + commission;
    const netPnL = round(grossPnL - totalFees + swap, 4);

    const entry = toNullableNum(trade.entry_price);
    const sl = toNullableNum(trade.sl_price);
    const tp = toNullableNum(trade.tp_price);
    const exit = toNullableNum(trade.exit_price);
    const riskAmount = toNum(trade.risk_amount, 0);

    // Hitung R-Multiple
    let rMultiple = null;
    if (riskAmount > 0) {
      rMultiple = round(netPnL / riskAmount, 3);
    } else if (entry !== null && sl !== null && exit !== null) {
      const riskDist = dir * (entry - sl);
      if (riskDist > 0) {
        rMultiple = round((dir * (exit - entry)) / riskDist, 3);
      }
    }

    // Hitung Planned R:R
    let plannedRR = null;
    if (entry !== null && sl !== null && tp !== null) {
      const riskDist = dir * (entry - sl);
      const rewardDist = dir * (tp - entry);
      if (riskDist > 0 && rewardDist > 0) {
        plannedRR = round(rewardDist / riskDist, 2);
      }
    }

    // Status Win / Loss / Break Even
    let status = 'be';
    if (netPnL > BE_EPSILON) status = 'win';
    else if (netPnL < -BE_EPSILON) status = 'loss';

    return {
      gross_pnl: round(grossPnL, 4),
      total_fees: round(totalFees, 4),
      net_pnl: netPnL,
      r_multiple: rMultiple,
      planned_rr: plannedRR,
      status
    };
  }

  function round(n, decimals = 2) {
    if (!Number.isFinite(n)) return 0;
    const f = Math.pow(10, decimals);
    return Math.round((n + Number.EPSILON) * f) / f;
  }

  /**
   * Normalisasi nominal ke mata uang tampilan (USD atau native jika 1 akun dipilih).
   */
  function convertAmount(amount, fromCurrency, targetCurrency = 'USD') {
    const val = toNum(amount, 0);
    if (fromCurrency === targetCurrency) return val;
    if (fromCurrency === 'USC' && targetCurrency === 'USD') return val / 100;
    if (fromCurrency === 'USD' && targetCurrency === 'USC') return val * 100;
    return val;
  }

  /**
   * Urutkan trade secara kronologis (berdasarkan exit_time, lalu entry_time, lalu created_at)
   */
  function sortTradesChronological(trades) {
    return trades.slice().sort((a, b) => {
      const ta = new Date(a.exit_time || a.entry_time || a.created_at || 0).getTime();
      const tb = new Date(b.exit_time || b.entry_time || b.created_at || 0).getTime();
      if (ta !== tb) return ta - tb;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  /**
   * Hitung seluruh KPI performa, equity curve, dan drawdown
   */
  function calculateKPIs(trades, accountsMap, opts = {}) {
    const displayCurrency = opts.displayCurrency || 'USD';
    const initialBalance = toNum(opts.initialBalance, 0);
    const ordered = sortTradesChronological(trades);

    let netPnL = 0;
    let grossWins = 0;
    let grossLosses = 0;
    let wins = 0;
    let losses = 0;
    let breakevens = 0;
    let rSum = 0;
    let rCount = 0;
    let winRSum = 0;
    let winRCount = 0;
    let lossRSum = 0;
    let lossRCount = 0;

    let equity = initialBalance;
    let peak = initialBalance;
    let maxDrawdownAbs = 0;
    let maxDrawdownPct = 0;

    let bestWinStreak = 0;
    let worstLossStreak = 0;
    let curWinRun = 0;
    let curLossRun = 0;
    let currentStreakType = 'none';
    let currentStreakCount = 0;

    const equityCurve = [
      {
        index: 0,
        time: ordered.length ? (ordered[0].entry_time || ordered[0].exit_time) : new Date().toISOString(),
        label: 'Awal',
        pair: '',
        pnl: 0,
        equity: round(initialBalance, 2),
        peak: round(initialBalance, 2),
        drawdown: 0,
        drawdownPct: 0
      }
    ];

    let bestTrade = null;
    let worstTrade = null;

    for (let i = 0; i < ordered.length; i++) {
      const t = ordered[i];
      const acc = accountsMap ? accountsMap[t.account_id] : null;
      const fromCur = acc ? acc.currency : (t.currency || 'USD');
      const pnl = convertAmount(t.net_pnl, fromCur, displayCurrency);
      const r = t.r_multiple !== null && t.r_multiple !== undefined ? toNum(t.r_multiple, null) : null;

      netPnL += pnl;
      equity += pnl;

      if (bestTrade === null || pnl > bestTrade.pnlNorm) {
        bestTrade = { trade: t, pnlNorm: pnl };
      }
      if (worstTrade === null || pnl < worstTrade.pnlNorm) {
        worstTrade = { trade: t, pnlNorm: pnl };
      }

      if (equity > peak) peak = equity;
      const dd = peak - equity;
      const ddPct = peak > 0 ? (dd / peak) * 100 : 0;
      if (dd > maxDrawdownAbs) maxDrawdownAbs = dd;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      if (pnl > BE_EPSILON) {
        wins++;
        grossWins += pnl;
        curWinRun++;
        curLossRun = 0;
        if (curWinRun > bestWinStreak) bestWinStreak = curWinRun;
        currentStreakType = 'win';
        currentStreakCount = curWinRun;
        if (r !== null) {
          winRSum += r;
          winRCount++;
        }
      } else if (pnl < -BE_EPSILON) {
        losses++;
        grossLosses += Math.abs(pnl);
        curLossRun++;
        curWinRun = 0;
        if (curLossRun > worstLossStreak) worstLossStreak = curLossRun;
        currentStreakType = 'loss';
        currentStreakCount = curLossRun;
        if (r !== null) {
          lossRSum += r;
          lossRCount++;
        }
      } else {
        breakevens++;
        // BE tidak memutus streak win/loss aktif
      }

      if (r !== null) {
        rSum += r;
        rCount++;
      }

      equityCurve.push({
        index: i + 1,
        id: t.id,
        time: t.exit_time || t.entry_time || t.created_at,
        pair: t.pair,
        direction: t.direction,
        pnl: round(pnl, 2),
        rMultiple: r,
        equity: round(equity, 2),
        peak: round(peak, 2),
        drawdown: round(dd, 2),
        drawdownPct: round(ddPct, 2)
      });
    }

    const totalTrades = ordered.length;
    const decided = wins + losses;
    const winRate = decided > 0 ? (wins / decided) * 100 : 0;
    const totalWinRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const profitFactor = grossLosses > 0
      ? grossWins / grossLosses
      : (grossWins > 0 ? Infinity : 0);
    const avgWin = wins > 0 ? grossWins / wins : 0;
    const avgLoss = losses > 0 ? grossLosses / losses : 0;
    const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : (avgWin > 0 ? Infinity : 0);
    const expectancyR = rCount > 0 ? rSum / rCount : null;
    const expectancyAmount = totalTrades > 0 ? netPnL / totalTrades : 0;
    const avgWinR = winRCount > 0 ? winRSum / winRCount : null;
    const avgLossR = lossRCount > 0 ? lossRSum / lossRCount : null;
    const netPnLPct = initialBalance > 0 ? (netPnL / initialBalance) * 100 : 0;
    const currentBalance = initialBalance + netPnL;

    return {
      totalTrades,
      wins,
      losses,
      breakevens,
      netPnL: round(netPnL, 2),
      netPnLPct: round(netPnLPct, 2),
      initialBalance: round(initialBalance, 2),
      currentBalance: round(currentBalance, 2),
      displayCurrency,
      winRate: round(winRate, 2),
      totalWinRate: round(totalWinRate, 2),
      grossWins: round(grossWins, 2),
      grossLosses: round(grossLosses, 2),
      profitFactor: profitFactor === Infinity ? Infinity : round(profitFactor, 2),
      avgWin: round(avgWin, 2),
      avgLoss: round(avgLoss, 2),
      payoffRatio: payoffRatio === Infinity ? Infinity : round(payoffRatio, 2),
      expectancyR: expectancyR !== null ? round(expectancyR, 2) : null,
      expectancyAmount: round(expectancyAmount, 2),
      avgWinR: avgWinR !== null ? round(avgWinR, 2) : null,
      avgLossR: avgLossR !== null ? round(avgLossR, 2) : null,
      totalR: rCount > 0 ? round(rSum, 2) : null,
      maxDrawdownAbs: round(maxDrawdownAbs, 2),
      maxDrawdownPct: round(maxDrawdownPct, 2),
      currentStreakType,
      currentStreakCount,
      bestWinStreak,
      worstLossStreak,
      bestTrade,
      worstTrade,
      equityCurve
    };
  }

  /**
   * Peta P/L harian berdasarkan dateKey YYYY-MM-DD di zona waktu pilihan
   */
  function buildDailyMap(trades, accountsMap, timezone = 'Asia/Jakarta', displayCurrency = 'USD') {
    const map = {};
    for (const t of trades) {
      const refTime = t.exit_time || t.entry_time || t.created_at;
      const parts = getZonedParts(refTime, timezone);
      if (!parts) continue;
      const key = parts.dateKey;
      if (!map[key]) {
        map[key] = { dateKey: key, pnl: 0, trades: 0, wins: 0, losses: 0, breakevens: 0, ids: [] };
      }
      const acc = accountsMap ? accountsMap[t.account_id] : null;
      const fromCur = acc ? acc.currency : (t.currency || 'USD');
      const pnl = convertAmount(t.net_pnl, fromCur, displayCurrency);
      map[key].pnl = round(map[key].pnl + pnl, 2);
      map[key].trades++;
      map[key].ids.push(t.id);
      if (pnl > BE_EPSILON) map[key].wins++;
      else if (pnl < -BE_EPSILON) map[key].losses++;
      else map[key].breakevens++;
    }
    return map;
  }

  /**
   * Agregasi generik berdasarkan fungsi keyFn
   */
  function groupByPerformance(trades, accountsMap, keyFn, displayCurrency = 'USD') {
    const buckets = {};
    for (const t of trades) {
      const rawKey = keyFn(t);
      const keys = Array.isArray(rawKey) ? rawKey : [rawKey];
      const acc = accountsMap ? accountsMap[t.account_id] : null;
      const fromCur = acc ? acc.currency : (t.currency || 'USD');
      const pnl = convertAmount(t.net_pnl, fromCur, displayCurrency);
      const r = t.r_multiple !== null && t.r_multiple !== undefined ? toNum(t.r_multiple, null) : null;

      for (const k of keys) {
        const label = (k === null || k === undefined || k === '') ? 'Tidak Ditandai' : String(k);
        if (!buckets[label]) {
          buckets[label] = {
            key: label,
            trades: 0,
            wins: 0,
            losses: 0,
            breakevens: 0,
            grossWins: 0,
            grossLosses: 0,
            netPnL: 0,
            rSum: 0,
            rCount: 0
          };
        }
        const b = buckets[label];
        b.trades++;
        b.netPnL += pnl;
        if (pnl > BE_EPSILON) {
          b.wins++;
          b.grossWins += pnl;
        } else if (pnl < -BE_EPSILON) {
          b.losses++;
          b.grossLosses += Math.abs(pnl);
        } else {
          b.breakevens++;
        }
        if (r !== null) {
          b.rSum += r;
          b.rCount++;
        }
      }
    }

    return Object.values(buckets).map((b) => {
      const decided = b.wins + b.losses;
      return {
        key: b.key,
        trades: b.trades,
        wins: b.wins,
        losses: b.losses,
        breakevens: b.breakevens,
        netPnL: round(b.netPnL, 2),
        winRate: decided > 0 ? round((b.wins / decided) * 100, 1) : 0,
        profitFactor: b.grossLosses > 0 ? round(b.grossWins / b.grossLosses, 2) : (b.grossWins > 0 ? Infinity : 0),
        avgR: b.rCount > 0 ? round(b.rSum / b.rCount, 2) : null,
        totalR: b.rCount > 0 ? round(b.rSum, 2) : null
      };
    });
  }

  /**
   * Distribusi R-Multiple ke dalam histogram bucket
   */
  function buildRDistribution(trades) {
    const defs = [
      { key: '< -2R', min: -Infinity, max: -2, count: 0, type: 'loss' },
      { key: '-2 s/d -1R', min: -2, max: -1, count: 0, type: 'loss' },
      { key: '-1 s/d 0R', min: -1, max: -0.05, count: 0, type: 'loss' },
      { key: 'BE (~0R)', min: -0.05, max: 0.05, count: 0, type: 'be' },
      { key: '0 s/d 1R', min: 0.05, max: 1, count: 0, type: 'win' },
      { key: '1 s/d 2R', min: 1, max: 2, count: 0, type: 'win' },
      { key: '2 s/d 3R', min: 2, max: 3, count: 0, type: 'win' },
      { key: '> 3R', min: 3, max: Infinity, count: 0, type: 'win' }
    ];
    let totalValid = 0;
    let earlyCutCount = 0;
    let winCount = 0;

    for (const t of trades) {
      if (t.r_multiple === null || t.r_multiple === undefined || t.r_multiple === '') continue;
      const r = toNum(t.r_multiple, null);
      if (r === null) continue;
      totalValid++;
      if (r > 0.05) {
        winCount++;
        if (r < 1) earlyCutCount++;
      }
      for (const b of defs) {
        if (r >= b.min && r < b.max) {
          b.count++;
          break;
        }
      }
    }
    return {
      buckets: defs,
      totalValid,
      earlyCutCount,
      earlyCutPct: winCount > 0 ? round((earlyCutCount / winCount) * 100, 1) : 0
    };
  }

  /**
   * Pemeriksaan aturan manajemen risiko harian terhadap Playbook
   */
  function checkDailyRiskStatus(trades, accountsMap, riskRules, timezone = 'Asia/Jakarta', displayCurrency = 'USD', initialBalance = 0, referenceDate = new Date()) {
    const refParts = getZonedParts(referenceDate, timezone);
    if (!refParts) return { dateKey: '', dailyPnL: 0, dailyLossPct: 0, tradeCount: 0, breachedLoss: false, breachedCount: false };

    let dailyPnL = 0;
    let tradeCount = 0;
    for (const t of trades) {
      const p = getZonedParts(t.exit_time || t.entry_time || t.created_at, timezone);
      if (p && p.dateKey === refParts.dateKey) {
        const acc = accountsMap ? accountsMap[t.account_id] : null;
        const fromCur = acc ? acc.currency : (t.currency || 'USD');
        dailyPnL += convertAmount(t.net_pnl, fromCur, displayCurrency);
        tradeCount++;
      }
    }
    const dailyLossPct = initialBalance > 0 && dailyPnL < 0
      ? round((Math.abs(dailyPnL) / initialBalance) * 100, 2)
      : 0;

    return {
      dateKey: refParts.dateKey,
      dailyPnL: round(dailyPnL, 2),
      dailyLossPct,
      tradeCount,
      breachedLoss: riskRules && riskRules.maxDailyLossPct > 0 ? dailyLossPct >= riskRules.maxDailyLossPct : false,
      breachedCount: riskRules && riskRules.maxTradesPerDay > 0 ? tradeCount > riskRules.maxTradesPerDay : false
    };
  }

  /**
   * Format angka mata uang rapi
   */
  function formatMoney(val, currency = 'USD', showSign = false) {
    const n = toNum(val, 0);
    const abs = Math.abs(n);
    const formatted = abs.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    const sign = n < -BE_EPSILON ? '-' : (showSign && n > BE_EPSILON ? '+' : '');
    if (currency === 'USC') {
      return `${sign}${formatted} USC`;
    }
    return `${sign}$${formatted}`;
  }

  return {
    BE_EPSILON,
    toNum,
    toNullableNum,
    round,
    getZonedParts,
    detectSession,
    detectSessionDetail,
    getInstrumentSpec,
    calculateGrossPnL,
    computeTradeMetrics,
    convertAmount,
    sortTradesChronological,
    calculateKPIs,
    buildDailyMap,
    groupByPerformance,
    buildRDistribution,
    checkDailyRiskStatus,
    formatMoney
  };
});
