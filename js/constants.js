/* Konstanta dan konfigurasi default JurnalTrade */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.JTConstants = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const ACCOUNT_TYPES = [
    { id: 'standard', label: 'Standard', desc: 'Akun riil standar (USD)' },
    { id: 'cent', label: 'Cent (USC)', desc: 'Akun sen / micro (1 USD = 100 USC)' },
    { id: 'demo', label: 'Demo / Testnet', desc: 'Akun latihan / testnet' }
  ];

  const CURRENCIES = [
    { id: 'USD', label: 'USD ($)', symbol: '$', factorToUSD: 1 },
    { id: 'USC', label: 'USC (¢)', symbol: '¢', factorToUSD: 0.01 }
  ];

  const POPULAR_PAIRS = [
    'XAUUSD', 'XAUUSDc', 'EURUSD', 'GBPUSD', 'USDJPY', 'GBPJPY',
    'AUDUSD', 'NZDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'XAGUSD',
    'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'NAS100', 'US30'
  ];

  const DEFAULT_SETUPS = [
    'Order Block',
    'FVG (Fair Value Gap)',
    'CHoCH',
    'BOS Continuation',
    'EMA Pullback',
    'Liquidity Sweep',
    'Supply & Demand',
    'Breakout Retest',
    'SNR Bounce'
  ];

  const TIMEFRAMES = [
    'M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'
  ];

  const DEFAULT_CONFLUENCES = [
    'Searah Trend (HTF)',
    'Sesi London / NY',
    'Sweep Liquidity',
    'FVG / Order Block',
    'CHoCH / BOS Valid',
    'RSI Divergence',
    'Support / Resistance Kuat',
    'Risk:Reward >= 1:2',
    'Tidak Ada News High Impact'
  ];

  const EMOTIONS = [
    { id: 'Tenang', label: 'Tenang', color: '#10b981', type: 'positive' },
    { id: 'Disiplin', label: 'Disiplin', color: '#38bdf8', type: 'positive' },
    { id: 'FOMO', label: 'FOMO', color: '#f43f5e', type: 'negative' },
    { id: 'Revenge Trade', label: 'Revenge Trade', color: '#ef4444', type: 'negative' },
    { id: 'Ragu-ragu', label: 'Ragu-ragu', color: '#f59e0b', type: 'warning' },
    { id: 'Serakah', label: 'Serakah', color: '#a855f7', type: 'negative' },
    { id: 'Overconfident', label: 'Overconfident', color: '#fb923c', type: 'warning' }
  ];

  const SESSIONS = [
    { id: 'Asia', label: 'Asia', color: '#38bdf8', utcRange: '00:00–07:59 UTC', wibRange: '07:00–14:59 WIB' },
    { id: 'London', label: 'London', color: '#a78bfa', utcRange: '08:00–12:59 UTC', wibRange: '15:00–19:59 WIB' },
    { id: 'New York', label: 'New York', color: '#f59e0b', utcRange: '13:00–21:59 UTC', wibRange: '20:00–04:59 WIB' }
  ];

  const TIMEZONES = [
    { id: 'Asia/Jakarta', label: 'WIB — Asia/Jakarta (UTC+7)', offsetMinutes: 420 },
    { id: 'Asia/Makassar', label: 'WITA — Asia/Makassar (UTC+8)', offsetMinutes: 480 },
    { id: 'Asia/Jayapura', label: 'WIT — Asia/Jayapura (UTC+9)', offsetMinutes: 540 },
    { id: 'UTC', label: 'UTC (UTC+0)', offsetMinutes: 0 },
    { id: 'Europe/London', label: 'London (UTC+0/+1)', offsetMinutes: 0 },
    { id: 'America/New_York', label: 'New York (UTC-5/-4)', offsetMinutes: -300 }
  ];

  const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const DAYS_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const MONTHS_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const DEFAULT_RISK_RULES = {
    maxRiskPerTradePct: 1.0,
    maxDailyLossPct: 3.0,
    maxTradesPerDay: 5,
    minRR: 2.0
  };

  const DEFAULT_SETTINGS = {
    timezone: 'Asia/Jakarta',
    theme: 'dark',
    defaultAccountId: '',
    customSetups: DEFAULT_SETUPS.slice(),
    customConfluences: DEFAULT_CONFLUENCES.slice(),
    riskRules: Object.assign({}, DEFAULT_RISK_RULES),
    jpyUsdRate: 150
  };

  return {
    ACCOUNT_TYPES,
    CURRENCIES,
    POPULAR_PAIRS,
    DEFAULT_SETUPS,
    TIMEFRAMES,
    DEFAULT_CONFLUENCES,
    EMOTIONS,
    SESSIONS,
    TIMEZONES,
    DAYS_ID,
    DAYS_SHORT_ID,
    MONTHS_ID,
    DEFAULT_RISK_RULES,
    DEFAULT_SETTINGS
  };
});
