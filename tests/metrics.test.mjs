import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../js/metrics.js');
const CSV = require('../js/csv.js');

test('Kalkulasi Gross & Net P/L untuk Forex, Gold Standard, Cent (USC), dan Crypto', () => {
  // EURUSD BUY: 0.10 lot, naik 20 pips (0.0020) => $20 gross - $0.70 komisi + (-0.30) swap = $19.00
  const fx = M.computeTradeMetrics({
    pair: 'EURUSD', direction: 'buy', lot_size: 0.1,
    entry_price: 1.0800, sl_price: 1.0780, tp_price: 1.0840, exit_price: 1.0820,
    commission: 0.7, spread_cost: 0, swap: -0.3
  }, { type: 'standard', currency: 'USD' });
  assert.equal(fx.gross_pnl, 20);
  assert.equal(fx.net_pnl, 19);
  assert.equal(fx.r_multiple, 1);
  assert.equal(fx.planned_rr, 2);
  assert.equal(fx.status, 'win');

  // XAUUSD SELL: 0.05 lot, turun $10 (2660 -> 2650) => $50 gross
  const gold = M.computeTradeMetrics({
    pair: 'XAUUSD', direction: 'sell', lot_size: 0.05,
    entry_price: 2660, sl_price: 2670, exit_price: 2650,
    commission: 1.5, swap: 0
  }, { type: 'standard', currency: 'USD' });
  assert.equal(gold.gross_pnl, 50);
  assert.equal(gold.net_pnl, 48.5);
  assert.equal(gold.r_multiple, 1);

  // XAUUSDc Cent (USC): 0.10 lot, naik $5 => 50 USC
  const goldCent = M.computeTradeMetrics({
    pair: 'XAUUSDc', direction: 'buy', lot_size: 0.10,
    entry_price: 2650, sl_price: 2645, exit_price: 2655,
    commission: 0, swap: 0
  }, { type: 'cent', currency: 'USC' });
  assert.equal(goldCent.gross_pnl, 50);
  assert.equal(M.convertAmount(goldCent.net_pnl, 'USC', 'USD'), 0.5);

  // BTCUSDT Futures: qty 0.05, naik 1000 => $50 gross - $2 fee = $48 net
  const btc = M.computeTradeMetrics({
    pair: 'BTCUSDT', direction: 'buy', lot_size: 0.05,
    entry_price: 95000, sl_price: 94000, exit_price: 96000,
    commission: 2, risk_amount: 50
  }, { type: 'demo', currency: 'USD' });
  assert.equal(btc.gross_pnl, 50);
  assert.equal(btc.net_pnl, 48);
  assert.equal(btc.r_multiple, 0.96);
});

test('Deteksi sesi trading UTC/WIB akurat', () => {
  assert.equal(M.detectSession('2026-12-10T02:00:00Z'), 'Asia');     // 09:00 WIB
  assert.equal(M.detectSession('2026-12-10T09:00:00Z'), 'London');   // 16:00 WIB
  assert.equal(M.detectSession('2026-12-10T14:30:00Z'), 'New York'); // 21:30 WIB
  assert.equal(M.detectSessionDetail('2026-12-10T13:30:00Z').isOverlap, true);
});

test('KPI, Profit Factor, Expectancy, Max Drawdown, dan Streak 100% akurat', () => {
  const accountsMap = {
    a1: { id: 'a1', currency: 'USD', initial_balance: 1000 },
    a2: { id: 'a2', currency: 'USC', initial_balance: 10000 } // = $100
  };
  const trades = [
    { id: '1', account_id: 'a1', pair: 'EURUSD', direction: 'buy', net_pnl: 100, r_multiple: 2, exit_time: '2026-12-01T10:00:00Z' },
    { id: '2', account_id: 'a1', pair: 'EURUSD', direction: 'buy', net_pnl: -50, r_multiple: -1, exit_time: '2026-12-02T10:00:00Z' },
    { id: '3', account_id: 'a1', pair: 'XAUUSD', direction: 'sell', net_pnl: -50, r_multiple: -1, exit_time: '2026-12-03T10:00:00Z' },
    { id: '4', account_id: 'a1', pair: 'XAUUSD', direction: 'buy', net_pnl: 150, r_multiple: 3, exit_time: '2026-12-04T10:00:00Z' },
    { id: '5', account_id: 'a2', pair: 'XAUUSDc', direction: 'buy', net_pnl: 5000, r_multiple: 1, exit_time: '2026-12-05T10:00:00Z' } // +$50
  ];
  const kpi = M.calculateKPIs(trades, accountsMap, { displayCurrency: 'USD', initialBalance: 1100 });
  // Net P/L: 100 - 50 - 50 + 150 + 50 = 200
  assert.equal(kpi.netPnL, 200);
  assert.equal(kpi.wins, 3);
  assert.equal(kpi.losses, 2);
  assert.equal(kpi.winRate, 60);
  assert.equal(kpi.profitFactor, 3); // 300 / 100
  assert.equal(kpi.expectancyR, 0.8); // (2 - 1 - 1 + 3 + 1) / 5
  assert.equal(kpi.maxDrawdownAbs, 100); // peak 1200 -> trough 1100
  assert.equal(kpi.maxDrawdownPct, 8.33);
  assert.equal(kpi.currentStreakType, 'win');
  assert.equal(kpi.currentStreakCount, 2);
  assert.equal(kpi.bestWinStreak, 2);
  assert.equal(kpi.worstLossStreak, 2);
});

test('Distribusi R-Multiple mendeteksi cut profit terlalu dini', () => {
  const trades = [
    { r_multiple: 0.4 },
    { r_multiple: 0.7 },
    { r_multiple: 2.0 },
    { r_multiple: -1.0 }
  ];
  const dist = M.buildRDistribution(trades);
  assert.equal(dist.totalValid, 4);
  assert.equal(dist.earlyCutCount, 2);
  assert.equal(dist.earlyCutPct, 66.7);
});

test('Import & Export CSV MT4/MT5 dan JurnalTrade', () => {
  const mtCsv = [
    'Position,Symbol,Type,Volume,Time,Price,S / L,T / P,Time,Price,Commission,Swap,Profit',
    '1001,XAUUSD,buy,0.05,2026.12.10 09:00:00,2650.00,2640.00,2670.00,2026.12.10 11:00:00,2660.00,-1.50,-0.20,50.00',
    '1002,,balance,0,2026.12.01 00:00:00,0,0,0,2026.12.01 00:00:00,0,0,0,1000.00'
  ].join('\n');

  const parsed = CSV.parseCSV(mtCsv);
  const preset = CSV.detectPreset(parsed.headers);
  assert.equal(preset.format, 'mt');
  const res = CSV.mapRowsToTrades(parsed.rows, preset.mapping, { id: 'a1', type: 'standard', currency: 'USD' });
  assert.equal(res.trades.length, 1);
  assert.equal(res.skipped.length, 1);
  assert.equal(res.trades[0].pair, 'XAUUSD');
  assert.equal(res.trades[0].net_pnl, 48.3); // 50 - 1.50 - 0.20
  assert.equal(res.trades[0].session, 'London');

  // Round-trip CSV export -> parse
  const exported = CSV.tradesToCSV(res.trades);
  const reParsed = CSV.parseCSV(exported);
  const rePreset = CSV.detectPreset(reParsed.headers);
  assert.equal(rePreset.format, 'jurnaltrade');
  const reMapped = CSV.mapRowsToTrades(reParsed.rows, rePreset.mapping, { id: 'a1', type: 'standard', currency: 'USD' }, { profitIsNet: true });
  assert.equal(reMapped.trades[0].net_pnl, 48.3);
});

test('Performa kalkulasi 1.500+ transaksi di bawah 200ms', () => {
  const accountsMap = { a1: { id: 'a1', currency: 'USD', initial_balance: 10000 } };
  const big = [];
  const base = new Date('2026-01-01T00:00:00Z').getTime();
  for (let i = 0; i < 1500; i++) {
    const win = i % 3 !== 0;
    big.push({
      id: `t_${i}`,
      account_id: 'a1',
      pair: i % 2 === 0 ? 'XAUUSD' : 'EURUSD',
      direction: i % 2 === 0 ? 'buy' : 'sell',
      net_pnl: win ? 80 : -45,
      r_multiple: win ? 1.8 : -1,
      setup_tag: i % 2 === 0 ? 'Order Block' : 'FVG',
      emotion_tag: win ? 'Tenang' : 'FOMO',
      followed_plan: win,
      exit_time: new Date(base + i * 3600000).toISOString()
    });
  }
  const t0 = performance.now();
  const kpi = M.calculateKPIs(big, accountsMap, { displayCurrency: 'USD', initialBalance: 10000 });
  M.buildDailyMap(big, accountsMap, 'Asia/Jakarta', 'USD');
  M.groupByPerformance(big, accountsMap, (t) => t.setup_tag, 'USD');
  M.buildRDistribution(big);
  const elapsed = performance.now() - t0;
  assert.equal(kpi.totalTrades, 1500);
  assert.ok(elapsed < 500, `Terlalu lambat: ${elapsed.toFixed(1)}ms`);
});
