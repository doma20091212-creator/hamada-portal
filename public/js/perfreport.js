/* Comprehensive report for the main manager: what was done, a score out of 100, the period before and the best period */
(function () {
  const t = window.__t, UI = window.UI;
  const esc = UI.esc;
  const $ = (id) => document.getElementById(id);
  let bound = false;

  const day = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
  const span = (p) => (p.from === p.to ? day(p.from) : `${day(p.from)} – ${day(p.to)}`);
  const name = (r, key) => (window.I18N.lang === 'ar' && r[key + '_ar']) || r[key] || '—';
  const ref = (r) => (r.ref_no ? `و-${r.ref_year}-${String(r.ref_no).padStart(4, '0')}` : '—');
  const pct = (v) => (v == null ? '—' : Math.round(v * 100) + '%');
  const hours = (m) => (m == null ? '—' : `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`);
  const mins = (m) => (m == null ? '—' : m < 60 ? `${m} ${t('wr_min')}` : `${hours(m)} ${t('wr_hour')}`);

  function grade(score) {
    if (score == null) return { label: t('pf_no_data'), cls: 'gray' };
    if (score >= 90) return { label: t('pf_excellent'), cls: 'green' };
    if (score >= 75) return { label: t('pf_very_good'), cls: 'green' };
    if (score >= 60) return { label: t('pf_good'), cls: 'gold' };
    if (score >= 50) return { label: t('pf_fair'), cls: 'gold' };
    return { label: t('pf_weak'), cls: 'red' };
  }

  // ▲ / ▼ against the period before. For reply time, lower is better.
  // kind: 'rate' = percentage points, 'low' = minutes where less is better, otherwise a count
  function change(now, before, kind = '') {
    if (now == null || before == null) return '<span class="muted">—</span>';
    const d = kind === 'rate' ? Math.round(now * 100) - Math.round(before * 100) : Math.round((now - before) * 10) / 10;
    if (!d) return '<span class="muted">=</span>';
    const good = kind === 'low' ? d < 0 : d > 0;
    const size = kind === 'rate' ? `${Math.abs(d)}%` : kind === 'low' ? mins(Math.abs(d)) : `${Math.abs(d)}${before ? ` (${d > 0 ? '+' : '−'}${Math.round(Math.abs(d / before) * 100)}%)` : ''}`;
    return `<span class="pf-${good ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${size}</span>`;
  }

  const ROWS = [
    ['pf_score', (p) => p.score, (v) => (v == null ? '—' : `<b>${v}</b> / 100`)],
    ['pf_r_incoming', (p) => p.rates.incoming, pct, 'rate'],
    ['pf_r_replies', (p) => p.rates.replies, pct, 'rate'],
    ['pf_r_inbox', (p) => p.rates.inbox, pct, 'rate'],
    ['pf_r_volume', (p) => p.rates.volume, pct, 'rate'],
    ['pf_r_expiry', (p) => p.rates.expiry, pct, 'rate'],
    ['pf_incoming', (p) => p.incoming, String],
    ['pf_incoming_ok', (p) => p.incoming_ok, String],
    ['pf_uploads', (p) => p.uploads, String],
    ['pf_client_files', (p) => p.client_files, String],
    ['pf_messages', (p) => p.messages, String],
    ['pf_reply_avg', (p) => p.reply_avg_min, mins, 'low'],
    ['pf_active', (p) => p.active_min, mins],
  ];

  function render(d) {
    const now = d.periods[0], before = d.periods[1], best = d.best == null ? null : d.periods[d.best];
    const g = grade(now.score);
    $('pfPrintSub').textContent = `${t('pf_period_' + d.period)}: ${span(now)}`;

    // 1) the score
    const card = (title, p, extra = '') => {
      const gg = grade(p ? p.score : null);
      return `<div class="pf-card"><div class="pf-card-t">${esc(title)}</div><div class="pf-num">${p && p.score != null ? p.score : '—'}</div>
        <span class="tag ${gg.cls}">${esc(gg.label)}</span><div class="muted pf-when">${p ? esc(span(p)) : ''}${extra}</div></div>`;
    };
    $('pfCards').innerHTML = card(t('pf_this_period'), now) + card(t('pf_prev_period'), before)
      + card(t('pf_best_period'), best, best ? '' : `<br>${esc(t('pf_no_best'))}`);
    $('pfParts').innerHTML = `<thead><tr><th>${esc(t('pf_part'))}</th><th>${esc(t('pf_weight'))}</th><th>${esc(t('pf_result'))}</th><th>${esc(t('pf_points'))}</th></tr></thead><tbody>${
      Object.entries(d.weights).map(([k, w]) => {
        const r = now.rates[k];
        return `<tr><td>${esc(t('pf_r_' + k))}<div class="cell-sub">${esc(t('pf_h_' + k))}</div></td><td>${w}</td><td>${pct(r)}</td><td>${r == null ? `<span class="muted">${esc(t('pf_skipped'))}</span>` : (Math.round(r * w * 10) / 10)}</td></tr>`;
      }).join('')}</tbody>`;
    $('pfGrade').innerHTML = `${esc(t('pf_grade'))}: <span class="tag ${g.cls}">${esc(g.label)}</span> — ${now.score == null ? esc(t('pf_no_data')) : `<b>${now.score}</b> / 100`}`;

    // 2) comparison
    $('pfCompare').innerHTML = `<thead><tr><th>${esc(t('pf_measure'))}</th><th>${esc(t('pf_this_period'))}<div class="cell-sub">${esc(span(now))}</div></th>
      <th>${esc(t('pf_prev_period'))}<div class="cell-sub">${esc(span(before))}</div></th><th>${esc(t('pf_change'))}</th>
      <th>${esc(t('pf_best_period'))}<div class="cell-sub">${best ? esc(span(best)) : '—'}</div></th></tr></thead><tbody>${
      ROWS.map(([k, get, fmt, kind]) => {
        const a = get(now), b = get(before), c = best ? get(best) : null;
        return `<tr><td>${esc(t(k))}</td><td>${fmt(a)}</td><td>${fmt(b)}</td><td>${change(a, b, kind)}</td><td>${best ? fmt(c) : '—'}</td></tr>`;
      }).join('')}</tbody>`;

    // 3) trend of the last 13 periods
    const max = 100;
    $('pfTrend').innerHTML = d.periods.slice().reverse().map((p, i, all) => {
      const h = p.score == null ? 0 : Math.max(2, (p.score / max) * 100);
      const cls = i === all.length - 1 ? 'cur' : d.periods[d.best] === p ? 'best' : '';
      return `<div class="pf-bar ${cls}" title="${esc(span(p))}: ${p.score ?? '—'}"><span style="height:${h}%"></span><b>${p.score ?? '—'}</b><i>${esc(day(p.to).slice(0, 5))}</i></div>`;
    }).join('');

    // 4) staff
    const sw = Object.keys(d.staff_weights);
    $('pfStaffEmpty').hidden = d.staff.length > 0;
    $('pfStaff').innerHTML = !d.staff.length ? '' : `<thead><tr><th>${esc(t('employee'))}</th><th>${esc(t('pf_score'))}</th><th>${esc(t('pf_prev_period'))}</th><th>${esc(t('pf_change'))}</th>
      <th>${esc(t('pf_incoming'))}</th><th>${esc(t('pf_r_incoming'))}</th><th>${esc(t('pf_uploads'))}</th><th>${esc(t('pf_replied'))}</th><th>${esc(t('pf_reply_avg'))}</th><th>${esc(t('pf_active'))}</th></tr></thead><tbody>${
      d.staff.slice().sort((a, b) => (b.now.score ?? -1) - (a.now.score ?? -1)).map((s) => {
        const gg = grade(s.now.score);
        return `<tr><td><b>${esc(name(s, 'name'))}</b></td><td>${s.now.score == null ? '—' : `<b>${s.now.score}</b> <span class="tag ${gg.cls}">${esc(gg.label)}</span>`}</td>
          <td>${s.before.score ?? '—'}</td><td>${change(s.now.score, s.before.score)}</td><td>${s.now.incoming}</td><td>${pct(s.now.rates.incoming)}</td>
          <td>${s.now.uploads}</td><td>${s.now.replied}</td><td>${mins(s.now.reply_avg_min)}</td><td>${mins(s.now.active_min)}</td></tr>`;
      }).join('')}</tbody>`;
    $('pfStaffNote').textContent = t('pf_staff_note', { parts: sw.map((k) => t('pf_r_' + k)).join('، ') });

    // 5) what was done
    $('pfDoneEmpty').hidden = d.incoming.length > 0;
    $('pfDone').innerHTML = !d.incoming.length ? '' : `<thead><tr><th>${esc(t('incoming_no'))}</th><th>${esc(t('received_date'))}</th><th>${esc(t('taxpayer_name'))}</th><th>${esc(t('incoming_subject'))}</th><th>${esc(t('recorded_by'))}</th><th>${esc(t('pf_docs'))}</th></tr></thead><tbody>${
      d.incoming.map((r) => `<tr><td>${esc(ref(r))}</td><td>${esc(day(r.received_date))}</td><td>${esc(r.taxpayer_name)}</td><td>${esc(r.subject)}</td><td>${esc(name(r, 'by_name'))}</td>
        <td>${r.docs ? `<span class="tag green">✓ ${r.docs}</span>` : `<span class="tag red">${esc(t('pf_no_docs'))}</span>`}</td></tr>`).join('')}</tbody>`;

    // 6) waiting now
    const w = d.waiting;
    const block = (id, title, rows, head, line) => {
      $(id).innerHTML = `<h3>${esc(title)} <span class="tag ${rows.length ? 'red' : 'green'}">${rows.length}</span></h3>${
        rows.length ? `<table class="tbl"><thead><tr>${head.map((h) => `<th>${esc(t(h))}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 50).map(line).join('')}</tbody></table>${rows.length > 50 ? `<p class="muted">${esc(t('pf_more', { n: rows.length - 50 }))}</p>` : ''}`
          : `<p class="muted">${esc(t('pf_nothing'))}</p>`}`;
    };
    block('pfWaitIncoming', t('pf_w_incoming'), w.no_docs, ['incoming_no', 'received_date', 'taxpayer_name', 'incoming_subject', 'pf_days'],
      (r) => `<tr><td>${esc(ref(r))}</td><td>${esc(day(r.received_date))}</td><td>${esc(r.taxpayer_name)}</td><td>${esc(r.subject)}</td><td>${r.days > 2 ? `<b class="pf-down">${r.days}</b>` : r.days}</td></tr>`);
    block('pfWaitInbox', t('pf_w_inbox'), w.inbox, ['taxpayer_name', 'pf_file', 'received_date'],
      (r) => `<tr><td>${esc(name(r, 'client_name'))}</td><td>${esc(r.name)}</td><td>${esc(day(r.day))}</td></tr>`);
    block('pfWaitMsgs', t('pf_w_messages'), w.unanswered, ['taxpayer_name', 'pf_message', 'received_date'],
      (r) => `<tr><td>${esc(name(r, 'client_name'))}</td><td>${esc(r.message)}</td><td>${esc(day(r.day))} ${esc(r.time)}</td></tr>`);
    block('pfWaitExp', t('pf_w_expiry'), w.expiring || [], ['taxpayer_name', 'exp_doc', 'exp_date', 'status'],
      (r) => `<tr><td>${esc(name(r, 'client_name'))}</td><td>${esc(r.doc_name)}</td><td>${esc(day(r.expires_on))}</td><td>${r.days_left < 0 ? `<span class="tag red">${esc(t('pf_expired', { n: -r.days_left }))}</span>` : `<span class="tag gold">${esc(t('pf_days_left', { n: r.days_left }))}</span>`}</td></tr>`);
    $('pfBody').hidden = false;
  }

  async function load() {
    const q = new URLSearchParams({ period: $('pfPeriod').value, end: $('pfEnd').value });
    $('pfBody').hidden = true;
    try { render(await UI.api('/admin/performance?' + q)); } catch (e) { UI.errToast(e); }
  }

  function show() {
    if (!bound) {
      bound = true;
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
      const y = new Date(today + 'T00:00:00Z'); y.setUTCDate(y.getUTCDate() - 1);
      $('pfEnd').value = y.toISOString().slice(0, 10); $('pfEnd').max = today;
      $('pfPeriod').innerHTML = ['day', 'week', 'month'].map((p) => `<option value="${p}">${esc(t('pf_period_' + p))}</option>`).join('');
      $('pfFilter').onsubmit = (e) => { e.preventDefault(); load(); };
      $('pfPrint').onclick = () => window.print();
    }
    load();
  }

  window.PerfReport = { show };
})();
