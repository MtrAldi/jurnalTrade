/* Mesin visualisasi Canvas DPI-tinggi & Calendar Heatmap interaktif (tanpa CDN) */
(function (root) {
  const C = root.JTConstants;
  const M = root.JTMetrics;

  let tooltipEl = null;

  function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    tooltipEl = document.createElement('div');
    tooltipEl.className = 'chart-tooltip';
    document.body.appendChild(tooltipEl);
    return tooltipEl;
  }

  function showTooltip(html, clientX, clientY) {
    const el = ensureTooltip();
    el.innerHTML = html;
    el.classList.add('visible');
    const pad = 14;
    const rect = el.getBoundingClientRect();
    let left = clientX + pad;
    let top = clientY + pad;
    if (left + rect.width > window.innerWidth - 10) left = clientX - rect.width - pad;
    if (top + rect.height > window.innerHeight - 10) top = clientY - rect.height - pad;
    el.style.left = `${Math.max(8, left)}px`;
    el.style.top = `${Math.max(8, top)}px`;
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.classList.remove('visible');
  }

  function getThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      text: cs.getPropertyValue('--text').trim() || '#f1f5f9',
      textSecondary: cs.getPropertyValue('--text-secondary').trim() || '#94a3b8',
      textMuted: cs.getPropertyValue('--text-muted').trim() || '#64748b',
      border: cs.getPropertyValue('--border-subtle').trim() || 'rgba(148,163,184,0.14)',
      accent: cs.getPropertyValue('--accent').trim() || '#38bdf8',
      win: cs.getPropertyValue('--win').trim() || '#10b981',
      loss: cs.getPropertyValue('--loss').trim() || '#f43f5e',
      be: cs.getPropertyValue('--be').trim() || '#f59e0b',
      surface: cs.getPropertyValue('--surface').trim() || '#131c2c'
    };
  }

  function prepareCanvas(canvas) {
    const parent = canvas.parentElement;
    const width = Math.max(180, parent ? parent.clientWidth : 400);
    const height = Math.max(140, parent ? parent.clientHeight : 240);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height };
  }

  function drawEmpty(ctx, width, height, message, colors) {
    ctx.fillStyle = colors.textMuted;
    ctx.font = '500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(message || 'Belum ada data untuk ditampilkan', width / 2, height / 2);
  }

  function formatShortMoney(val, currency = 'USD') {
    const n = Number(val) || 0;
    const abs = Math.abs(n);
    const sign = n < -0.0001 ? '-' : '';
    let str = '';
    if (abs >= 1000000) str = `${(abs / 1000000).toFixed(2)}M`;
    else if (abs >= 10000) str = `${(abs / 1000).toFixed(1)}k`;
    else str = abs.toFixed(abs >= 100 ? 0 : 2);
    return currency === 'USC' ? `${sign}${str}¢` : `${sign}$${str}`;
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  /**
   * 1. Equity Curve (Line + Area + Peak/Drawdown Shading + Crosshair Tooltip)
   */
  function renderEquityCurve(canvas, series, opts = {}) {
    if (!canvas) return;
    const { ctx, width, height } = prepareCanvas(canvas);
    const colors = getThemeColors();
    const currency = opts.currency || 'USD';
    const timezone = opts.timezone || 'Asia/Jakarta';

    if (!series || series.length < 2) {
      drawEmpty(ctx, width, height, 'Catat minimal 1 transaksi untuk melihat Equity Curve', colors);
      canvas.onmousemove = null;
      canvas.onmouseleave = null;
      return;
    }

    const pad = { top: 20, right: 16, bottom: 30, left: 66 };
    const cw = width - pad.left - pad.right;
    const ch = height - pad.top - pad.bottom;

    const values = series.map((p) => p.equity);
    const peaks = series.map((p) => p.peak);
    let minV = Math.min(...values);
    let maxV = Math.max(...values, ...peaks);
    if (minV === maxV) {
      minV -= 100;
      maxV += 100;
    }
    const marginV = (maxV - minV) * 0.1;
    minV -= marginV;
    maxV += marginV;

    const xOf = (i) => pad.left + (i / (series.length - 1)) * cw;
    const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * ch;

    const drawBase = (hoverIdx = -1) => {
      ctx.clearRect(0, 0, width, height);

      // Horizontal gridlines & Y labels
      const ticks = 4;
      ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let t = 0; t <= ticks; t++) {
        const val = minV + (t / ticks) * (maxV - minV);
        const y = yOf(val);
        ctx.strokeStyle = colors.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.stroke();

        ctx.fillStyle = colors.textMuted;
        ctx.fillText(formatShortMoney(val, currency), pad.left - 8, y);
      }

      // Initial balance dashed line
      const initY = yOf(series[0].equity);
      ctx.save();
      ctx.strokeStyle = colors.textMuted;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, initY);
      ctx.lineTo(width - pad.right, initY);
      ctx.stroke();
      ctx.restore();

      const isNetProfit = series[series.length - 1].equity >= series[0].equity;
      const lineColor = isNetProfit ? colors.win : colors.loss;

      // Area gradient
      const grad = ctx.createLinearGradient(0, pad.top, 0, height - pad.bottom);
      grad.addColorStop(0, isNetProfit ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.26)');
      grad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');

      ctx.beginPath();
      ctx.moveTo(xOf(0), yOf(series[0].equity));
      for (let i = 1; i < series.length; i++) {
        ctx.lineTo(xOf(i), yOf(series[i].equity));
      }
      ctx.lineTo(xOf(series.length - 1), height - pad.bottom);
      ctx.lineTo(xOf(0), height - pad.bottom);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Main equity line
      ctx.beginPath();
      ctx.moveTo(xOf(0), yOf(series[0].equity));
      for (let i = 1; i < series.length; i++) {
        ctx.lineTo(xOf(i), yOf(series[i].equity));
      }
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // X labels (max 5)
      const step = Math.max(1, Math.floor((series.length - 1) / 4));
      ctx.fillStyle = colors.textMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i < series.length; i += step) {
        const pt = series[i];
        let lbl = `#${i}`;
        if (i === 0) lbl = 'Awal';
        else if (pt.time) {
          const p = M.getZonedParts(pt.time, timezone);
          if (p) lbl = `${p.day}/${p.month}`;
        }
        ctx.fillText(lbl, xOf(i), height - pad.bottom + 8);
      }

      // Data points (only if sparse enough)
      if (series.length <= 50) {
        for (let i = 1; i < series.length; i++) {
          ctx.beginPath();
          ctx.arc(xOf(i), yOf(series[i].equity), i === hoverIdx ? 5 : 2.5, 0, Math.PI * 2);
          ctx.fillStyle = series[i].pnl >= 0 ? colors.win : colors.loss;
          ctx.fill();
        }
      }

      // Hover crosshair
      if (hoverIdx >= 0 && hoverIdx < series.length) {
        const hx = xOf(hoverIdx);
        const hy = yOf(series[hoverIdx].equity);
        ctx.save();
        ctx.strokeStyle = colors.accent;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, pad.top);
        ctx.lineTo(hx, height - pad.bottom);
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.arc(hx, hy, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = colors.accent;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = colors.surface;
        ctx.stroke();
      }
    };

    drawBase(-1);

    canvas.onmousemove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const ratio = Math.max(0, Math.min(1, (mx - pad.left) / cw));
      const idx = Math.round(ratio * (series.length - 1));
      drawBase(idx);
      const pt = series[idx];
      const parts = pt.time ? M.getZonedParts(pt.time, timezone) : null;
      const dateStr = parts ? `${parts.dateKey} ${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}` : '';
      const title = idx === 0 ? 'Saldo Awal' : `Trade #${idx} · ${escapeHtml(pt.pair)} (${String(pt.direction || '').toUpperCase()})`;
      const pnlColor = pt.pnl >= 0 ? '#10b981' : '#f43f5e';
      showTooltip(
        `<div class="chart-tooltip-title">${title}</div>` +
        (dateStr ? `<div style="color:#94a3b8;font-size:11px;margin-bottom:4px">${dateStr}</div>` : '') +
        `<div class="chart-tooltip-row"><span>Equity</span><strong class="num">${M.formatMoney(pt.equity, currency)}</strong></div>` +
        (idx > 0 ? `<div class="chart-tooltip-row"><span>Net P/L</span><strong class="num" style="color:${pnlColor}">${M.formatMoney(pt.pnl, currency, true)}</strong></div>` : '') +
        (pt.rMultiple !== undefined && pt.rMultiple !== null ? `<div class="chart-tooltip-row"><span>R-Multiple</span><strong class="num">${pt.rMultiple >= 0 ? '+' : ''}${pt.rMultiple}R</strong></div>` : '') +
        `<div class="chart-tooltip-row"><span>Drawdown</span><strong class="num" style="color:#f59e0b">${pt.drawdownPct.toFixed(2)}%</strong></div>`,
        e.clientX,
        e.clientY
      );
    };

    canvas.onmouseleave = () => {
      drawBase(-1);
      hideTooltip();
    };
  }

  /**
   * 2. Bar Chart (Vertical dengan baseline nol — mendukung positif/negatif atau netral/histogram)
   */
  function renderBarChart(canvas, items, opts = {}) {
    if (!canvas) return;
    const { ctx, width, height } = prepareCanvas(canvas);
    const colors = getThemeColors();
    const currency = opts.currency || 'USD';
    const mode = opts.mode || 'pnl'; // 'pnl' | 'count' | 'winrate'

    if (!items || items.length === 0) {
      drawEmpty(ctx, width, height, opts.emptyText || 'Belum ada data', colors);
      canvas.onmousemove = null;
      canvas.onmouseleave = null;
      return;
    }

    const pad = { top: 24, right: 16, bottom: 40, left: mode === 'pnl' ? 62 : 40 };
    const cw = width - pad.left - pad.right;
    const ch = height - pad.top - pad.bottom;

    const vals = items.map((d) => Number(d.value) || 0);
    let maxV = Math.max(...vals, 0);
    let minV = mode === 'pnl' ? Math.min(...vals, 0) : 0;
    if (mode === 'winrate') {
      minV = 0;
      maxV = 100;
    } else if (maxV === minV) {
      maxV = minV + 10;
    }
    const span = maxV - minV;
    const padTop = mode === 'winrate' ? 0 : span * 0.14;
    const padBot = mode === 'pnl' && minV < 0 ? span * 0.14 : 0;
    maxV += padTop;
    minV -= padBot;

    const yOf = (v) => pad.top + ((maxV - v) / (maxV - minV)) * ch;
    const zeroY = yOf(0);
    const slotW = cw / items.length;
    const barW = Math.min(54, Math.max(12, slotW * 0.62));

    const draw = (hoverIdx = -1) => {
      ctx.clearRect(0, 0, width, height);

      // Gridlines
      const ticks = 4;
      ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let t = 0; t <= ticks; t++) {
        const val = minV + (t / ticks) * (maxV - minV);
        const y = yOf(val);
        ctx.strokeStyle = colors.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.stroke();

        ctx.fillStyle = colors.textMuted;
        let lbl = String(Math.round(val));
        if (mode === 'pnl') lbl = formatShortMoney(val, currency);
        else if (mode === 'winrate') lbl = `${Math.round(val)}%`;
        ctx.fillText(lbl, pad.left - 7, y);
      }

      // Zero baseline stronger
      ctx.strokeStyle = colors.textMuted;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, zeroY);
      ctx.lineTo(width - pad.right, zeroY);
      ctx.stroke();

      // Bars
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const v = Number(item.value) || 0;
        const cx = pad.left + i * slotW + slotW / 2;
        const x = cx - barW / 2;
        const yVal = yOf(v);
        const yTop = Math.min(yVal, zeroY);
        const barH = Math.max(v === 0 ? 1 : 2, Math.abs(zeroY - yVal));

        let fill = item.color || colors.accent;
        if (!item.color && mode === 'pnl') {
          fill = v > 0 ? colors.win : (v < 0 ? colors.loss : colors.be);
        }

        ctx.save();
        if (hoverIdx >= 0 && hoverIdx !== i) ctx.globalAlpha = 0.5;
        ctx.fillStyle = fill;
        const r = Math.min(5, barW / 2, barH / 2);
        ctx.beginPath();
        if (v >= 0) {
          ctx.moveTo(x, zeroY);
          ctx.lineTo(x, yTop + r);
          ctx.quadraticCurveTo(x, yTop, x + r, yTop);
          ctx.lineTo(x + barW - r, yTop);
          ctx.quadraticCurveTo(x + barW, yTop, x + barW, yTop + r);
          ctx.lineTo(x + barW, zeroY);
        } else {
          ctx.moveTo(x, zeroY);
          ctx.lineTo(x, yTop + barH - r);
          ctx.quadraticCurveTo(x, yTop + barH, x + r, yTop + barH);
          ctx.lineTo(x + barW - r, yTop + barH);
          ctx.quadraticCurveTo(x + barW, yTop + barH, x + barW, yTop + barH - r);
          ctx.lineTo(x + barW, zeroY);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Value label above/below bar
        if (items.length <= 10 || hoverIdx === i) {
          ctx.fillStyle = colors.text;
          ctx.font = '700 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
          ctx.textAlign = 'center';
          let vl = String(v);
          if (mode === 'pnl') vl = formatShortMoney(v, currency);
          else if (mode === 'winrate') vl = `${v.toFixed(0)}%`;
          if (v >= 0) {
            ctx.textBaseline = 'bottom';
            ctx.fillText(vl, cx, yTop - 4);
          } else {
            ctx.textBaseline = 'top';
            ctx.fillText(vl, cx, yTop + barH + 4);
          }
        }

        // X axis label
        ctx.fillStyle = hoverIdx === i ? colors.text : colors.textSecondary;
        ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const maxChars = Math.max(5, Math.floor(slotW / 6.2));
        const label = item.label.length > maxChars ? `${item.label.slice(0, maxChars - 1)}…` : item.label;
        ctx.fillText(label, cx, height - pad.bottom + 10);
      }
    };

    draw(-1);

    canvas.onmousemove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const idx = Math.floor((mx - pad.left) / slotW);
      if (idx >= 0 && idx < items.length) {
        draw(idx);
        const it = items[idx];
        let valStr = String(it.value);
        if (mode === 'pnl') valStr = M.formatMoney(it.value, currency, true);
        else if (mode === 'winrate') valStr = `${Number(it.value).toFixed(1)}%`;
        const extraRows = (it.meta || []).map(
          (m) => `<div class="chart-tooltip-row"><span>${escapeHtml(m[0])}</span><strong class="num">${escapeHtml(m[1])}</strong></div>`
        ).join('');
        showTooltip(
          `<div class="chart-tooltip-title">${escapeHtml(it.fullLabel || it.label)}</div>` +
          `<div class="chart-tooltip-row"><span>${escapeHtml(opts.valueLabel || 'Nilai')}</span><strong class="num">${valStr}</strong></div>` +
          extraRows,
          e.clientX,
          e.clientY
        );
      } else {
        draw(-1);
        hideTooltip();
      }
    };
    canvas.onmouseleave = () => {
      draw(-1);
      hideTooltip();
    };
  }

  /**
   * 3. Donut Chart sederhana (Win/Loss/BE atau Disiplin)
   */
  function renderDonutChart(canvas, segments, opts = {}) {
    if (!canvas) return;
    const { ctx, width, height } = prepareCanvas(canvas);
    const colors = getThemeColors();
    const total = (segments || []).reduce((s, x) => s + Math.max(0, Number(x.value) || 0), 0);

    if (total <= 0) {
      drawEmpty(ctx, width, height, opts.emptyText || 'Belum ada data', colors);
      return;
    }

    const cx = width / 2;
    const cy = height / 2;
    const outerR = Math.min(width, height) * 0.4;
    const innerR = outerR * 0.62;
    let angle = -Math.PI / 2;

    for (const seg of segments) {
      const v = Math.max(0, Number(seg.value) || 0);
      if (v === 0) continue;
      const slice = (v / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, angle, angle + slice);
      ctx.arc(cx, cy, innerR, angle + slice, angle, true);
      ctx.closePath();
      ctx.fillStyle = seg.color || colors.accent;
      ctx.fill();
      angle += slice;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colors.text;
    ctx.font = '800 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(opts.centerTitle || `${total}`, cx, cy - 7);
    ctx.fillStyle = colors.textMuted;
    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillText(opts.centerSubtitle || 'Transaksi', cx, cy + 12);
  }

  /**
   * 4. Interactive Calendar Heatmap Bulanan
   */
  function renderCalendarHeatmap(container, dailyMap, year, month, opts = {}) {
    if (!container) return;
    const currency = opts.currency || 'USD';
    const onSelectDay = opts.onSelectDay;
    const onChangeMonth = opts.onChangeMonth;
    const todayParts = M.getZonedParts(new Date(), opts.timezone || 'Asia/Jakarta');
    const todayKey = todayParts ? todayParts.dateKey : '';

    // Hitung max abs PnL di bulan ini untuk skala intensitas warna
    const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    let maxAbs = 0;
    let monthTotal = 0;
    let monthTrades = 0;
    let winDays = 0;
    let lossDays = 0;

    for (const [k, v] of Object.entries(dailyMap || {})) {
      if (k.startsWith(prefix)) {
        maxAbs = Math.max(maxAbs, Math.abs(v.pnl));
        monthTotal += v.pnl;
        monthTrades += v.trades;
        if (v.pnl > M.BE_EPSILON) winDays++;
        else if (v.pnl < -M.BE_EPSILON) lossDays++;
      }
    }

    const firstDay = new Date(Date.UTC(year, month, 1));
    // Mulai Senin (0=Sen ... 6=Min)
    const startOffset = (firstDay.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    const weekdays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const totalColor = monthTotal > 0 ? 'var(--win)' : (monthTotal < 0 ? 'var(--loss)' : 'var(--text-secondary)');

    let cells = '';
    for (let i = 0; i < startOffset; i++) {
      cells += `<div class="heatmap-cell empty"></div>`;
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const info = dailyMap && dailyMap[dateKey];
      let bgStyle = '';
      let pnlHtml = '';
      let cntHtml = '';
      let titleAttr = `${dateKey}: Tidak ada transaksi`;

      if (info && info.trades > 0) {
        const intensity = maxAbs > 0 ? Math.min(1, 0.22 + (Math.abs(info.pnl) / maxAbs) * 0.58) : 0.3;
        if (info.pnl > M.BE_EPSILON) {
          bgStyle = `background: rgba(16, 185, 129, ${(intensity * 0.55).toFixed(2)}); border-color: rgba(16, 185, 129, ${(intensity * 0.85).toFixed(2)});`;
          pnlHtml = `<div class="heatmap-pnl text-win">${formatShortMoney(info.pnl, currency)}</div>`;
        } else if (info.pnl < -M.BE_EPSILON) {
          bgStyle = `background: rgba(244, 63, 94, ${(intensity * 0.55).toFixed(2)}); border-color: rgba(244, 63, 94, ${(intensity * 0.85).toFixed(2)});`;
          pnlHtml = `<div class="heatmap-pnl text-loss">${formatShortMoney(info.pnl, currency)}</div>`;
        } else {
          bgStyle = `background: rgba(245, 158, 11, 0.2); border-color: rgba(245, 158, 11, 0.45);`;
          pnlHtml = `<div class="heatmap-pnl text-be">BE</div>`;
        }
        cntHtml = `<div class="heatmap-cnt">${info.trades} tr</div>`;
        titleAttr = `${dateKey} · ${info.trades} trade (${info.wins}W/${info.losses}L) · ${M.formatMoney(info.pnl, currency, true)}`;
      }

      const todayCls = dateKey === todayKey ? ' today' : '';
      cells += `<div class="heatmap-cell${todayCls}" data-date="${dateKey}" style="${bgStyle}" title="${escapeHtml(titleAttr)}">
        <div class="heatmap-day">${d}</div>
        ${pnlHtml}
        ${cntHtml}
      </div>`;
    }

    container.innerHTML = `
      <div class="heatmap-header">
        <div>
          <div class="num" style="font-weight:800;font-size:14px;color:${totalColor}">${M.formatMoney(monthTotal, currency, true)}</div>
          <div style="font-size:11px;color:var(--text-muted)">${monthTrades} trade · <span class="text-win">${winDays} hijau</span> · <span class="text-loss">${lossDays} merah</span></div>
        </div>
        <div class="heatmap-nav">
          <button type="button" class="btn btn-sm btn-ghost" data-nav="prev" aria-label="Bulan sebelumnya">◀</button>
          <div class="heatmap-month-label">${C.MONTHS_ID[month]} ${year}</div>
          <button type="button" class="btn btn-sm btn-ghost" data-nav="next" aria-label="Bulan berikutnya">▶</button>
        </div>
      </div>
      <div class="heatmap-weekdays">${weekdays.map((w) => `<div>${w}</div>`).join('')}</div>
      <div class="heatmap-grid">${cells}</div>
    `;

    container.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!onChangeMonth) return;
        const delta = btn.dataset.nav === 'prev' ? -1 : 1;
        let nm = month + delta;
        let ny = year;
        if (nm < 0) { nm = 11; ny--; }
        if (nm > 11) { nm = 0; ny++; }
        onChangeMonth(ny, nm);
      });
    });

    container.querySelectorAll('.heatmap-cell[data-date]').forEach((cell) => {
      cell.addEventListener('click', () => {
        if (onSelectDay) onSelectDay(cell.dataset.date);
      });
    });
  }

  root.JTCharts = {
    renderEquityCurve,
    renderBarChart,
    renderDonutChart,
    renderCalendarHeatmap,
    hideTooltip
  };
})(typeof self !== 'undefined' ? self : this);
