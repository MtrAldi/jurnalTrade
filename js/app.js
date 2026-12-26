/* JurnalTrade — Aplikasi SPA Lengkap sesuai PRD v1.0 */
(function () {
  const C = window.JTConstants;
  const M = window.JTMetrics;
  const CSV = window.JTCSV;
  const DB = window.JTDB;
  const Charts = window.JTCharts;

  const VIEW_TITLES = {
    dashboard: 'Dashboard Performa',
    log: 'Catat Transaksi',
    trades: 'Riwayat Trade',
    reports: 'Analitik Mendalam',
    playbook: 'Playbook & Trading Plan',
    reviews: 'Jurnal Review',
    settings: 'Pengaturan & Backup'
  };

  const state = {
    view: 'dashboard',
    accounts: [],
    trades: [],
    reviews: [],
    playbook: [],
    settings: Object.assign({}, C.DEFAULT_SETTINGS),
    // Filter global
    accountFilter: 'all',
    rangeFilter: 'all',
    // Heatmap bulan aktif
    heatmapYear: new Date().getFullYear(),
    heatmapMonth: new Date().getMonth(),
    // Filter halaman Riwayat Trade
    tradeFilters: {
      search: '',
      dateFrom: '',
      dateTo: '',
      pair: '',
      setup: '',
      status: '',
      session: '',
      emotion: '',
      plan: ''
    },
    tradeSort: { key: 'exit_time', dir: 'desc' },
    tradePage: 1,
    tradePageSize: 25,
    // Mode form edit
    editingTradeId: null,
    formDraftScreenshots: { before: '', after: '' },
    activeDropTarget: 'before',
    // Subtab Reports
    reportTab: 'setup',
    // Edit Review
    editingReviewId: null
  };

  // ================= Util =================
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function toast(message, type = 'info', duration = 3200) {
    const c = $('#toast-container');
    if (!c) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    c.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, duration);
  }

  function getAccountsMap() {
    const map = {};
    for (const a of state.accounts) map[a.id] = a;
    return map;
  }

  function getDisplayCurrency() {
    if (state.accountFilter !== 'all') {
      const acc = state.accounts.find((a) => a.id === state.accountFilter);
      if (acc) return acc.currency;
    }
    return 'USD';
  }

  function getInitialBalanceForSelection() {
    if (state.accountFilter !== 'all') {
      const acc = state.accounts.find((a) => a.id === state.accountFilter);
      return acc ? M.toNum(acc.initial_balance, 0) : 0;
    }
    return state.accounts.reduce((sum, a) => sum + M.convertAmount(a.initial_balance, a.currency, 'USD'), 0);
  }

  function getFilteredTradesGlobal() {
    let list = state.trades;
    if (state.accountFilter !== 'all') {
      list = list.filter((t) => t.account_id === state.accountFilter);
    }
    const r = state.rangeFilter;
    if (r !== 'all') {
      const now = new Date();
      let cutoff = null;
      if (r === '7' || r === '30' || r === '90') {
        cutoff = new Date(now.getTime() - Number(r) * 86400000);
      } else if (r === 'month') {
        const p = M.getZonedParts(now, state.settings.timezone);
        cutoff = p ? new Date(Date.UTC(p.year, p.month - 1, 1) - 7 * 3600000) : null;
      } else if (r === 'year') {
        const p = M.getZonedParts(now, state.settings.timezone);
        cutoff = p ? new Date(Date.UTC(p.year, 0, 1) - 7 * 3600000) : null;
      }
      if (cutoff) {
        const cutMs = cutoff.getTime();
        list = list.filter((t) => new Date(t.exit_time || t.entry_time || t.created_at).getTime() >= cutMs);
      }
    }
    return list;
  }

  function formatDateTimeShort(iso) {
    if (!iso) return '—';
    const p = M.getZonedParts(iso, state.settings.timezone);
    if (!p) return '—';
    return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${String(p.year).slice(-2)} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  }

  function toLocalInputValue(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function statusBadge(status) {
    if (status === 'win') return '<span class="badge badge-win">WIN</span>';
    if (status === 'loss') return '<span class="badge badge-loss">LOSS</span>';
    return '<span class="badge badge-be">BE</span>';
  }

  function emotionBadge(emo) {
    const info = C.EMOTIONS.find((e) => e.id === emo);
    if (!info) return `<span class="badge badge-neutral">${esc(emo || '—')}</span>`;
    return `<span class="badge" style="background:${info.color}22;color:${info.color};border-color:${info.color}55">${esc(info.label)}</span>`;
  }

  function sessionBadge(ses) {
    const info = C.SESSIONS.find((s) => s.id === ses);
    const col = info ? info.color : '#94a3b8';
    return `<span class="badge" style="background:${col}1f;color:${col};border-color:${col}44">${esc(ses || '—')}</span>`;
  }

  function downloadFile(content, filename, mime = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#f3f6fa' : '#080c14');
  }

  function openLightbox(src) {
    if (!src) return;
    $('#lightbox-img').src = src;
    $('#lightbox').classList.add('open');
  }

  function closeModal() {
    const ov = $('#modal-overlay');
    ov.classList.remove('open', 'drawer-mode');
    ov.innerHTML = '';
  }

  function openModal(html, opts = {}) {
    const ov = $('#modal-overlay');
    ov.className = 'overlay open' + (opts.drawer ? ' drawer-mode' : '');
    if (opts.drawer) {
      ov.innerHTML = `<div class="drawer">${html}</div>`;
    } else {
      const sz = opts.size === 'lg' ? ' modal-lg' : (opts.size === 'sm' ? ' modal-sm' : '');
      ov.innerHTML = `<div class="modal${sz}">${html}</div>`;
    }
    $$('[data-close-modal]', ov).forEach((b) => b.addEventListener('click', closeModal));
  }

  // Mobile subnav helper untuk akses Playbook / Review / Settings
  function mobileMoreNav(active) {
    return `<div class="subtabs mb-16 mobile-only-more" style="display:none">
      <button type="button" class="subtab ${active === 'playbook' ? 'active' : ''}" data-go-view="playbook">Playbook</button>
      <button type="button" class="subtab ${active === 'reviews' ? 'active' : ''}" data-go-view="reviews">Review</button>
      <button type="button" class="subtab ${active === 'settings' ? 'active' : ''}" data-go-view="settings">Pengaturan</button>
    </div>`;
  }

  function bindMoreNav(root) {
    if (window.innerWidth <= 960) {
      $$('.mobile-only-more', root).forEach((el) => { el.style.display = 'inline-flex'; });
    }
    $$('[data-go-view]', root).forEach((b) => {
      b.addEventListener('click', () => navigate(b.dataset.goView));
    });
  }

  function refreshAccountSelect() {
    const sel = $('#global-account-filter');
    if (!sel) return;
    const prev = state.accountFilter;
    let opts = `<option value="all">Semua Akun (USD)</option>`;
    for (const a of state.accounts) {
      opts += `<option value="${esc(a.id)}">${esc(a.name)} (${esc(a.currency)})</option>`;
    }
    sel.innerHTML = opts;
    sel.value = (prev === 'all' || state.accounts.some((a) => a.id === prev)) ? prev : 'all';
    state.accountFilter = sel.value;
  }

  function updateNavHighlight() {
    $$('#sidebar-nav .nav-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === state.view);
    });
    $$('#mobile-nav .bottom-nav-btn').forEach((b) => {
      const isMore = ['playbook', 'reviews', 'settings'].includes(state.view) && b.dataset.view === 'playbook';
      b.classList.toggle('active', b.dataset.view === state.view || isMore);
    });
    $('#page-title').textContent = VIEW_TITLES[state.view] || 'JurnalTrade';
  }

  function navigate(view, opts = {}) {
    Charts.hideTooltip();
    state.view = view;
    if (view !== 'log' && !opts.keepEdit) {
      state.editingTradeId = null;
    }
    updateNavHighlight();
    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function renderCurrentView() {
    const root = $('#view-container');
    if (!root) return;
    switch (state.view) {
      case 'dashboard': renderDashboard(root); break;
      case 'log': renderLogForm(root, optsFromEdit()); break;
      case 'trades': renderTradesView(root); break;
      case 'reports': renderReportsView(root); break;
      case 'playbook': renderPlaybookView(root); break;
      case 'reviews': renderReviewsView(root); break;
      case 'settings': renderSettingsView(root); break;
      default: renderDashboard(root);
    }
  }

  function optsFromEdit() {
    if (!state.editingTradeId) return null;
    return state.trades.find((t) => t.id === state.editingTradeId) || null;
  }

  // ================= 1. DASHBOARD =================
  function renderDashboard(root) {
    const trades = getFilteredTradesGlobal();
    const accMap = getAccountsMap();
    const cur = getDisplayCurrency();
    const initBal = getInitialBalanceForSelection();
    const kpi = M.calculateKPIs(trades, accMap, { displayCurrency: cur, initialBalance: initBal });
    const dailyMap = M.buildDailyMap(trades, accMap, state.settings.timezone, cur);

    // Peringatan risiko harian (berdasarkan trade hari ini di zona waktu pilihan)
    const riskToday = M.checkDailyRiskStatus(
      trades,
      accMap,
      state.settings.riskRules,
      state.settings.timezone,
      cur,
      initBal,
      new Date()
    );
    let riskBanner = '';
    if (riskToday.breachedLoss) {
      riskBanner = `<div class="alert alert-danger"><span>⚠️</span><div><strong>Batas Rugi Harian Tercapai!</strong> Rugi hari ini <strong>${M.formatMoney(riskToday.dailyPnL, cur)} (${riskToday.dailyLossPct}%)</strong> sudah melewati batas Playbook (${state.settings.riskRules.maxDailyLossPct}%). Pertimbangkan berhenti trading hari ini.</div></div>`;
    } else if (riskToday.breachedCount) {
      riskBanner = `<div class="alert alert-warn"><span>⚠️</span><div><strong>Frekuensi Trade Tinggi:</strong> Anda sudah membuka <strong>${riskToday.tradeCount} transaksi</strong> hari ini (batas Playbook: ${state.settings.riskRules.maxTradesPerDay}). Jaga kualitas setup & hindari overtrading.</div></div>`;
    }

    const pfDisplay = kpi.profitFactor === Infinity ? '∞' : kpi.profitFactor.toFixed(2);
    const expDisplay = kpi.expectancyR !== null ? `${kpi.expectancyR >= 0 ? '+' : ''}${kpi.expectancyR.toFixed(2)}R` : '—';
    const streakLabel = kpi.currentStreakType === 'win'
      ? `${kpi.currentStreakCount} Win`
      : (kpi.currentStreakType === 'loss' ? `${kpi.currentStreakCount} Loss` : '—');
    const streakColor = kpi.currentStreakType === 'win' ? 'text-win' : (kpi.currentStreakType === 'loss' ? 'text-loss' : '');
    const payoffDisp = kpi.payoffRatio === Infinity ? '∞' : `${kpi.payoffRatio.toFixed(2)}x`;

    const recent = M.sortTradesChronological(trades).reverse().slice(0, 6);

    const sessionRows = M.groupByPerformance(trades, accMap, (t) => t.session || M.detectSession(t.entry_time), cur);
    const sessionOrder = ['Asia', 'London', 'New York'];
    const sessionItems = sessionOrder.map((s) => {
      const found = sessionRows.find((r) => r.key === s) || { key: s, trades: 0, netPnL: 0, winRate: 0, avgR: null };
      const sInfo = C.SESSIONS.find((x) => x.id === s);
      return {
        label: s,
        fullLabel: `${s} (${sInfo ? sInfo.wibRange : ''})`,
        value: found.netPnL,
        meta: [
          ['Transaksi', String(found.trades)],
          ['Win Rate', `${found.winRate}%`],
          ['Avg R', found.avgR !== null ? `${found.avgR >= 0 ? '+' : ''}${found.avgR}R` : '—']
        ]
      };
    });

    root.innerHTML = `
      ${riskBanner}
      <div class="kpi-grid">
        <div class="kpi-card ${kpi.netPnL >= 0 ? 'accent-win' : 'accent-loss'}">
          <div class="kpi-label">Net Profit / Loss</div>
          <div class="kpi-value ${kpi.netPnL >= 0 ? 'text-win' : 'text-loss'}">${M.formatMoney(kpi.netPnL, cur, true)}</div>
          <div class="kpi-meta">
            <span class="badge ${kpi.netPnLPct >= 0 ? 'badge-win' : 'badge-loss'}">${kpi.netPnLPct >= 0 ? '+' : ''}${kpi.netPnLPct.toFixed(2)}%</span>
            <span>Saldo: ${M.formatMoney(kpi.currentBalance, cur)}</span>
          </div>
        </div>

        <div class="kpi-card accent-blue">
          <div class="kpi-label">Win Rate & PF</div>
          <div class="kpi-value">${kpi.winRate.toFixed(1)}%</div>
          <div class="kpi-meta">
            <span>PF <strong class="${kpi.profitFactor >= 1.5 ? 'text-win' : (kpi.profitFactor < 1 && kpi.totalTrades > 0 ? 'text-loss' : '')}">${pfDisplay}</strong></span>
            <span>·</span>
            <span>${kpi.wins}W / ${kpi.losses}L / ${kpi.breakevens}BE</span>
          </div>
        </div>

        <div class="kpi-card ${kpi.expectancyR !== null && kpi.expectancyR >= 0 ? 'accent-win' : 'accent-amber'}">
          <div class="kpi-label">Expectancy (R)</div>
          <div class="kpi-value ${kpi.expectancyR > 0 ? 'text-win' : (kpi.expectancyR < 0 ? 'text-loss' : '')}">${expDisplay}</div>
          <div class="kpi-meta">
            <span>Avg: ${M.formatMoney(kpi.expectancyAmount, cur, true)} / tr</span>
          </div>
        </div>

        <div class="kpi-card accent-blue">
          <div class="kpi-label">Avg Win vs Loss</div>
          <div class="kpi-value" style="font-size:17px">
            <span class="text-win">${M.formatMoney(kpi.avgWin, cur)}</span>
          </div>
          <div class="kpi-meta">
            <span class="text-loss">Loss: ${M.formatMoney(kpi.avgLoss, cur)}</span>
            <span>· RR ${payoffDisp}</span>
          </div>
        </div>

        <div class="kpi-card accent-loss">
          <div class="kpi-label">Max Drawdown</div>
          <div class="kpi-value text-loss">${kpi.maxDrawdownPct.toFixed(2)}%</div>
          <div class="kpi-meta">
            <span>-${M.formatMoney(kpi.maxDrawdownAbs, cur)} dari puncak</span>
          </div>
        </div>

        <div class="kpi-card ${kpi.currentStreakType === 'win' ? 'accent-win' : (kpi.currentStreakType === 'loss' ? 'accent-loss' : '')}">
          <div class="kpi-label">Current Streak</div>
          <div class="kpi-value ${streakColor}">${streakLabel}</div>
          <div class="kpi-meta">
            <span class="text-win">Best: ${kpi.bestWinStreak}W</span>
            <span>·</span>
            <span class="text-loss">Worst: ${kpi.worstLossStreak}L</span>
          </div>
        </div>
      </div>

      <div class="grid-dashboard-main">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Equity Curve</h2>
              <div class="card-subtitle">Pertumbuhan saldo dari ${M.formatMoney(initBal, cur)} (${kpi.totalTrades} transaksi)</div>
            </div>
            ${kpi.totalR !== null ? `<span class="badge ${kpi.totalR >= 0 ? 'badge-win' : 'badge-loss'} badge-num">Total: ${kpi.totalR >= 0 ? '+' : ''}${kpi.totalR}R</span>` : ''}
          </div>
          <div class="chart-box">
            <canvas id="dash-equity-canvas"></canvas>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Calendar Heatmap</h2>
              <div class="card-subtitle">Klik tanggal untuk memfilter riwayat trade</div>
            </div>
          </div>
          <div id="dash-heatmap"></div>
        </div>
      </div>

      <div class="grid-dashboard-sub">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Performa per Sesi</h2>
              <div class="card-subtitle">Perbandingan Asia, London, dan New York (Net P/L)</div>
            </div>
          </div>
          <div class="chart-box chart-box-sm">
            <canvas id="dash-session-canvas"></canvas>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Transaksi Terbaru</h2>
              <div class="card-subtitle">Klik baris untuk melihat detail & screenshot</div>
            </div>
            <button type="button" class="btn btn-sm btn-ghost" id="dash-see-all">Lihat Semua →</button>
          </div>
          ${recent.length === 0 ? `
            <div class="empty-state">
              <h4>Belum ada transaksi</h4>
              <p>Mulai catat trade pertama Anda dalam hitungan detik atau muat data demo di Pengaturan.</p>
              <button type="button" class="btn btn-primary btn-sm" id="dash-empty-log">+ Catat Trade Pertama</button>
            </div>
          ` : `
            <div class="table-wrap">
              <table class="data-table compact">
                <thead>
                  <tr>
                    <th>Pair</th>
                    <th>Arah</th>
                    <th>Sesi</th>
                    <th>Setup</th>
                    <th class="num">R</th>
                    <th class="num">Net P/L</th>
                  </tr>
                </thead>
                <tbody>
                  ${recent.map((t) => {
                    const acc = accMap[t.account_id];
                    const tCur = acc ? acc.currency : 'USD';
                    return `<tr class="clickable" data-trade-id="${esc(t.id)}">
                      <td class="pair-cell">${esc(t.pair)}</td>
                      <td><span class="badge ${t.direction === 'buy' ? 'badge-buy' : 'badge-sell'}">${t.direction === 'buy' ? 'BUY' : 'SELL'}</span></td>
                      <td>${sessionBadge(t.session)}</td>
                      <td class="text-secondary">${esc(t.setup_tag || '—')}</td>
                      <td class="num ${t.r_multiple > 0 ? 'text-win' : (t.r_multiple < 0 ? 'text-loss' : '')}">${t.r_multiple !== null && t.r_multiple !== undefined ? `${t.r_multiple >= 0 ? '+' : ''}${t.r_multiple}R` : '—'}</td>
                      <td class="num ${t.net_pnl > 0 ? 'text-win' : (t.net_pnl < 0 ? 'text-loss' : 'text-be')}" style="font-weight:700">${M.formatMoney(t.net_pnl, tCur, true)}</td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    `;

    // Render grafik setelah DOM siap
    requestAnimationFrame(() => {
      Charts.renderEquityCurve($('#dash-equity-canvas'), kpi.equityCurve, {
        currency: cur,
        timezone: state.settings.timezone
      });
      Charts.renderBarChart($('#dash-session-canvas'), sessionItems, {
        currency: cur,
        mode: 'pnl',
        valueLabel: 'Net P/L'
      });
      const drawHeatmap = (y, m) => {
        state.heatmapYear = y;
        state.heatmapMonth = m;
        Charts.renderCalendarHeatmap($('#dash-heatmap'), dailyMap, y, m, {
          currency: cur,
          timezone: state.settings.timezone,
          onChangeMonth: drawHeatmap,
          onSelectDay: (dateKey) => {
            state.tradeFilters.dateFrom = dateKey;
            state.tradeFilters.dateTo = dateKey;
            state.tradePage = 1;
            navigate('trades');
          }
        });
      };
      drawHeatmap(state.heatmapYear, state.heatmapMonth);
    });

    const seeAll = $('#dash-see-all');
    if (seeAll) seeAll.addEventListener('click', () => navigate('trades'));
    const emptyLog = $('#dash-empty-log');
    if (emptyLog) emptyLog.addEventListener('click', () => navigate('log'));
    $$('tr[data-trade-id]', root).forEach((tr) => {
      tr.addEventListener('click', () => openTradeDetailDrawer(tr.dataset.tradeId));
    });
  }

  // ================= 2. FORM CATAT TRADE =================
  function renderLogForm(root, existing = null) {
    if (state.accounts.length === 0) {
      root.innerHTML = `<div class="card empty-state">
        <h4>Belum ada akun trading</h4>
        <p>Buat minimal 1 akun (Standard, Cent/USC, atau Demo) terlebih dahulu sebelum mencatat transaksi.</p>
        <button type="button" class="btn btn-primary" id="btn-go-settings-acc">Buat Akun di Pengaturan</button>
      </div>`;
      $('#btn-go-settings-acc').addEventListener('click', () => navigate('settings'));
      return;
    }

    const isEdit = Boolean(existing);
    const defaultAccId = isEdit
      ? existing.account_id
      : (state.accountFilter !== 'all' ? state.accountFilter : (state.settings.defaultAccountId || state.accounts[0].id));
    const nowIso = new Date().toISOString();
    const t = existing || {
      account_id: defaultAccId,
      pair: 'XAUUSD',
      direction: 'buy',
      lot_size: 0.05,
      risk_amount: '',
      entry_time: nowIso,
      exit_time: nowIso,
      entry_price: '',
      sl_price: '',
      tp_price: '',
      exit_price: '',
      spread_cost: 0,
      commission: 0,
      swap: 0,
      manual_gross_pnl: '',
      setup_tag: '',
      htf: 'H4',
      ltf: 'M15',
      confluences: [],
      followed_plan: true,
      emotion_tag: 'Tenang',
      screenshot_before_url: '',
      screenshot_after_url: '',
      notes: ''
    };

    state.formDraftScreenshots = {
      before: t.screenshot_before_url || '',
      after: t.screenshot_after_url || ''
    };
    const useManualGross = t.manual_gross_pnl !== null && t.manual_gross_pnl !== undefined && t.manual_gross_pnl !== '';

    root.innerHTML = `
      <form id="trade-form" autocomplete="off">
        <div class="live-preview-bar" id="live-preview-bar">
          <div class="preview-item"><span>Net P/L (Otomatis)</span><strong class="num" id="pv-net">$0.00</strong></div>
          <div class="preview-item"><span>R-Multiple</span><strong class="num" id="pv-r">—</strong></div>
          <div class="preview-item"><span>Status</span><strong id="pv-status"><span class="badge badge-be">BE</span></strong></div>
          <div class="preview-item"><span>Sesi Terdeteksi</span><strong id="pv-session">${sessionBadge(M.detectSession(t.entry_time))}</strong></div>
          <div class="preview-item"><span>Planned R:R</span><strong class="num" id="pv-rr">—</strong></div>
        </div>
        <div id="pv-risk-warning"></div>

        <!-- Kelompok 1: Data Eksekusi (Wajib) -->
        <div class="form-section">
          <h3 class="form-section-title"><span class="step-pill">1</span> Data Eksekusi (Wajib)</h3>
          <div class="form-grid">
            <div class="field">
              <label for="f-account">Akun Trading <span class="req">*</span></label>
              <select id="f-account" class="control" required>
                ${state.accounts.map((a) => `<option value="${esc(a.id)}" ${a.id === t.account_id ? 'selected' : ''}>${esc(a.name)} (${esc(a.currency)})</option>`).join('')}
              </select>
            </div>

            <div class="field">
              <label for="f-pair">Pair / Aset <span class="req">*</span></label>
              <input id="f-pair" class="control" list="pairs-datalist" value="${esc(t.pair)}" placeholder="Mis. XAUUSD, EURUSD" required>
              <datalist id="pairs-datalist">${C.POPULAR_PAIRS.map((p) => `<option value="${p}"></option>`).join('')}</datalist>
              <div class="chip-group" style="margin-top:2px">
                ${['XAUUSD', 'XAUUSDc', 'EURUSD', 'BTCUSDT'].map((p) => `<button type="button" class="chip" style="padding:2px 8px;font-size:10.5px" data-quick-pair="${p}">${p}</button>`).join('')}
              </div>
            </div>

            <div class="field">
              <label>Arah Transaksi <span class="req">*</span></label>
              <div class="segmented" id="f-dir-seg">
                <button type="button" data-dir="buy" class="${t.direction === 'buy' ? 'active-buy' : ''}">▲ BUY / LONG</button>
                <button type="button" data-dir="sell" class="${t.direction === 'sell' ? 'active-sell' : ''}">▼ SELL / SHORT</button>
              </div>
              <input type="hidden" id="f-direction" value="${esc(t.direction)}">
            </div>

            <div class="field">
              <label for="f-lot">Lot Size / Qty <span class="req">*</span></label>
              <input id="f-lot" class="control num" type="number" step="any" min="0" value="${esc(t.lot_size)}" required>
            </div>

            <div class="field">
              <label for="f-risk">Risiko <span class="field-hint" id="risk-pct-label">(nominal / %)</span></label>
              <div style="display:flex;gap:6px">
                <input id="f-risk" class="control num" type="number" step="any" min="0" value="${esc(t.risk_amount)}" placeholder="Mis. 50">
                <button type="button" class="btn btn-sm" id="btn-risk-1pct" title="Set 1% dari modal akun">1%</button>
              </div>
            </div>

            <div class="field">
              <label for="f-entry-time">Waktu Entry</label>
              <input id="f-entry-time" class="control" type="datetime-local" value="${toLocalInputValue(t.entry_time)}">
            </div>

            <div class="field">
              <label for="f-exit-time">Waktu Exit</label>
              <input id="f-exit-time" class="control" type="datetime-local" value="${toLocalInputValue(t.exit_time)}">
            </div>

            <div class="field">
              <label for="f-spread">Spread Cost (biaya)</label>
              <input id="f-spread" class="control num" type="number" step="any" min="0" value="${esc(t.spread_cost || 0)}">
            </div>

            <div class="field">
              <label for="f-entry-price">Harga Entry</label>
              <input id="f-entry-price" class="control num" type="number" step="any" value="${esc(t.entry_price)}" placeholder="2650.50">
            </div>

            <div class="field">
              <label for="f-sl">Stop Loss (SL)</label>
              <input id="f-sl" class="control num" type="number" step="any" value="${esc(t.sl_price)}" placeholder="2640.00">
            </div>

            <div class="field">
              <label for="f-tp">Take Profit (TP)</label>
              <input id="f-tp" class="control num" type="number" step="any" value="${esc(t.tp_price)}" placeholder="2675.00">
            </div>

            <div class="field">
              <label for="f-exit-price">Harga Exit</label>
              <input id="f-exit-price" class="control num" type="number" step="any" value="${esc(t.exit_price)}" placeholder="2670.00">
            </div>

            <div class="field">
              <label for="f-commission">Komisi (biaya)</label>
              <input id="f-commission" class="control num" type="number" step="any" min="0" value="${esc(t.commission || 0)}">
            </div>

            <div class="field">
              <label for="f-swap">Swap (+/- kredit/biaya)</label>
              <input id="f-swap" class="control num" type="number" step="any" value="${esc(t.swap || 0)}" placeholder="-0.50">
            </div>

            <div class="field col-span-2">
              <label>
                <span>Override Gross P/L Manual (opsional)</span>
                <span style="display:inline-flex;align-items:center;gap:5px;font-weight:500">
                  <input type="checkbox" id="f-manual-toggle" ${useManualGross ? 'checked' : ''}> Aktifkan
                </span>
              </label>
              <input id="f-manual-gross" class="control num" type="number" step="any" value="${useManualGross ? esc(t.manual_gross_pnl) : ''}" placeholder="Isi sesuai profit statement broker jika berbeda" ${useManualGross ? '' : 'disabled'}>
            </div>
          </div>
        </div>

        <!-- Kelompok 2: Konteks Teknikal & Setup -->
        <div class="form-section">
          <h3 class="form-section-title"><span class="step-pill">2</span> Konteks Teknikal & Setup</h3>
          <div class="form-grid-3">
            <div class="field">
              <label for="f-setup">Strategi / Setup Tag</label>
              <div style="display:flex;gap:6px">
                <select id="f-setup" class="control">
                  <option value="">— Pilih Setup —</option>
                  ${state.settings.customSetups.map((s) => `<option value="${esc(s)}" ${s === t.setup_tag ? 'selected' : ''}>${esc(s)}</option>`).join('')}
                  ${t.setup_tag && !state.settings.customSetups.includes(t.setup_tag) ? `<option value="${esc(t.setup_tag)}" selected>${esc(t.setup_tag)}</option>` : ''}
                </select>
                <button type="button" class="btn btn-sm" id="btn-add-setup-inline" title="Tambah tag setup baru">+</button>
              </div>
            </div>

            <div class="field">
              <label for="f-htf">Timeframe Bias (HTF)</label>
              <select id="f-htf" class="control">
                <option value="">—</option>
                ${C.TIMEFRAMES.map((tf) => `<option value="${tf}" ${tf === t.htf ? 'selected' : ''}>${tf}</option>`).join('')}
              </select>
            </div>

            <div class="field">
              <label for="f-ltf">Timeframe Eksekusi (LTF)</label>
              <select id="f-ltf" class="control">
                <option value="">—</option>
                ${C.TIMEFRAMES.map((tf) => `<option value="${tf}" ${tf === t.ltf ? 'selected' : ''}>${tf}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="field mt-12">
            <label>Konfluensi</label>
            <div class="chip-group" id="f-confluences">
              ${state.settings.customConfluences.map((cf) => {
                const checked = Array.isArray(t.confluences) && t.confluences.includes(cf);
                return `<label class="chip-check${checked ? ' checked' : ''}"><input type="checkbox" value="${esc(cf)}" ${checked ? 'checked' : ''}><span>${esc(cf)}</span></label>`;
              }).join('')}
            </div>
          </div>

          <div class="form-grid-2 mt-12">
            <div class="field">
              <label>Screenshot Before Entry <span class="field-hint">(Upload / Drag / Ctrl+V)</span></label>
              <div class="dropzone" id="dz-before" data-target="before" tabindex="0">
                <div class="text-secondary" style="font-size:12px">Klik untuk unggah atau tempel gambar (Ctrl+V)</div>
                <input type="file" accept="image/*" id="file-before" hidden>
                ${state.formDraftScreenshots.before ? `<img src="${esc(state.formDraftScreenshots.before)}" class="dropzone-preview" id="prev-before" alt="Before Entry">` : `<img class="dropzone-preview" id="prev-before" style="display:none" alt="Before Entry">`}
              </div>
              <div style="display:flex;gap:6px">
                <input id="f-img-before-url" class="control" type="url" placeholder="Atau paste URL gambar..." value="${!String(t.screenshot_before_url || '').startsWith('data:') ? esc(t.screenshot_before_url || '') : ''}">
                <button type="button" class="btn btn-sm btn-ghost" data-clear-img="before">Hapus</button>
              </div>
            </div>

            <div class="field">
              <label>Screenshot After Exit <span class="field-hint">(Upload / Drag / Ctrl+V)</span></label>
              <div class="dropzone" id="dz-after" data-target="after" tabindex="0">
                <div class="text-secondary" style="font-size:12px">Klik untuk unggah atau tempel gambar (Ctrl+V)</div>
                <input type="file" accept="image/*" id="file-after" hidden>
                ${state.formDraftScreenshots.after ? `<img src="${esc(state.formDraftScreenshots.after)}" class="dropzone-preview" id="prev-after" alt="After Exit">` : `<img class="dropzone-preview" id="prev-after" style="display:none" alt="After Exit">`}
              </div>
              <div style="display:flex;gap:6px">
                <input id="f-img-after-url" class="control" type="url" placeholder="Atau paste URL gambar..." value="${!String(t.screenshot_after_url || '').startsWith('data:') ? esc(t.screenshot_after_url || '') : ''}">
                <button type="button" class="btn btn-sm btn-ghost" data-clear-img="after">Hapus</button>
              </div>
            </div>
          </div>
        </div>

        <!-- Kelompok 3: Psikologi & Disiplin -->
        <div class="form-section">
          <h3 class="form-section-title"><span class="step-pill">3</span> Psikologi & Disiplin</h3>
          <div class="form-grid-2">
            <div class="field">
              <label>Kepatuhan Trading Plan</label>
              <div class="segmented" id="f-plan-seg">
                <button type="button" data-plan="true" class="${t.followed_plan !== false ? 'active-yes' : ''}">✓ YA, SESUAI PLAN</button>
                <button type="button" data-plan="false" class="${t.followed_plan === false ? 'active-no' : ''}">✕ MELANGGAR PLAN</button>
              </div>
              <input type="hidden" id="f-plan" value="${t.followed_plan !== false ? 'true' : 'false'}">
            </div>

            <div class="field">
              <label>Tag Emosi</label>
              <div class="chip-group" id="f-emotion-chips">
                ${C.EMOTIONS.map((e) => `<button type="button" class="chip${t.emotion_tag === e.id ? ' active' : ''}" data-emo="${esc(e.id)}" style="${t.emotion_tag === e.id ? `background:${e.color}26;border-color:${e.color};color:${e.color}` : ''}">${esc(e.label)}</button>`).join('')}
              </div>
              <input type="hidden" id="f-emotion" value="${esc(t.emotion_tag || 'Tenang')}">
            </div>

            <div class="field col-span-full">
              <label for="f-notes">Catatan Evaluasi</label>
              <textarea id="f-notes" class="control" placeholder="Apa alasan entry ini? Apa yang berjalan baik atau perlu diperbaiki?">${esc(t.notes || '')}</textarea>
            </div>
          </div>
        </div>

        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
          ${isEdit ? `<button type="button" class="btn" id="btn-cancel-edit">Batal Edit</button>` : `<button type="button" class="btn" id="btn-save-and-new">Simpan & Log Lagi</button>`}
          <button type="submit" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Simpan Transaksi'}</button>
        </div>
      </form>
    `;

    const form = $('#trade-form');
    const getSelectedAccount = () => state.accounts.find((a) => a.id === $('#f-account').value) || state.accounts[0];

    const readFormTrade = () => {
      const entryVal = $('#f-entry-time').value;
      const exitVal = $('#f-exit-time').value;
      const entryIso = entryVal ? new Date(entryVal).toISOString() : new Date().toISOString();
      const exitIso = exitVal ? new Date(exitVal).toISOString() : entryIso;
      const manualOn = $('#f-manual-toggle').checked;
      const manualVal = manualOn ? $('#f-manual-gross').value : '';
      const beforeUrl = $('#f-img-before-url').value.trim();
      const afterUrl = $('#f-img-after-url').value.trim();

      return {
        id: isEdit ? existing.id : DB.uid('tr'),
        account_id: $('#f-account').value,
        pair: (() => {
          const p = $('#f-pair').value.trim();
          return /c$/i.test(p) && p.length === 7 ? p.slice(0, -1).toUpperCase() + 'c' : p.toUpperCase();
        })(),
        direction: $('#f-direction').value,
        lot_size: M.toNum($('#f-lot').value, 0),
        risk_amount: M.toNum($('#f-risk').value, 0),
        entry_time: entryIso,
        exit_time: exitIso,
        session: M.detectSession(entryIso),
        entry_price: M.toNullableNum($('#f-entry-price').value),
        sl_price: M.toNullableNum($('#f-sl').value),
        tp_price: M.toNullableNum($('#f-tp').value),
        exit_price: M.toNullableNum($('#f-exit-price').value),
        spread_cost: M.toNum($('#f-spread').value, 0),
        commission: M.toNum($('#f-commission').value, 0),
        swap: M.toNum($('#f-swap').value, 0),
        manual_gross_pnl: manualOn && manualVal !== '' ? M.toNum(manualVal, 0) : null,
        setup_tag: $('#f-setup').value,
        htf: $('#f-htf').value,
        ltf: $('#f-ltf').value,
        confluences: $$('#f-confluences input:checked').map((cb) => cb.value),
        followed_plan: $('#f-plan').value === 'true',
        emotion_tag: $('#f-emotion').value,
        screenshot_before_url: state.formDraftScreenshots.before || beforeUrl,
        screenshot_after_url: state.formDraftScreenshots.after || afterUrl,
        notes: $('#f-notes').value.trim(),
        created_at: isEdit ? existing.created_at : new Date().toISOString()
      };
    };

    const updateLivePreview = () => {
      const draft = readFormTrade();
      const acc = getSelectedAccount();
      const cur = acc ? acc.currency : 'USD';
      const comp = M.computeTradeMetrics(draft, acc, state.settings.jpyUsdRate);

      const netEl = $('#pv-net');
      netEl.textContent = M.formatMoney(comp.net_pnl, cur, true);
      netEl.className = `num ${comp.net_pnl > 0 ? 'text-win' : (comp.net_pnl < 0 ? 'text-loss' : 'text-be')}`;

      const rEl = $('#pv-r');
      rEl.textContent = comp.r_multiple !== null ? `${comp.r_multiple >= 0 ? '+' : ''}${comp.r_multiple}R` : '—';
      rEl.className = `num ${comp.r_multiple > 0 ? 'text-win' : (comp.r_multiple < 0 ? 'text-loss' : '')}`;

      $('#pv-status').innerHTML = statusBadge(comp.status);
      const sd = M.detectSessionDetail(draft.entry_time);
      $('#pv-session').innerHTML = `${sessionBadge(sd.session)}${sd.isOverlap ? ' <span class="badge badge-accent" style="font-size:9.5px">Overlap</span>' : ''}`;
      $('#pv-rr').textContent = comp.planned_rr !== null ? `1:${comp.planned_rr}` : '—';

      // Cek risiko vs Playbook
      const initBal = acc ? M.toNum(acc.initial_balance, 0) : 0;
      const riskPct = initBal > 0 && draft.risk_amount > 0 ? (draft.risk_amount / initBal) * 100 : 0;
      $('#risk-pct-label').textContent = riskPct > 0 ? `(${riskPct.toFixed(2)}% modal)` : '(nominal)';
      const warnBox = $('#pv-risk-warning');
      const maxR = state.settings.riskRules.maxRiskPerTradePct;
      if (maxR > 0 && riskPct > maxR) {
        warnBox.innerHTML = `<div class="alert alert-warn"><span>⚠️</span><div>Risiko <strong>${riskPct.toFixed(2)}%</strong> melebihi batas Playbook (${maxR}% per trade).</div></div>`;
      } else {
        warnBox.innerHTML = '';
      }
    };

    // Event binding
    $$('[data-quick-pair]', form).forEach((b) => {
      b.addEventListener('click', () => {
        $('#f-pair').value = b.dataset.quickPair;
        updateLivePreview();
      });
    });

    $$('#f-dir-seg button', form).forEach((b) => {
      b.addEventListener('click', () => {
        const dir = b.dataset.dir;
        $('#f-direction').value = dir;
        $$('#f-dir-seg button', form).forEach((x) => x.className = '');
        b.className = dir === 'buy' ? 'active-buy' : 'active-sell';
        updateLivePreview();
      });
    });

    $$('#f-plan-seg button', form).forEach((b) => {
      b.addEventListener('click', () => {
        const ok = b.dataset.plan === 'true';
        $('#f-plan').value = ok ? 'true' : 'false';
        $$('#f-plan-seg button', form).forEach((x) => x.className = '');
        b.className = ok ? 'active-yes' : 'active-no';
      });
    });

    $$('#f-emotion-chips .chip', form).forEach((b) => {
      b.addEventListener('click', () => {
        const emo = b.dataset.emo;
        $('#f-emotion').value = emo;
        $$('#f-emotion-chips .chip', form).forEach((x) => {
          x.classList.remove('active');
          x.style.cssText = '';
        });
        const info = C.EMOTIONS.find((e) => e.id === emo);
        b.classList.add('active');
        if (info) b.style.cssText = `background:${info.color}26;border-color:${info.color};color:${info.color}`;
      });
    });

    $$('#f-confluences input[type="checkbox"]', form).forEach((cb) => {
      cb.addEventListener('change', () => {
        cb.closest('.chip-check').classList.toggle('checked', cb.checked);
      });
    });

    $('#f-manual-toggle').addEventListener('change', (e) => {
      $('#f-manual-gross').disabled = !e.target.checked;
      updateLivePreview();
    });

    $('#btn-risk-1pct').addEventListener('click', () => {
      const acc = getSelectedAccount();
      if (acc) {
        const pct = state.settings.riskRules.maxRiskPerTradePct || 1;
        $('#f-risk').value = M.round(M.toNum(acc.initial_balance, 0) * (pct / 100), 2);
        updateLivePreview();
      }
    });

    $('#btn-add-setup-inline').addEventListener('click', async () => {
      const name = prompt('Nama strategi / setup baru:');
      if (!name || !name.trim()) return;
      const clean = name.trim();
      if (!state.settings.customSetups.includes(clean)) {
        state.settings.customSetups.push(clean);
        await DB.saveSettings(state.settings);
      }
      const sel = $('#f-setup');
      if (!Array.from(sel.options).some((o) => o.value === clean)) {
        const opt = document.createElement('option');
        opt.value = clean;
        opt.textContent = clean;
        sel.appendChild(opt);
      }
      sel.value = clean;
      toast(`Setup "${clean}" ditambahkan`, 'success');
    });

    // Dropzone upload & URL preview
    const setPreviewImg = (target, src) => {
      state.formDraftScreenshots[target] = src || '';
      const img = $(`#prev-${target}`);
      if (src) {
        img.src = src;
        img.style.display = 'block';
      } else {
        img.removeAttribute('src');
        img.style.display = 'none';
      }
    };

    const handleImageFile = async (file, target) => {
      if (!file || !file.type.startsWith('image/')) {
        toast('File harus berupa gambar (PNG/JPG/WebP)', 'warn');
        return;
      }
      try {
        const compressed = await DB.compressImage(file, 1280, 0.78);
        setPreviewImg(target, compressed);
        $(`#f-img-${target}-url`).value = '';
        toast('Screenshot dikompres & siap disimpan', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    };

    ['before', 'after'].forEach((target) => {
      const dz = $(`#dz-${target}`);
      const fi = $(`#file-${target}`);
      const urlIn = $(`#f-img-${target}-url`);

      dz.addEventListener('click', () => {
        state.activeDropTarget = target;
        fi.click();
      });
      dz.addEventListener('focus', () => { state.activeDropTarget = target; });
      dz.addEventListener('dragover', (e) => {
        e.preventDefault();
        dz.classList.add('dragover');
        state.activeDropTarget = target;
      });
      dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
      dz.addEventListener('drop', (e) => {
        e.preventDefault();
        dz.classList.remove('dragover');
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) handleImageFile(f, target);
      });
      fi.addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) handleImageFile(f, target);
        fi.value = '';
      });
      urlIn.addEventListener('input', () => {
        const v = urlIn.value.trim();
        if (v) setPreviewImg(target, v);
        else if (!String(state.formDraftScreenshots[target]).startsWith('data:')) setPreviewImg(target, '');
      });
    });

    $$('[data-clear-img]', form).forEach((b) => {
      b.addEventListener('click', () => {
        const t = b.dataset.clearImg;
        setPreviewImg(t, '');
        $(`#f-img-${t}-url`).value = '';
      });
    });

    // Support Ctrl+V paste screenshot langsung ke form
    form.onpaste = (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) handleImageFile(f, state.activeDropTarget || 'before');
          break;
        }
      }
    };

    form.addEventListener('input', updateLivePreview);
    form.addEventListener('change', updateLivePreview);
    updateLivePreview();

    const saveTrade = async (stayForNext = false) => {
      const trade = readFormTrade();
      if (!trade.pair) {
        toast('Pair / Aset wajib diisi', 'warn');
        $('#f-pair').focus();
        return;
      }
      const acc = getSelectedAccount();
      const comp = M.computeTradeMetrics(trade, acc, state.settings.jpyUsdRate);
      Object.assign(trade, {
        gross_pnl: comp.gross_pnl,
        net_pnl: comp.net_pnl,
        r_multiple: comp.r_multiple,
        planned_rr: comp.planned_rr,
        status: comp.status
      });

      await DB.put('trades', trade);
      const idx = state.trades.findIndex((x) => x.id === trade.id);
      if (idx >= 0) state.trades[idx] = trade;
      else state.trades.push(trade);

      toast(isEdit ? 'Perubahan trade berhasil disimpan!' : `Trade ${trade.pair} tersimpan (${M.formatMoney(trade.net_pnl, acc ? acc.currency : 'USD', true)})`, 'success');
      state.editingTradeId = null;
      if (stayForNext) {
        renderLogForm(root, null);
      } else {
        navigate('trades');
      }
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      saveTrade(false);
    });
    const saveNewBtn = $('#btn-save-and-new');
    if (saveNewBtn) saveNewBtn.addEventListener('click', () => saveTrade(true));
    const cancelBtn = $('#btn-cancel-edit');
    if (cancelBtn) cancelBtn.addEventListener('click', () => {
      state.editingTradeId = null;
      navigate('trades');
    });
  }

  // ================= 3. RIWAYAT TRADE =================
  function getFilteredTradesTable() {
    const f = state.tradeFilters;
    let list = getFilteredTradesGlobal();

    if (f.search) {
      const q = f.search.toLowerCase();
      list = list.filter((t) =>
        (t.pair || '').toLowerCase().includes(q) ||
        (t.setup_tag || '').toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q) ||
        (t.emotion_tag || '').toLowerCase().includes(q)
      );
    }
    if (f.dateFrom) {
      list = list.filter((t) => {
        const p = M.getZonedParts(t.exit_time || t.entry_time, state.settings.timezone);
        return p && p.dateKey >= f.dateFrom;
      });
    }
    if (f.dateTo) {
      list = list.filter((t) => {
        const p = M.getZonedParts(t.exit_time || t.entry_time, state.settings.timezone);
        return p && p.dateKey <= f.dateTo;
      });
    }
    if (f.pair) list = list.filter((t) => t.pair === f.pair);
    if (f.setup) list = list.filter((t) => t.setup_tag === f.setup);
    if (f.status) list = list.filter((t) => t.status === f.status);
    if (f.session) list = list.filter((t) => t.session === f.session);
    if (f.emotion) list = list.filter((t) => t.emotion_tag === f.emotion);
    if (f.plan === 'yes') list = list.filter((t) => t.followed_plan !== false);
    if (f.plan === 'no') list = list.filter((t) => t.followed_plan === false);

    // Sort
    const { key, dir } = state.tradeSort;
    const mult = dir === 'asc' ? 1 : -1;
    list = list.slice().sort((a, b) => {
      if (key === 'exit_time' || key === 'entry_time') {
        return (new Date(a[key] || a.entry_time || 0) - new Date(b[key] || b.entry_time || 0)) * mult;
      }
      if (key === 'net_pnl' || key === 'r_multiple' || key === 'lot_size') {
        return ((M.toNum(a[key], -999999)) - (M.toNum(b[key], -999999))) * mult;
      }
      return String(a[key] || '').localeCompare(String(b[key] || '')) * mult;
    });
    return list;
  }

  function renderTradesView(root) {
    const accMap = getAccountsMap();
    const pairs = Array.from(new Set(state.trades.map((t) => t.pair).filter(Boolean))).sort();
    const setups = Array.from(new Set([...state.settings.customSetups, ...state.trades.map((t) => t.setup_tag).filter(Boolean)])).sort();
    const f = state.tradeFilters;

    const filtered = getFilteredTradesTable();
    const totalPages = Math.max(1, Math.ceil(filtered.length / state.tradePageSize));
    if (state.tradePage > totalPages) state.tradePage = totalPages;
    const startIdx = (state.tradePage - 1) * state.tradePageSize;
    const pageRows = filtered.slice(startIdx, startIdx + state.tradePageSize);
    const cur = getDisplayCurrency();
    const filteredNet = filtered.reduce((s, t) => {
      const a = accMap[t.account_id];
      return s + M.convertAmount(t.net_pnl, a ? a.currency : 'USD', cur);
    }, 0);

    const sortIcon = (k) => state.tradeSort.key === k ? (state.tradeSort.dir === 'asc' ? ' ▲' : ' ▼') : '';

    root.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Log Transaksi (${filtered.length} trade)</h2>
            <div class="card-subtitle">Total Net P/L terfilter: <strong class="num ${filteredNet >= 0 ? 'text-win' : 'text-loss'}">${M.formatMoney(filteredNet, cur, true)}</strong></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm" id="btn-import-csv">Impor CSV</button>
            <button type="button" class="btn btn-sm" id="btn-export-csv">Ekspor CSV</button>
          </div>
        </div>

        <div class="filter-bar">
          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input id="tf-search" class="control" type="search" placeholder="Cari pair, setup, emosi, catatan..." value="${esc(f.search)}">
          </div>
          <input id="tf-from" class="control control-compact" type="date" value="${esc(f.dateFrom)}" title="Dari tanggal">
          <input id="tf-to" class="control control-compact" type="date" value="${esc(f.dateTo)}" title="Sampai tanggal">
          <select id="tf-pair" class="control control-compact"><option value="">Semua Pair</option>${pairs.map((p) => `<option value="${esc(p)}" ${f.pair === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          <select id="tf-setup" class="control control-compact"><option value="">Semua Setup</option>${setups.map((s) => `<option value="${esc(s)}" ${f.setup === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <select id="tf-status" class="control control-compact">
            <option value="">Semua Hasil</option>
            <option value="win" ${f.status === 'win' ? 'selected' : ''}>Win</option>
            <option value="loss" ${f.status === 'loss' ? 'selected' : ''}>Loss</option>
            <option value="be" ${f.status === 'be' ? 'selected' : ''}>Break Even</option>
          </select>
          <select id="tf-session" class="control control-compact">
            <option value="">Semua Sesi</option>
            ${C.SESSIONS.map((s) => `<option value="${s.id}" ${f.session === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
          </select>
          <select id="tf-emotion" class="control control-compact">
            <option value="">Semua Emosi</option>
            ${C.EMOTIONS.map((e) => `<option value="${esc(e.id)}" ${f.emotion === e.id ? 'selected' : ''}>${esc(e.label)}</option>`).join('')}
          </select>
          <select id="tf-plan" class="control control-compact">
            <option value="">Plan: Semua</option>
            <option value="yes" ${f.plan === 'yes' ? 'selected' : ''}>Sesuai Plan</option>
            <option value="no" ${f.plan === 'no' ? 'selected' : ''}>Melanggar</option>
          </select>
          <button type="button" class="btn btn-sm btn-ghost" id="tf-reset">Reset Filter</button>
        </div>

        ${pageRows.length === 0 ? `
          <div class="empty-state">
            <h4>Tidak ada transaksi yang cocok</h4>
            <p>Ubah filter pencarian Anda atau tambahkan transaksi baru.</p>
          </div>
        ` : `
          <div class="table-wrap responsive-cards">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="sortable" data-sort="exit_time">Waktu${sortIcon('exit_time')}</th>
                  <th class="sortable" data-sort="pair">Pair${sortIcon('pair')}</th>
                  <th>Akun</th>
                  <th>Arah</th>
                  <th class="num sortable" data-sort="lot_size">Lot${sortIcon('lot_size')}</th>
                  <th>Sesi</th>
                  <th>Setup</th>
                  <th>Emosi</th>
                  <th>Plan</th>
                  <th class="num sortable" data-sort="r_multiple">R${sortIcon('r_multiple')}</th>
                  <th class="num sortable" data-sort="net_pnl">Net P/L${sortIcon('net_pnl')}</th>
                  <th>Hasil</th>
                </tr>
              </thead>
              <tbody>
                ${pageRows.map((t) => {
                  const acc = accMap[t.account_id];
                  const tCur = acc ? acc.currency : 'USD';
                  const hasImg = Boolean(t.screenshot_before_url || t.screenshot_after_url);
                  return `<tr class="clickable" data-trade-id="${esc(t.id)}">
                    <td class="num text-secondary">${formatDateTimeShort(t.exit_time || t.entry_time)}</td>
                    <td class="pair-cell">${esc(t.pair)}${hasImg ? ' <span title="Ada screenshot">🖼️</span>' : ''}</td>
                    <td class="text-muted">${esc(acc ? acc.name : '—')}</td>
                    <td><span class="badge ${t.direction === 'buy' ? 'badge-buy' : 'badge-sell'}">${t.direction === 'buy' ? 'BUY' : 'SELL'}</span></td>
                    <td class="num">${t.lot_size}</td>
                    <td>${sessionBadge(t.session)}</td>
                    <td class="text-secondary">${esc(t.setup_tag || '—')}</td>
                    <td>${emotionBadge(t.emotion_tag)}</td>
                    <td>${t.followed_plan !== false ? '<span class="text-win" title="Sesuai Plan">✓</span>' : '<span class="text-loss" title="Melanggar Plan">✕</span>'}</td>
                    <td class="num ${t.r_multiple > 0 ? 'text-win' : (t.r_multiple < 0 ? 'text-loss' : '')}">${t.r_multiple !== null && t.r_multiple !== undefined ? `${t.r_multiple >= 0 ? '+' : ''}${t.r_multiple}R` : '—'}</td>
                    <td class="num ${t.net_pnl > 0 ? 'text-win' : (t.net_pnl < 0 ? 'text-loss' : 'text-be')}" style="font-weight:700">${M.formatMoney(t.net_pnl, tCur, true)}</td>
                    <td>${statusBadge(t.status)}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div class="trade-cards-mobile">
            ${pageRows.map((t) => {
              const acc = accMap[t.account_id];
              const tCur = acc ? acc.currency : 'USD';
              return `<div class="trade-card-m" data-trade-id="${esc(t.id)}">
                <div class="trade-card-m-top">
                  <div style="display:flex;align-items:center;gap:6px">
                    <strong>${esc(t.pair)}</strong>
                    <span class="badge ${t.direction === 'buy' ? 'badge-buy' : 'badge-sell'}">${t.direction === 'buy' ? 'BUY' : 'SELL'}</span>
                  </div>
                  <strong class="num ${t.net_pnl > 0 ? 'text-win' : (t.net_pnl < 0 ? 'text-loss' : 'text-be')}">${M.formatMoney(t.net_pnl, tCur, true)}</strong>
                </div>
                <div class="trade-card-m-mid">
                  <span>${formatDateTimeShort(t.exit_time || t.entry_time)}</span>
                  <span>· ${esc(t.session || '')}</span>
                  ${t.setup_tag ? `<span>· ${esc(t.setup_tag)}</span>` : ''}
                  ${t.r_multiple !== null && t.r_multiple !== undefined ? `<span>· ${t.r_multiple >= 0 ? '+' : ''}${t.r_multiple}R</span>` : ''}
                  <span>· ${esc(t.emotion_tag || '')}</span>
                </div>
              </div>`;
            }).join('')}
          </div>

          <div class="pagination">
            <div>Menampilkan ${startIdx + 1}–${Math.min(startIdx + state.tradePageSize, filtered.length)} dari ${filtered.length} transaksi</div>
            <div style="display:flex;gap:6px;align-items:center">
              <button type="button" class="btn btn-sm" id="pg-prev" ${state.tradePage <= 1 ? 'disabled' : ''}>← Prev</button>
              <span class="num">Hal ${state.tradePage} / ${totalPages}</span>
              <button type="button" class="btn btn-sm" id="pg-next" ${state.tradePage >= totalPages ? 'disabled' : ''}>Next →</button>
            </div>
          </div>
        `}
      </div>
    `;

    // Bind filters
    const bindFilter = (id, key, debounce = false) => {
      const el = $(id);
      if (!el) return;
      let timer = null;
      const apply = () => {
        state.tradeFilters[key] = el.value;
        state.tradePage = 1;
        renderTradesView(root);
      };
      if (debounce) {
        el.addEventListener('input', () => {
          clearTimeout(timer);
          timer = setTimeout(apply, 220);
        });
      } else {
        el.addEventListener('change', apply);
      }
    };
    bindFilter('#tf-search', 'search', true);
    bindFilter('#tf-from', 'dateFrom');
    bindFilter('#tf-to', 'dateTo');
    bindFilter('#tf-pair', 'pair');
    bindFilter('#tf-setup', 'setup');
    bindFilter('#tf-status', 'status');
    bindFilter('#tf-session', 'session');
    bindFilter('#tf-emotion', 'emotion');
    bindFilter('#tf-plan', 'plan');

    $('#tf-reset').addEventListener('click', () => {
      state.tradeFilters = { search: '', dateFrom: '', dateTo: '', pair: '', setup: '', status: '', session: '', emotion: '', plan: '' };
      state.tradePage = 1;
      renderTradesView(root);
    });

    $$('th.sortable', root).forEach((th) => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (state.tradeSort.key === k) {
          state.tradeSort.dir = state.tradeSort.dir === 'asc' ? 'desc' : 'asc';
        } else {
          state.tradeSort.key = k;
          state.tradeSort.dir = 'desc';
        }
        renderTradesView(root);
      });
    });

    $$('[data-trade-id]', root).forEach((el) => {
      el.addEventListener('click', () => openTradeDetailDrawer(el.dataset.tradeId));
    });

    const prev = $('#pg-prev');
    if (prev) prev.addEventListener('click', () => { state.tradePage--; renderTradesView(root); });
    const next = $('#pg-next');
    if (next) next.addEventListener('click', () => { state.tradePage++; renderTradesView(root); });

    $('#btn-export-csv').addEventListener('click', () => {
      if (filtered.length === 0) return toast('Tidak ada data untuk diekspor', 'warn');
      downloadFile(CSV.tradesToCSV(filtered), `jurnaltrade-export-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
      toast(`${filtered.length} transaksi diekspor ke CSV`, 'success');
    });

    $('#btn-import-csv').addEventListener('click', openCSVImportModal);
  }

  function openTradeDetailDrawer(tradeId) {
    const t = state.trades.find((x) => x.id === tradeId);
    if (!t) return;
    const acc = state.accounts.find((a) => a.id === t.account_id);
    const cur = acc ? acc.currency : 'USD';
    const confs = Array.isArray(t.confluences) && t.confluences.length
      ? t.confluences.map((c) => `<span class="badge badge-neutral">${esc(c)}</span>`).join(' ')
      : '<span class="text-muted">—</span>';

    openModal(`
      <div class="modal-header">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <h3>${esc(t.pair)}</h3>
          <span class="badge ${t.direction === 'buy' ? 'badge-buy' : 'badge-sell'}">${t.direction === 'buy' ? 'BUY' : 'SELL'}</span>
          ${statusBadge(t.status)}
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-close-modal>✕</button>
      </div>
      <div class="modal-body">
        <div class="detail-grid">
          <div class="detail-kv"><span>Net P/L</span><strong class="num ${t.net_pnl >= 0 ? 'text-win' : 'text-loss'}">${M.formatMoney(t.net_pnl, cur, true)}</strong></div>
          <div class="detail-kv"><span>R-Multiple</span><strong class="num ${t.r_multiple > 0 ? 'text-win' : (t.r_multiple < 0 ? 'text-loss' : '')}">${t.r_multiple !== null && t.r_multiple !== undefined ? `${t.r_multiple >= 0 ? '+' : ''}${t.r_multiple}R` : '—'}</strong></div>
          <div class="detail-kv"><span>Lot / Qty</span><strong class="num">${t.lot_size}</strong></div>
          <div class="detail-kv"><span>Akun</span><strong>${esc(acc ? acc.name : '—')}</strong></div>
          <div class="detail-kv"><span>Sesi</span><strong>${esc(t.session || '—')}</strong></div>
          <div class="detail-kv"><span>Risiko</span><strong class="num">${t.risk_amount ? M.formatMoney(t.risk_amount, cur) : '—'}</strong></div>
          <div class="detail-kv"><span>Entry</span><strong class="num">${t.entry_price !== null && t.entry_price !== undefined ? t.entry_price : '—'}</strong></div>
          <div class="detail-kv"><span>Stop Loss</span><strong class="num">${t.sl_price !== null && t.sl_price !== undefined ? t.sl_price : '—'}</strong></div>
          <div class="detail-kv"><span>Exit Price</span><strong class="num">${t.exit_price !== null && t.exit_price !== undefined ? t.exit_price : '—'}</strong></div>
          <div class="detail-kv"><span>Take Profit</span><strong class="num">${t.tp_price !== null && t.tp_price !== undefined ? t.tp_price : '—'}</strong></div>
          <div class="detail-kv"><span>Komisi / Spread</span><strong class="num">${M.formatMoney((M.toNum(t.commission) + M.toNum(t.spread_cost)), cur)}</strong></div>
          <div class="detail-kv"><span>Swap</span><strong class="num">${M.formatMoney(t.swap || 0, cur, true)}</strong></div>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          ${t.setup_tag ? `<span class="badge badge-accent">Setup: ${esc(t.setup_tag)}</span>` : ''}
          ${t.htf || t.ltf ? `<span class="badge badge-neutral">TF: ${esc(t.htf || '—')} / ${esc(t.ltf || '—')}</span>` : ''}
          ${emotionBadge(t.emotion_tag)}
          ${t.followed_plan !== false ? '<span class="badge badge-win">✓ Sesuai Plan</span>' : '<span class="badge badge-loss">✕ Melanggar Plan</span>'}
        </div>

        <div class="mb-12">
          <div style="font-size:11.5px;color:var(--text-muted);font-weight:700;text-transform:uppercase;margin-bottom:5px">Waktu</div>
          <div class="text-secondary num" style="font-size:12.5px">Entry: ${formatDateTimeShort(t.entry_time)} · Exit: ${formatDateTimeShort(t.exit_time)}</div>
        </div>

        <div class="mb-12">
          <div style="font-size:11.5px;color:var(--text-muted);font-weight:700;text-transform:uppercase;margin-bottom:6px">Konfluensi</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">${confs}</div>
        </div>

        <div class="mb-12">
          <div style="font-size:11.5px;color:var(--text-muted);font-weight:700;text-transform:uppercase;margin-bottom:6px">Screenshot Chart</div>
          <div class="screenshot-pair">
            <div class="screenshot-card">
              <span>Before Entry</span>
              ${t.screenshot_before_url ? `<img src="${esc(t.screenshot_before_url)}" data-zoom="1" alt="Before Entry">` : `<div class="text-muted" style="font-size:12px;padding:30px 10px;text-align:center">Tidak ada gambar</div>`}
            </div>
            <div class="screenshot-card">
              <span>After Exit</span>
              ${t.screenshot_after_url ? `<img src="${esc(t.screenshot_after_url)}" data-zoom="1" alt="After Exit">` : `<div class="text-muted" style="font-size:12px;padding:30px 10px;text-align:center">Tidak ada gambar</div>`}
            </div>
          </div>
        </div>

        <div>
          <div style="font-size:11.5px;color:var(--text-muted);font-weight:700;text-transform:uppercase;margin-bottom:6px">Catatan Evaluasi</div>
          <div style="background:var(--surface);border:1px solid var(--border-subtle);border-radius:8px;padding:12px;white-space:pre-wrap;font-size:13px">${esc(t.notes || 'Tidak ada catatan evaluasi.')}</div>
        </div>
      </div>
      <div class="modal-footer" style="justify-content:space-between">
        <button type="button" class="btn btn-sm btn-danger" id="dr-delete">Hapus</button>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-sm" id="dr-duplicate">Duplikat</button>
          <button type="button" class="btn btn-sm btn-primary" id="dr-edit">Edit Trade</button>
        </div>
      </div>
    `, { drawer: true });

    $$('img[data-zoom]').forEach((img) => {
      img.addEventListener('click', () => openLightbox(img.src));
    });
    $('#dr-edit').addEventListener('click', () => {
      closeModal();
      state.editingTradeId = t.id;
      navigate('log', { keepEdit: true });
    });
    $('#dr-duplicate').addEventListener('click', async () => {
      const copy = Object.assign({}, t, {
        id: DB.uid('tr'),
        created_at: new Date().toISOString(),
        notes: `${t.notes ? t.notes + ' ' : ''}(Salinan)`
      });
      await DB.put('trades', copy);
      state.trades.push(copy);
      closeModal();
      toast('Trade berhasil diduplikat', 'success');
      renderCurrentView();
    });
    $('#dr-delete').addEventListener('click', async () => {
      if (!confirm(`Hapus transaksi ${t.pair} (${M.formatMoney(t.net_pnl, cur, true)})?`)) return;
      await DB.remove('trades', t.id);
      state.trades = state.trades.filter((x) => x.id !== t.id);
      closeModal();
      toast('Transaksi dihapus', 'info');
      renderCurrentView();
    });
  }

  // Modal Impor CSV (MT4/MT5, TradingView, Binance, Generic)
  function openCSVImportModal() {
    if (state.accounts.length === 0) {
      toast('Buat akun trading terlebih dahulu di Pengaturan', 'warn');
      return;
    }
    let parsed = null;
    let preset = null;

    openModal(`
      <div class="modal-header">
        <h3>Impor CSV (MT4/MT5, TradingView, Binance)</h3>
        <button type="button" class="btn btn-sm btn-ghost" data-close-modal>✕</button>
      </div>
      <div class="modal-body">
        <div class="form-grid-2 mb-12">
          <div class="field">
            <label for="csv-acc">Masukkan ke Akun</label>
            <select id="csv-acc" class="control">
              ${state.accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.name)} (${esc(a.currency)})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="csv-file">Pilih File CSV</label>
            <input id="csv-file" class="control" type="file" accept=".csv,.txt,.tsv">
          </div>
        </div>
        <div id="csv-mapper-area">
          <div class="alert alert-info"><span>ℹ️</span><div>Mendukung ekspor <strong>MT4/MT5</strong>, <strong>TradingView</strong>, <strong>Binance Futures</strong>, dan <strong>JurnalTrade CSV</strong>. Pilih file CSV untuk melihat pratinjau pemetaan kolom otomatis.</div></div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-close-modal>Batal</button>
        <button type="button" class="btn btn-primary" id="csv-confirm-import" disabled>Impor Transaksi</button>
      </div>
    `, { size: 'lg' });

    const fieldOpts = [
      ['pair', 'Pair / Symbol *'],
      ['direction', 'Arah (Buy/Sell)'],
      ['lot_size', 'Lot / Qty'],
      ['entry_time', 'Waktu Entry'],
      ['exit_time', 'Waktu Exit'],
      ['entry_price', 'Harga Entry'],
      ['exit_price', 'Harga Exit'],
      ['sl_price', 'SL'],
      ['tp_price', 'TP'],
      ['commission', 'Komisi / Fee'],
      ['swap', 'Swap'],
      ['profit', 'Profit / PnL'],
      ['setup_tag', 'Setup / Strategi'],
      ['emotion_tag', 'Tag Emosi'],
      ['notes', 'Catatan']
    ];

    $('#csv-file').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        parsed = CSV.parseCSV(String(reader.result || ''));
        if (!parsed.headers.length || !parsed.rows.length) {
          toast('File CSV kosong atau tidak terbaca', 'warn');
          return;
        }
        preset = CSV.detectPreset(parsed.headers);
        const area = $('#csv-mapper-area');
        const colOptions = (selectedIdx) => `<option value="-1">— Abaikan —</option>` +
          parsed.headers.map((h, i) => `<option value="${i}" ${i === selectedIdx ? 'selected' : ''}>${esc(h)} (kol ${i + 1})</option>`).join('');

        area.innerHTML = `
          <div class="alert alert-success"><span>✓</span><div>Terdeteksi <strong>${parsed.rows.length} baris</strong> · Format otomatis: <strong>${preset.format.toUpperCase()}</strong>. Periksa pemetaan kolom di bawah jika perlu.</div></div>
          <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;margin-bottom:10px">
            <input type="checkbox" id="csv-profit-is-net" ${preset.format === 'jurnaltrade' ? 'checked' : ''}>
            Kolom Profit sudah berupa Net P/L (sudah dipotong komisi & swap)
          </label>
          <div class="form-grid-3 mb-12">
            ${fieldOpts.map(([k, label]) => `
              <div class="field">
                <label>${label}</label>
                <select class="control" data-map-key="${k}">${colOptions(preset.mapping[k] !== undefined ? preset.mapping[k] : -1)}</select>
              </div>
            `).join('')}
          </div>
          <div class="table-wrap" style="max-height:180px;overflow:auto;border:1px solid var(--border-subtle)">
            <table class="data-table compact">
              <thead><tr>${parsed.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
              <tbody>${parsed.rows.slice(0, 5).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
        `;
        $('#csv-confirm-import').disabled = false;
      };
      reader.readAsText(file);
    });

    $('#csv-confirm-import').addEventListener('click', async () => {
      if (!parsed) return;
      const mapping = {};
      $$('[data-map-key]').forEach((sel) => {
        mapping[sel.dataset.mapKey] = parseInt(sel.value, 10);
      });
      if (mapping.pair < 0) {
        toast('Kolom Pair / Symbol wajib dipetakan', 'warn');
        return;
      }
      const acc = state.accounts.find((a) => a.id === $('#csv-acc').value);
      const res = CSV.mapRowsToTrades(parsed.rows, mapping, acc, {
        genId: () => DB.uid('tr'),
        jpyUsdRate: state.settings.jpyUsdRate,
        profitIsNet: $('#csv-profit-is-net').checked
      });
      if (res.trades.length === 0) {
        toast('Tidak ada baris trade valid untuk diimpor', 'warn');
        return;
      }
      await DB.bulkPut('trades', res.trades);
      state.trades.push(...res.trades);
      closeModal();
      toast(`Berhasil mengimpor ${res.trades.length} trade${res.skipped.length ? ` (${res.skipped.length} dilewati)` : ''}`, 'success');
      renderCurrentView();
    });
  }

  // ================= 4. ANALITIK MENDALAM (REPORTS) =================
  function renderReportsView(root) {
    const trades = getFilteredTradesGlobal();
    const accMap = getAccountsMap();
    const cur = getDisplayCurrency();

    if (trades.length === 0) {
      root.innerHTML = `<div class="card empty-state"><h4>Belum ada data untuk dianalisis</h4><p>Catat beberapa transaksi terlebih dahulu agar laporan performa dan deteksi "bocor halus" muncul.</p></div>`;
      return;
    }

    const bySetup = M.groupByPerformance(trades, accMap, (t) => t.setup_tag || 'Tanpa Setup', cur).sort((a, b) => b.netPnL - a.netPnL);
    const byPair = M.groupByPerformance(trades, accMap, (t) => t.pair || 'Unknown', cur).sort((a, b) => b.netPnL - a.netPnL);
    const byDayRaw = M.groupByPerformance(trades, accMap, (t) => {
      const p = M.getZonedParts(t.exit_time || t.entry_time, state.settings.timezone);
      return p ? C.DAYS_ID[p.dayOfWeek] : 'Unknown';
    }, cur);
    const dayOrder = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
    const byDay = dayOrder.map((d) => byDayRaw.find((x) => x.key === d)).filter(Boolean);

    const byEmotion = M.groupByPerformance(trades, accMap, (t) => t.emotion_tag || 'Tidak Ditandai', cur).sort((a, b) => a.netPnL - b.netPnL);
    const byPlan = M.groupByPerformance(trades, accMap, (t) => t.followed_plan !== false ? 'Sesuai Plan' : 'Melanggar Plan', cur);
    const planYes = byPlan.find((x) => x.key === 'Sesuai Plan') || { trades: 0, netPnL: 0, winRate: 0, avgR: null };
    const planNo = byPlan.find((x) => x.key === 'Melanggar Plan') || { trades: 0, netPnL: 0, winRate: 0, avgR: null };

    const byConfluence = M.groupByPerformance(
      trades.filter((t) => Array.isArray(t.confluences) && t.confluences.length > 0),
      accMap,
      (t) => t.confluences,
      cur
    ).sort((a, b) => b.winRate - a.winRate);

    const rDist = M.buildRDistribution(trades);

    // Deteksi "bocor halus" otomatis
    const worstEmo = byEmotion.find((e) => e.netPnL < 0);
    const leakText = worstEmo
      ? `Kebocoran terbesar berasal dari emosi <strong>${esc(worstEmo.key)}</strong> (${worstEmo.trades} trade, ${M.formatMoney(worstEmo.netPnL, cur, true)}, Win Rate ${worstEmo.winRate}%).`
      : 'Belum terdeteksi kebocoran emosi yang signifikan pada periode ini.';

    const cutText = rDist.totalValid > 0 && rDist.earlyCutPct >= 40
      ? `⚠️ <strong>${rDist.earlyCutPct}% transaksi menang</strong> ditutup di bawah +1R (${rDist.earlyCutCount} trade). Indikasi kuat kebiasaan <em>cut profit terlalu dini</em>!`
      : `Distribusi kemenangan sehat (${rDist.earlyCutPct}% trade menang di bawah +1R dari ${rDist.totalValid} trade ber-R valid).`;

    const buildBreakdownTable = (rows, label) => `
      <div class="table-wrap mt-12">
        <table class="data-table compact">
          <thead>
            <tr>
              <th>${label}</th>
              <th class="num">Trades</th>
              <th class="num">W / L / BE</th>
              <th class="num">Win Rate</th>
              <th class="num">Profit Factor</th>
              <th class="num">Avg R</th>
              <th class="num">Net P/L</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => `<tr>
              <td style="font-weight:700">${esc(r.key)}</td>
              <td class="num">${r.trades}</td>
              <td class="num text-secondary">${r.wins} / ${r.losses} / ${r.breakevens}</td>
              <td class="num"><span class="badge ${r.winRate >= 50 ? 'badge-win' : 'badge-loss'}">${r.winRate}%</span></td>
              <td class="num">${r.profitFactor === Infinity ? '∞' : r.profitFactor.toFixed(2)}</td>
              <td class="num ${r.avgR > 0 ? 'text-win' : (r.avgR < 0 ? 'text-loss' : '')}">${r.avgR !== null ? `${r.avgR >= 0 ? '+' : ''}${r.avgR}R` : '—'}</td>
              <td class="num ${r.netPnL >= 0 ? 'text-win' : 'text-loss'}" style="font-weight:700">${M.formatMoney(r.netPnL, cur, true)}</td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;

    root.innerHTML = `
      <div class="subtabs mb-16">
        <button type="button" class="subtab ${state.reportTab === 'setup' ? 'active' : ''}" data-rtab="setup">Per Setup & Strategi</button>
        <button type="button" class="subtab ${state.reportTab === 'pair' ? 'active' : ''}" data-rtab="pair">Per Pair & Hari</button>
        <button type="button" class="subtab ${state.reportTab === 'psych' ? 'active' : ''}" data-rtab="psych">Emosi & Disiplin</button>
        <button type="button" class="subtab ${state.reportTab === 'rmult' ? 'active' : ''}" data-rtab="rmult">Distribusi R-Multiple</button>
      </div>

      <div id="report-panel"></div>
    `;

    $$('[data-rtab]', root).forEach((b) => {
      b.addEventListener('click', () => {
        state.reportTab = b.dataset.rtab;
        renderReportsView(root);
      });
    });

    const panel = $('#report-panel');
    if (state.reportTab === 'setup') {
      panel.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <h2 class="card-title mb-12">Net P/L per Setup / Strategi</h2>
            <div class="chart-box"><canvas id="rep-setup-pnl"></canvas></div>
          </div>
          <div class="card">
            <h2 class="card-title mb-12">Win Rate per Setup (%)</h2>
            <div class="chart-box"><canvas id="rep-setup-wr"></canvas></div>
          </div>
        </div>
        <div class="card mt-16">
          <h2 class="card-title">Ringkasan Performa Strategi</h2>
          ${buildBreakdownTable(bySetup, 'Setup / Strategi')}
        </div>
        ${byConfluence.length ? `<div class="card mt-16">
          <h2 class="card-title">Win Rate per Konfluensi</h2>
          ${buildBreakdownTable(byConfluence, 'Konfluensi')}
        </div>` : ''}
      `;
      requestAnimationFrame(() => {
        Charts.renderBarChart($('#rep-setup-pnl'), bySetup.map((r) => ({
          label: r.key, value: r.netPnL, meta: [['Win Rate', `${r.winRate}%`], ['Trades', String(r.trades)]]
        })), { currency: cur, mode: 'pnl', valueLabel: 'Net P/L' });
        Charts.renderBarChart($('#rep-setup-wr'), bySetup.map((r) => ({
          label: r.key, value: r.winRate, color: r.winRate >= 50 ? '#10b981' : '#f43f5e',
          meta: [['Net P/L', M.formatMoney(r.netPnL, cur, true)], ['Trades', String(r.trades)]]
        })), { mode: 'winrate', valueLabel: 'Win Rate' });
      });
    } else if (state.reportTab === 'pair') {
      panel.innerHTML = `
        <div class="grid-2">
          <div class="card">
            <h2 class="card-title mb-12">Net P/L per Pair</h2>
            <div class="chart-box"><canvas id="rep-pair-pnl"></canvas></div>
            ${buildBreakdownTable(byPair, 'Pair')}
          </div>
          <div class="card">
            <h2 class="card-title mb-12">Net P/L per Hari</h2>
            <div class="chart-box"><canvas id="rep-day-pnl"></canvas></div>
            ${buildBreakdownTable(byDay, 'Hari')}
          </div>
        </div>
      `;
      requestAnimationFrame(() => {
        Charts.renderBarChart($('#rep-pair-pnl'), byPair.map((r) => ({
          label: r.key, value: r.netPnL, meta: [['Win Rate', `${r.winRate}%`], ['Trades', String(r.trades)]]
        })), { currency: cur, mode: 'pnl', valueLabel: 'Net P/L' });
        Charts.renderBarChart($('#rep-day-pnl'), byDay.map((r) => ({
          label: r.key, value: r.netPnL, meta: [['Win Rate', `${r.winRate}%`], ['Trades', String(r.trades)]]
        })), { currency: cur, mode: 'pnl', valueLabel: 'Net P/L' });
      });
    } else if (state.reportTab === 'psych') {
      panel.innerHTML = `
        <div class="alert ${worstEmo ? 'alert-warn' : 'alert-success'}"><span>${worstEmo ? '🔍' : '✓'}</span><div>${leakText}</div></div>
        <div class="grid-2 mb-16">
          <div class="card" style="border-left:3px solid var(--win)">
            <div class="kpi-label">Sesuai Trading Plan</div>
            <div class="kpi-value ${planYes.netPnL >= 0 ? 'text-win' : 'text-loss'} mt-12">${M.formatMoney(planYes.netPnL, cur, true)}</div>
            <div class="kpi-meta mt-12"><span>${planYes.trades} trade</span> · <span>WR ${planYes.winRate}%</span> · <span>Avg R ${planYes.avgR !== null ? `${planYes.avgR}R` : '—'}</span></div>
          </div>
          <div class="card" style="border-left:3px solid var(--loss)">
            <div class="kpi-label">Melanggar Trading Plan</div>
            <div class="kpi-value ${planNo.netPnL >= 0 ? 'text-win' : 'text-loss'} mt-12">${M.formatMoney(planNo.netPnL, cur, true)}</div>
            <div class="kpi-meta mt-12"><span>${planNo.trades} trade</span> · <span>WR ${planNo.winRate}%</span> · <span>Avg R ${planNo.avgR !== null ? `${planNo.avgR}R` : '—'}</span></div>
          </div>
        </div>
        <div class="grid-dashboard-sub">
          <div class="card">
            <h2 class="card-title mb-12">Rasio Kepatuhan Plan</h2>
            <div class="chart-box chart-box-sm"><canvas id="rep-plan-donut"></canvas></div>
          </div>
          <div class="card">
            <h2 class="card-title mb-12">Dampak Emosi terhadap Saldo</h2>
            <div class="chart-box chart-box-sm"><canvas id="rep-emo-pnl"></canvas></div>
          </div>
        </div>
        <div class="card mt-16">
          <h2 class="card-title">Rincian Performa per Emosi</h2>
          ${buildBreakdownTable(byEmotion, 'Emosi')}
        </div>
      `;
      requestAnimationFrame(() => {
        const pctDisiplin = (planYes.trades + planNo.trades) > 0
          ? Math.round((planYes.trades / (planYes.trades + planNo.trades)) * 100) : 0;
        Charts.renderDonutChart($('#rep-plan-donut'), [
          { value: planYes.trades, color: '#10b981' },
          { value: planNo.trades, color: '#f43f5e' }
        ], { centerTitle: `${pctDisiplin}%`, centerSubtitle: 'Disiplin' });

        Charts.renderBarChart($('#rep-emo-pnl'), byEmotion.map((r) => ({
          label: r.key, value: r.netPnL, meta: [['Win Rate', `${r.winRate}%`], ['Trades', String(r.trades)]]
        })), { currency: cur, mode: 'pnl', valueLabel: 'Net P/L' });
      });
    } else if (state.reportTab === 'rmult') {
      panel.innerHTML = `
        <div class="alert ${rDist.earlyCutPct >= 40 ? 'alert-warn' : 'alert-info'}"><span>${rDist.earlyCutPct >= 40 ? '⚠️' : '📊'}</span><div>${cutText}</div></div>
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Distribusi R-Multiple</h2>
              <div class="card-subtitle">Frekuensi hasil transaksi dalam satuan risiko (${rDist.totalValid} trade dengan R valid)</div>
            </div>
          </div>
          <div class="chart-box chart-box-lg"><canvas id="rep-r-hist"></canvas></div>
        </div>
      `;
      requestAnimationFrame(() => {
        Charts.renderBarChart($('#rep-r-hist'), rDist.buckets.map((b) => ({
          label: b.key,
          value: b.count,
          color: b.type === 'win' ? '#10b981' : (b.type === 'loss' ? '#f43f5e' : '#f59e0b'),
          meta: [['Persentase', rDist.totalValid > 0 ? `${((b.count / rDist.totalValid) * 100).toFixed(1)}%` : '0%']]
        })), { mode: 'count', valueLabel: 'Jumlah Trade' });
      });
    }
  }

  // ================= 5. PLAYBOOK / TRADING PLAN =================
  function renderPlaybookView(root) {
    let checklistDoc = state.playbook.find((p) => p.kind === 'checklist');
    if (!checklistDoc) {
      checklistDoc = { id: 'pb_checklist_main', kind: 'checklist', title: 'Checklist Entry Wajib', checklist_items: [] };
    }
    const items = checklistDoc.checklist_items || [];
    const setups = state.playbook.filter((p) => p.kind === 'setup');
    const rr = state.settings.riskRules;
    const checkedCount = items.filter((i) => i.done).length;
    const checkPct = items.length ? Math.round((checkedCount / items.length) * 100) : 0;

    // Statistik live dari Trade Log untuk setiap setup
    const accMap = getAccountsMap();
    const cur = getDisplayCurrency();
    const setupStats = {};
    for (const grp of M.groupByPerformance(state.trades, accMap, (t) => t.setup_tag, cur)) {
      setupStats[grp.key] = grp;
    }

    root.innerHTML = `
      ${mobileMoreNav('playbook')}
      <div class="grid-2 mb-16">
        <!-- Checklist Entry -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Checklist Entry Wajib</h2>
              <div class="card-subtitle">${checkedCount}/${items.length} syarat terpenuhi (${checkPct}%)</div>
            </div>
            <button type="button" class="btn btn-sm btn-ghost" id="pb-reset-checks">Reset Centang</button>
          </div>
          <div class="progress-track mb-12"><div class="progress-fill" style="width:${checkPct}%;background:${checkPct === 100 ? 'var(--win)' : 'var(--accent)'}"></div></div>
          <div id="pb-checklist-list">
            ${items.map((it, idx) => `
              <div class="checklist-item${it.done ? ' done' : ''}">
                <input type="checkbox" data-chk-idx="${idx}" ${it.done ? 'checked' : ''}>
                <span>${esc(it.text)}</span>
                <button type="button" class="btn btn-sm btn-ghost" data-del-chk="${idx}" title="Hapus syarat">✕</button>
              </div>
            `).join('') || '<div class="text-muted" style="font-size:13px;padding:10px 0">Belum ada item checklist.</div>'}
          </div>
          <form id="pb-add-chk-form" style="display:flex;gap:8px;margin-top:10px">
            <input id="pb-new-chk" class="control" placeholder="Tambah syarat entry baru..." required>
            <button type="submit" class="btn btn-primary btn-sm">Tambah</button>
          </form>
        </div>

        <!-- Aturan Manajemen Risiko -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Aturan Manajemen Risiko</h2>
              <div class="card-subtitle">Terintegrasi otomatis dengan peringatan Dashboard & Form Trade</div>
            </div>
          </div>
          <form id="pb-risk-form" class="form-grid-2">
            <div class="field">
              <label for="rk-trade">Maks Risiko per Trade (%)</label>
              <input id="rk-trade" class="control num" type="number" step="0.1" min="0.1" value="${esc(rr.maxRiskPerTradePct)}">
            </div>
            <div class="field">
              <label for="rk-daily">Batas Rugi Harian (%)</label>
              <input id="rk-daily" class="control num" type="number" step="0.1" min="0.1" value="${esc(rr.maxDailyLossPct)}">
            </div>
            <div class="field">
              <label for="rk-count">Maks Trade per Hari</label>
              <input id="rk-count" class="control num" type="number" step="1" min="1" value="${esc(rr.maxTradesPerDay)}">
            </div>
            <div class="field">
              <label for="rk-rr">Minimal Risk : Reward (R)</label>
              <input id="rk-rr" class="control num" type="number" step="0.1" min="0.5" value="${esc(rr.minRR)}">
            </div>
            <div class="col-span-full">
              <button type="submit" class="btn btn-primary btn-sm">Simpan Aturan Risiko</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Katalog Setup Ideal -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Katalog Setup Ideal</h2>
            <div class="card-subtitle">Referensi visual & aturan baku strategi beserta performa live dari Trade Log</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="pb-add-setup">+ Tambah Setup</button>
        </div>

        ${setups.length === 0 ? `<div class="empty-state"><h4>Belum ada setup referensi</h4><p>Tambahkan contoh setup ideal lengkap dengan gambar chart sebagai panduan eksekusi.</p></div>` : `
          <div class="grid-3">
            ${setups.map((s) => {
              const st = setupStats[s.title];
              return `<div class="setup-catalog-card">
                ${s.reference_image_url ? `<img src="${esc(s.reference_image_url)}" class="setup-catalog-img" data-zoom="1" alt="${esc(s.title)}">` : `<div class="setup-catalog-img" style="display:grid;place-items:center;color:var(--text-muted);font-size:12.5px">Tanpa gambar referensi</div>`}
                <div class="setup-catalog-body">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                    <strong style="font-size:15px">${esc(s.title)}</strong>
                    <span class="badge badge-accent">${esc(s.htf || '—')} / ${esc(s.ltf || '—')}</span>
                  </div>
                  ${s.risk_rules ? `<div style="font-size:11.5px;color:var(--be);font-weight:600">${esc(s.risk_rules)}</div>` : ''}
                  <p style="margin:0;font-size:12.5px;color:var(--text-secondary);flex:1">${esc(s.description || '')}</p>
                  ${st ? `<div style="display:flex;justify-content:space-between;font-size:12px;padding-top:8px;border-top:1px solid var(--border-subtle)">
                    <span class="num">${st.trades} trade · WR ${st.winRate}%</span>
                    <strong class="num ${st.netPnL >= 0 ? 'text-win' : 'text-loss'}">${M.formatMoney(st.netPnL, cur, true)}</strong>
                  </div>` : `<div style="font-size:11.5px;color:var(--text-muted);padding-top:8px;border-top:1px solid var(--border-subtle)">Belum ada trade dengan tag ini</div>`}
                  <div style="display:flex;gap:6px;margin-top:4px">
                    <button type="button" class="btn btn-sm" style="flex:1" data-edit-setup="${esc(s.id)}">Edit</button>
                    <button type="button" class="btn btn-sm btn-danger" data-del-setup="${esc(s.id)}">Hapus</button>
                  </div>
                </div>
              </div>`;
            }).join('')}
          </div>
        `}
      </div>
    `;

    bindMoreNav(root);
    $$('img[data-zoom]', root).forEach((img) => img.addEventListener('click', () => openLightbox(img.src)));

    const saveChecklist = async () => {
      await DB.put('playbook', checklistDoc);
      const idx = state.playbook.findIndex((p) => p.id === checklistDoc.id);
      if (idx >= 0) state.playbook[idx] = checklistDoc;
      else state.playbook.push(checklistDoc);
      renderPlaybookView(root);
    };

    $$('[data-chk-idx]', root).forEach((cb) => {
      cb.addEventListener('change', () => {
        checklistDoc.checklist_items[Number(cb.dataset.chkIdx)].done = cb.checked;
        saveChecklist();
      });
    });
    $$('[data-del-chk]', root).forEach((b) => {
      b.addEventListener('click', () => {
        checklistDoc.checklist_items.splice(Number(b.dataset.delChk), 1);
        saveChecklist();
      });
    });
    $('#pb-reset-checks').addEventListener('click', () => {
      checklistDoc.checklist_items.forEach((it) => { it.done = false; });
      saveChecklist();
    });
    $('#pb-add-chk-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const txt = $('#pb-new-chk').value.trim();
      if (!txt) return;
      checklistDoc.checklist_items.push({ id: DB.uid('chk'), text: txt, done: false });
      saveChecklist();
    });

    $('#pb-risk-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      state.settings.riskRules = {
        maxRiskPerTradePct: M.toNum($('#rk-trade').value, 1),
        maxDailyLossPct: M.toNum($('#rk-daily').value, 3),
        maxTradesPerDay: Math.max(1, parseInt($('#rk-count').value, 10) || 5),
        minRR: M.toNum($('#rk-rr').value, 2)
      };
      await DB.saveSettings(state.settings);
      toast('Aturan manajemen risiko disimpan', 'success');
    });

    $('#pb-add-setup').addEventListener('click', () => openSetupModal(null));
    $$('[data-edit-setup]', root).forEach((b) => {
      b.addEventListener('click', () => {
        const s = state.playbook.find((x) => x.id === b.dataset.editSetup);
        if (s) openSetupModal(s);
      });
    });
    $$('[data-del-setup]', root).forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus setup ini dari katalog?')) return;
        await DB.remove('playbook', b.dataset.delSetup);
        state.playbook = state.playbook.filter((x) => x.id !== b.dataset.delSetup);
        toast('Setup dihapus', 'info');
        renderPlaybookView(root);
      });
    });
  }

  function openSetupModal(existing) {
    let draftImg = existing ? (existing.reference_image_url || '') : '';
    openModal(`
      <div class="modal-header">
        <h3>${existing ? 'Edit Setup Referensi' : 'Tambah Setup Ideal'}</h3>
        <button type="button" class="btn btn-sm btn-ghost" data-close-modal>✕</button>
      </div>
      <form id="pb-setup-form">
        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field col-span-full">
              <label>Nama Setup / Strategi <span class="req">*</span></label>
              <input id="ps-title" class="control" value="${esc(existing ? existing.title : '')}" placeholder="Mis. Order Block" required>
            </div>
            <div class="field">
              <label>HTF Bias</label>
              <select id="ps-htf" class="control">${C.TIMEFRAMES.map((tf) => `<option value="${tf}" ${(existing ? existing.htf : 'H4') === tf ? 'selected' : ''}>${tf}</option>`).join('')}</select>
            </div>
            <div class="field">
              <label>LTF Eksekusi</label>
              <select id="ps-ltf" class="control">${C.TIMEFRAMES.map((tf) => `<option value="${tf}" ${(existing ? existing.ltf : 'M15') === tf ? 'selected' : ''}>${tf}</option>`).join('')}</select>
            </div>
            <div class="field col-span-full">
              <label>Aturan Risiko</label>
              <input id="ps-risk" class="control" value="${esc(existing ? existing.risk_rules : '')}" placeholder="Mis. Risiko maks 1% | Minimal RR 1:2">
            </div>
            <div class="field col-span-full">
              <label>Deskripsi & Kriteria Validasi</label>
              <textarea id="ps-desc" class="control" rows="3" placeholder="Jelaskan urutan konfirmasi setup ini...">${esc(existing ? existing.description : '')}</textarea>
            </div>
            <div class="field col-span-full">
              <label>Gambar Contoh Setup Ideal (Upload atau URL)</label>
              <input id="ps-file" class="control" type="file" accept="image/*">
              <input id="ps-url" class="control" type="url" placeholder="Atau paste URL gambar..." value="${!draftImg.startsWith('data:') ? esc(draftImg) : ''}">
              ${draftImg ? `<img id="ps-prev" src="${esc(draftImg)}" style="max-height:140px;object-fit:contain;border-radius:6px;margin-top:6px">` : `<img id="ps-prev" style="display:none;max-height:140px;object-fit:contain;border-radius:6px;margin-top:6px">`}
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" data-close-modal>Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Setup</button>
        </div>
      </form>
    `);

    $('#ps-file').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        draftImg = await DB.compressImage(f, 1280, 0.78);
        const img = $('#ps-prev');
        img.src = draftImg;
        img.style.display = 'block';
        $('#ps-url').value = '';
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#ps-url').addEventListener('input', (e) => {
      const v = e.target.value.trim();
      draftImg = v;
      const img = $('#ps-prev');
      if (v) { img.src = v; img.style.display = 'block'; } else { img.style.display = 'none'; }
    });

    $('#pb-setup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = $('#ps-title').value.trim();
      if (!title) return;
      const item = {
        id: existing ? existing.id : DB.uid('pb_setup'),
        kind: 'setup',
        title,
        htf: $('#ps-htf').value,
        ltf: $('#ps-ltf').value,
        risk_rules: $('#ps-risk').value.trim(),
        description: $('#ps-desc').value.trim(),
        reference_image_url: draftImg,
        created_at: existing ? existing.created_at : new Date().toISOString()
      };
      await DB.put('playbook', item);
      const idx = state.playbook.findIndex((p) => p.id === item.id);
      if (idx >= 0) state.playbook[idx] = item;
      else state.playbook.push(item);
      if (!state.settings.customSetups.includes(title)) {
        state.settings.customSetups.push(title);
        await DB.saveSettings(state.settings);
      }
      closeModal();
      toast('Setup referensi disimpan', 'success');
      renderCurrentView();
    });
  }

  // ================= 6. JURNAL REVIEW (MINGGUAN / BULANAN) =================
  function renderReviewsView(root) {
    const editing = state.editingReviewId ? state.reviews.find((r) => r.id === state.editingReviewId) : null;
    const now = new Date();
    const defEnd = now.toISOString().slice(0, 10);
    const defStart = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);

    const rv = editing || {
      period_type: 'weekly',
      start_date: defStart,
      end_date: defEnd,
      rating: 4,
      mistakes: '',
      wins: '',
      focus_next: ''
    };

    const sortedReviews = state.reviews.slice().sort((a, b) => (b.end_date || '').localeCompare(a.end_date || ''));

    root.innerHTML = `
      ${mobileMoreNav('reviews')}
      <div class="grid-dashboard-main">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${editing ? 'Edit Jurnal Review' : 'Buat Review Baru'}</h2>
            ${editing ? `<button type="button" class="btn btn-sm btn-ghost" id="rv-cancel-edit">Batal Edit</button>` : ''}
          </div>

          <div id="rv-auto-stats" class="mb-12"></div>

          <form id="review-form" class="form-grid-2">
            <div class="field">
              <label for="rv-type">Periode Review</label>
              <select id="rv-type" class="control">
                <option value="weekly" ${rv.period_type === 'weekly' ? 'selected' : ''}>Mingguan</option>
                <option value="monthly" ${rv.period_type === 'monthly' ? 'selected' : ''}>Bulanan</option>
              </select>
            </div>
            <div class="field">
              <label for="rv-rating">Rating Disiplin (1–5)</label>
              <select id="rv-rating" class="control">
                ${[5, 4, 3, 2, 1].map((n) => `<option value="${n}" ${Number(rv.rating) === n ? 'selected' : ''}>${'★'.repeat(n)}${'☆'.repeat(5 - n)} (${n}/5)</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="rv-start">Tanggal Mulai</label>
              <input id="rv-start" class="control" type="date" value="${esc(rv.start_date)}" required>
            </div>
            <div class="field">
              <label for="rv-end">Tanggal Akhir</label>
              <input id="rv-end" class="control" type="date" value="${esc(rv.end_date)}" required>
            </div>
            <div class="field col-span-full">
              <label for="rv-mistakes">3 Kesalahan Terbesar Periode Ini</label>
              <textarea id="rv-mistakes" class="control" rows="3" placeholder="1. ...\n2. ...\n3. ...">${esc(rv.mistakes)}</textarea>
            </div>
            <div class="field col-span-full">
              <label for="rv-wins">3 Hal Terbaik yang Sudah Konsisten Dilakukan</label>
              <textarea id="rv-wins" class="control" rows="3" placeholder="1. ...\n2. ...\n3. ...">${esc(rv.wins)}</textarea>
            </div>
            <div class="field col-span-full">
              <label for="rv-focus">Target Perbaikan untuk Periode Berikutnya</label>
              <textarea id="rv-focus" class="control" rows="2" placeholder="Fokus konkret yang bisa diukur...">${esc(rv.focus_next)}</textarea>
            </div>
            <div class="col-span-full" style="display:flex;justify-content:flex-end;gap:8px">
              <button type="submit" class="btn btn-primary">${editing ? 'Update Review' : 'Simpan Review'}</button>
            </div>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Riwayat Review (${sortedReviews.length})</h2>
          </div>
          ${sortedReviews.length === 0 ? `<div class="empty-state"><h4>Belum ada review tersimpan</h4><p>Lakukan review mingguan untuk menemukan pola peningkatan yang konsisten.</p></div>` : sortedReviews.map((r) => `
            <div style="background:var(--bg-elev);border:1px solid var(--border-subtle);border-radius:10px;padding:13px;margin-bottom:10px">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
                <div style="display:flex;align-items:center;gap:6px">
                  <span class="badge badge-accent">${r.period_type === 'monthly' ? 'Bulanan' : 'Mingguan'}</span>
                  <strong class="num" style="font-size:12.5px">${esc(r.start_date)} → ${esc(r.end_date)}</strong>
                </div>
                <span style="color:var(--be);font-size:12px">${'★'.repeat(Number(r.rating) || 3)}</span>
              </div>
              ${r.mistakes ? `<div style="font-size:12px;margin-top:6px"><strong class="text-loss">Kesalahan:</strong><div style="white-space:pre-wrap;color:var(--text-secondary)">${esc(r.mistakes)}</div></div>` : ''}
              ${r.wins ? `<div style="font-size:12px;margin-top:6px"><strong class="text-win">Konsistensi Baik:</strong><div style="white-space:pre-wrap;color:var(--text-secondary)">${esc(r.wins)}</div></div>` : ''}
              ${r.focus_next ? `<div style="font-size:12px;margin-top:6px"><strong class="text-accent">Fokus Berikutnya:</strong><div style="white-space:pre-wrap;color:var(--text-secondary)">${esc(r.focus_next)}</div></div>` : ''}
              <div style="display:flex;gap:6px;margin-top:10px">
                <button type="button" class="btn btn-sm" data-copy-rev="${esc(r.id)}">Salin Markdown</button>
                <button type="button" class="btn btn-sm" data-edit-rev="${esc(r.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger" data-del-rev="${esc(r.id)}">Hapus</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    bindMoreNav(root);

    const updatePeriodSnapshot = () => {
      const s = $('#rv-start').value;
      const e = $('#rv-end').value;
      const cur = getDisplayCurrency();
      const accMap = getAccountsMap();
      const subset = getFilteredTradesGlobal().filter((t) => {
        const p = M.getZonedParts(t.exit_time || t.entry_time, state.settings.timezone);
        return p && (!s || p.dateKey >= s) && (!e || p.dateKey <= e);
      });
      const kpi = M.calculateKPIs(subset, accMap, { displayCurrency: cur, initialBalance: getInitialBalanceForSelection() });
      const worstEmo = M.groupByPerformance(subset, accMap, (t) => t.emotion_tag, cur).sort((a, b) => a.netPnL - b.netPnL)[0];
      $('#rv-auto-stats').innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;background:var(--bg-elev);padding:10px;border-radius:8px;border:1px solid var(--border-subtle)">
          <div><div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;font-weight:700">Trades</div><strong class="num">${kpi.totalTrades}</strong></div>
          <div><div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;font-weight:700">Win Rate</div><strong class="num">${kpi.winRate.toFixed(1)}%</strong></div>
          <div><div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;font-weight:700">Net P/L</div><strong class="num ${kpi.netPnL >= 0 ? 'text-win' : 'text-loss'}">${M.formatMoney(kpi.netPnL, cur, true)}</strong></div>
          <div><div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;font-weight:700">Emosi Terberat</div><strong style="font-size:12px">${worstEmo && worstEmo.netPnL < 0 ? esc(worstEmo.key) : '—'}</strong></div>
        </div>
      `;
    };
    updatePeriodSnapshot();
    $('#rv-start').addEventListener('change', updatePeriodSnapshot);
    $('#rv-end').addEventListener('change', updatePeriodSnapshot);

    const cancel = $('#rv-cancel-edit');
    if (cancel) cancel.addEventListener('click', () => { state.editingReviewId = null; renderReviewsView(root); });

    $('#review-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const item = {
        id: editing ? editing.id : DB.uid('rev'),
        period_type: $('#rv-type').value,
        start_date: $('#rv-start').value,
        end_date: $('#rv-end').value,
        rating: parseInt($('#rv-rating').value, 10) || 3,
        mistakes: $('#rv-mistakes').value.trim(),
        wins: $('#rv-wins').value.trim(),
        focus_next: $('#rv-focus').value.trim(),
        created_at: editing ? editing.created_at : new Date().toISOString()
      };
      await DB.put('reviews', item);
      const idx = state.reviews.findIndex((r) => r.id === item.id);
      if (idx >= 0) state.reviews[idx] = item;
      else state.reviews.push(item);
      state.editingReviewId = null;
      toast('Jurnal review berhasil disimpan!', 'success');
      renderReviewsView(root);
    });

    $$('[data-edit-rev]', root).forEach((b) => {
      b.addEventListener('click', () => { state.editingReviewId = b.dataset.editRev; renderReviewsView(root); });
    });
    $$('[data-del-rev]', root).forEach((b) => {
      b.addEventListener('click', async () => {
        if (!confirm('Hapus catatan review ini?')) return;
        await DB.remove('reviews', b.dataset.delRev);
        state.reviews = state.reviews.filter((r) => r.id !== b.dataset.delRev);
        toast('Review dihapus', 'info');
        renderReviewsView(root);
      });
    });
    $$('[data-copy-rev]', root).forEach((b) => {
      b.addEventListener('click', async () => {
        const r = state.reviews.find((x) => x.id === b.dataset.copyRev);
        if (!r) return;
        const md = `## Review ${r.period_type === 'monthly' ? 'Bulanan' : 'Mingguan'} (${r.start_date} – ${r.end_date})\nRating Disiplin: ${r.rating}/5\n\n### 3 Kesalahan Terbesar\n${r.mistakes}\n\n### 3 Hal Terbaik\n${r.wins}\n\n### Target Perbaikan Berikutnya\n${r.focus_next}`;
        try {
          await navigator.clipboard.writeText(md);
          toast('Review disalin sebagai Markdown', 'success');
        } catch {
          toast('Gagal menyalin ke clipboard', 'warn');
        }
      });
    });
  }

  // ================= 7. PENGATURAN & BACKUP =================
  function renderSettingsView(root) {
    root.innerHTML = `
      ${mobileMoreNav('settings')}
      <div class="grid-2 mb-16">
        <!-- Manajemen Akun -->
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Manajemen Akun & Modal Awal</h2>
              <div class="card-subtitle">Mendukung Standard (USD), Cent (USC: 1 USD = 100 USC), dan Demo</div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="st-add-acc">+ Akun Baru</button>
          </div>
          ${state.accounts.length === 0 ? `<div class="text-muted" style="font-size:13px">Belum ada akun trading.</div>` : `
            <div class="table-wrap">
              <table class="data-table compact">
                <thead><tr><th>Nama Akun</th><th>Tipe</th><th class="num">Modal Awal</th><th class="num">Trade</th><th>Aksi</th></tr></thead>
                <tbody>
                  ${state.accounts.map((a) => {
                    const cnt = state.trades.filter((t) => t.account_id === a.id).length;
                    return `<tr>
                      <td style="font-weight:700">${esc(a.name)}</td>
                      <td><span class="badge badge-neutral">${esc(a.type)} · ${esc(a.currency)}</span></td>
                      <td class="num">${M.formatMoney(a.initial_balance, a.currency)}</td>
                      <td class="num">${cnt}</td>
                      <td style="white-space:nowrap">
                        <button type="button" class="btn btn-sm btn-ghost" data-edit-acc="${esc(a.id)}">Edit</button>
                        <button type="button" class="btn btn-sm btn-ghost text-loss" data-del-acc="${esc(a.id)}">Hapus</button>
                      </td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>

        <!-- Preferensi Umum -->
        <div class="card">
          <h2 class="card-title mb-12">Preferensi Aplikasi</h2>
          <form id="st-prefs-form" class="form-grid-2">
            <div class="field col-span-full">
              <label for="st-tz">Zona Waktu (Default: WIB / UTC+7)</label>
              <select id="st-tz" class="control">
                ${C.TIMEZONES.map((z) => `<option value="${esc(z.id)}" ${state.settings.timezone === z.id ? 'selected' : ''}>${esc(z.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="st-theme">Tema Tampilan</label>
              <select id="st-theme" class="control">
                <option value="dark" ${state.settings.theme === 'dark' ? 'selected' : ''}>Dark Mode (Default)</option>
                <option value="light" ${state.settings.theme === 'light' ? 'selected' : ''}>Light Mode</option>
              </select>
            </div>
            <div class="field">
              <label for="st-jpy">Kurs USD/JPY (estimasi kalkulasi)</label>
              <input id="st-jpy" class="control num" type="number" step="0.1" value="${esc(state.settings.jpyUsdRate || 150)}">
            </div>
            <div class="col-span-full">
              <button type="submit" class="btn btn-primary btn-sm">Simpan Preferensi</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Kustomisasi Tag -->
      <div class="card mb-16">
        <h2 class="card-title mb-12">Tag Setup & Konfluensi Kustom</h2>
        <div class="grid-2">
          <div>
            <div class="field-hint mb-12" style="font-weight:700">Strategi / Setup Tag</div>
            <div class="chip-group mb-12">
              ${state.settings.customSetups.map((s, i) => `<span class="badge badge-accent" style="gap:6px">${esc(s)} <button type="button" style="border:none;background:none;color:inherit;cursor:pointer;padding:0" data-rm-setup="${i}">✕</button></span>`).join('')}
            </div>
            <form id="st-add-setup-form" style="display:flex;gap:8px">
              <input id="st-new-setup" class="control" placeholder="Tambah setup tag...">
              <button type="submit" class="btn btn-sm">Tambah</button>
            </form>
          </div>
          <div>
            <div class="field-hint mb-12" style="font-weight:700">Konfluensi</div>
            <div class="chip-group mb-12">
              ${state.settings.customConfluences.map((cf, i) => `<span class="badge badge-neutral" style="gap:6px">${esc(cf)} <button type="button" style="border:none;background:none;color:inherit;cursor:pointer;padding:0" data-rm-conf="${i}">✕</button></span>`).join('')}
            </div>
            <form id="st-add-conf-form" style="display:flex;gap:8px">
              <input id="st-new-conf" class="control" placeholder="Tambah konfluensi...">
              <button type="submit" class="btn btn-sm">Tambah</button>
            </form>
          </div>
        </div>
      </div>

      <!-- Backup, Export, Demo & Reset -->
      <div class="card">
        <h2 class="card-title mb-12">Backup, Restore & Data</h2>
        <p class="text-secondary" style="font-size:13px;margin-top:0">Semua data jurnal tersimpan secara lokal di browser Anda (IndexedDB — privat & offline). Lakukan backup berkala ke file JSON agar aman saat ganti perangkat.</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary" id="st-export-json">Backup Lengkap (JSON)</button>
          <button type="button" class="btn" id="st-export-csv">Ekspor Semua Trade (CSV)</button>
          <label class="btn" style="cursor:pointer">
            Restore Backup (JSON)
            <input type="file" id="st-import-json" accept=".json" hidden>
          </label>
          <button type="button" class="btn" id="st-load-demo">Muat Data Demo</button>
          <button type="button" class="btn btn-danger" id="st-wipe-all">Hapus Semua Data</button>
        </div>
      </div>
    `;

    bindMoreNav(root);

    $('#st-add-acc').addEventListener('click', () => openAccountModal(null));
    $$('[data-edit-acc]', root).forEach((b) => {
      b.addEventListener('click', () => {
        const a = state.accounts.find((x) => x.id === b.dataset.editAcc);
        if (a) openAccountModal(a);
      });
    });
    $$('[data-del-acc]', root).forEach((b) => {
      b.addEventListener('click', async () => {
        const a = state.accounts.find((x) => x.id === b.dataset.delAcc);
        if (!a) return;
        const linked = state.trades.filter((t) => t.account_id === a.id).length;
        if (!confirm(`Hapus akun "${a.name}"?${linked ? ` Ada ${linked} transaksi terkait yang juga akan dihapus.` : ''}`)) return;
        await DB.remove('accounts', a.id);
        for (const t of state.trades.filter((x) => x.account_id === a.id)) {
          await DB.remove('trades', t.id);
        }
        state.accounts = state.accounts.filter((x) => x.id !== a.id);
        state.trades = state.trades.filter((x) => x.account_id !== a.id);
        refreshAccountSelect();
        toast('Akun dihapus', 'info');
        renderSettingsView(root);
      });
    });

    $('#st-prefs-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      state.settings.timezone = $('#st-tz').value;
      state.settings.theme = $('#st-theme').value;
      state.settings.jpyUsdRate = Math.max(1, M.toNum($('#st-jpy').value, 150));
      applyTheme(state.settings.theme);
      await DB.saveSettings(state.settings);
      toast('Preferensi disimpan', 'success');
    });

    $$('[data-rm-setup]', root).forEach((b) => {
      b.addEventListener('click', async () => {
        state.settings.customSetups.splice(Number(b.dataset.rmSetup), 1);
        await DB.saveSettings(state.settings);
        renderSettingsView(root);
      });
    });
    $('#st-add-setup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = $('#st-new-setup').value.trim();
      if (!v || state.settings.customSetups.includes(v)) return;
      state.settings.customSetups.push(v);
      await DB.saveSettings(state.settings);
      renderSettingsView(root);
    });

    $$('[data-rm-conf]', root).forEach((b) => {
      b.addEventListener('click', async () => {
        state.settings.customConfluences.splice(Number(b.dataset.rmConf), 1);
        await DB.saveSettings(state.settings);
        renderSettingsView(root);
      });
    });
    $('#st-add-conf-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = $('#st-new-conf').value.trim();
      if (!v || state.settings.customConfluences.includes(v)) return;
      state.settings.customConfluences.push(v);
      await DB.saveSettings(state.settings);
      renderSettingsView(root);
    });

    $('#st-export-json').addEventListener('click', async () => {
      const payload = await DB.exportAll();
      downloadFile(JSON.stringify(payload, null, 2), `jurnaltrade-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
      toast('Backup JSON berhasil diunduh', 'success');
    });

    $('#st-export-csv').addEventListener('click', () => {
      if (!state.trades.length) return toast('Belum ada transaksi', 'warn');
      downloadFile(CSV.tradesToCSV(state.trades), `jurnaltrade-all-trades-${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
      toast('CSV semua transaksi diunduh', 'success');
    });

    $('#st-import-json').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const payload = JSON.parse(String(reader.result || '{}'));
          const replace = confirm('Ganti seluruh data saat ini dengan isi backup?\n\nOK = Ganti semua data\nBatal = Gabungkan (Merge)');
          await DB.importAll(payload, replace ? 'replace' : 'merge');
          await reloadState();
          toast('Backup JSON berhasil dipulihkan!', 'success');
          renderCurrentView();
        } catch (err) {
          toast(`Gagal restore: ${err.message}`, 'error');
        }
      };
      reader.readAsText(f);
      e.target.value = '';
    });

    $('#st-load-demo').addEventListener('click', async () => {
      if (state.trades.length > 0 && !confirm('Ini akan mengganti data saat ini dengan data demo realistis. Lanjutkan?')) return;
      const demo = DB.buildDemoData();
      await DB.importAll(demo, 'replace');
      await reloadState();
      toast('Data demo berhasil dimuat!', 'success');
      navigate('dashboard');
    });

    $('#st-wipe-all').addEventListener('click', async () => {
      if (!confirm('Hapus SEMUA akun, transaksi, review, dan playbook secara permanen?')) return;
      if (!confirm('Konfirmasi terakhir: pastikan Anda sudah mengunduh Backup JSON. Lanjut hapus semua?')) return;
      await DB.clearAll();
      await reloadState();
      toast('Semua data telah dihapus', 'info');
      renderCurrentView();
    });
  }

  function openAccountModal(existing) {
    openModal(`
      <div class="modal-header">
        <h3>${existing ? 'Edit Akun Trading' : 'Tambah Akun Trading'}</h3>
        <button type="button" class="btn btn-sm btn-ghost" data-close-modal>✕</button>
      </div>
      <form id="acc-form">
        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field col-span-full">
              <label>Nama Akun <span class="req">*</span></label>
              <input id="acc-name" class="control" value="${esc(existing ? existing.name : '')}" placeholder="Mis. Exness Standard / Binance Futures" required>
            </div>
            <div class="field">
              <label>Tipe Akun</label>
              <select id="acc-type" class="control">
                ${C.ACCOUNT_TYPES.map((t) => `<option value="${t.id}" ${(existing ? existing.type : 'standard') === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Mata Uang Akun</label>
              <select id="acc-cur" class="control">
                ${C.CURRENCIES.map((c) => `<option value="${c.id}" ${(existing ? existing.currency : 'USD') === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}
              </select>
            </div>
            <div class="field col-span-full">
              <label>Modal Awal <span class="req">*</span></label>
              <input id="acc-bal" class="control num" type="number" step="any" min="0" value="${esc(existing ? existing.initial_balance : 1000)}" required>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" data-close-modal>Batal</button>
          <button type="submit" class="btn btn-primary">Simpan Akun</button>
        </div>
      </form>
    `, { size: 'sm' });

    $('#acc-type').addEventListener('change', (e) => {
      if (!existing && e.target.value === 'cent') $('#acc-cur').value = 'USC';
      else if (!existing && e.target.value === 'standard') $('#acc-cur').value = 'USD';
    });

    $('#acc-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const acc = {
        id: existing ? existing.id : DB.uid('acc'),
        name: $('#acc-name').value.trim(),
        type: $('#acc-type').value,
        currency: $('#acc-cur').value,
        initial_balance: M.toNum($('#acc-bal').value, 0),
        created_at: existing ? existing.created_at : new Date().toISOString()
      };
      await DB.put('accounts', acc);
      const idx = state.accounts.findIndex((x) => x.id === acc.id);
      if (idx >= 0) state.accounts[idx] = acc;
      else state.accounts.push(acc);
      refreshAccountSelect();
      closeModal();
      toast('Akun berhasil disimpan', 'success');
      renderCurrentView();
    });
  }

  // ================= Boot & Events =================
  async function reloadState() {
    const snap = await DB.loadSnapshot();
    state.accounts = snap.accounts;
    state.trades = snap.trades;
    state.reviews = snap.reviews;
    state.playbook = snap.playbook;
    state.settings = snap.settings;
    applyTheme(state.settings.theme);
    refreshAccountSelect();
  }

  async function init() {
    await DB.openDB();
    await reloadState();

    // Kunjungan pertama kali: isi data demo agar dashboard langsung informatif & siap dicoba
    if (state.accounts.length === 0 && state.trades.length === 0 && !localStorage.getItem('jurnaltrade_initialized')) {
      const demo = DB.buildDemoData();
      await DB.importAll(demo, 'replace');
      localStorage.setItem('jurnaltrade_initialized', '1');
      await reloadState();
      toast('Selamat datang di JurnalTrade! Data demo dimuat (bisa dihapus di Pengaturan).', 'info', 4800);
    }

    // Bind navigation
    $$('#sidebar-nav .nav-item, #mobile-nav .bottom-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.view));
    });
    $('#btn-quick-log').addEventListener('click', () => {
      state.editingTradeId = null;
      navigate('log');
    });
    $('#global-account-filter').addEventListener('change', (e) => {
      state.accountFilter = e.target.value;
      state.tradePage = 1;
      renderCurrentView();
    });
    $('#global-range-filter').addEventListener('change', (e) => {
      state.rangeFilter = e.target.value;
      state.tradePage = 1;
      renderCurrentView();
    });
    $('#btn-theme-sidebar').addEventListener('click', async () => {
      state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
      applyTheme(state.settings.theme);
      await DB.saveSettings(state.settings);
      renderCurrentView();
    });

    // Tutup modal / lightbox klik luar
    $('#modal-overlay').addEventListener('click', (e) => {
      if (e.target.id === 'modal-overlay') closeModal();
    });
    $('#lightbox').addEventListener('click', () => {
      $('#lightbox').classList.remove('open');
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        $('#lightbox').classList.remove('open');
        closeModal();
        return;
      }
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.editingTradeId = null;
        navigate('log');
      }
    });

    // Resize redraw charts
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.view === 'dashboard' || state.view === 'reports') {
          renderCurrentView();
        }
      }, 160);
    });

    renderCurrentView();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
