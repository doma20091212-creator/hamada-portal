/* Daily work report: what each employee uploaded and how many minutes it took */
(function () {
  const t = window.__t, UI = window.UI;
  const esc = UI.esc;
  const $ = (id) => document.getElementById(id);
  const LONG = 30 * 60; // a document over 30 minutes is marked and left out of the average

  let data = { rows: [], activity: [], staff: [], all: false };
  let bound = false;

  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const day = (iso) => iso.split('-').reverse().join('/');
  const name = (r, key) => (window.I18N.lang === 'ar' && r[key + '_ar']) || r[key] || '—';
  const number = (letter, year, no) => (no ? `${letter}-${year}-${String(no).padStart(4, '0')}` : '');
  const refOf = (f) => (f.kind === 'incoming' ? f.entries.map((e) => number('و', e.ref_year, e.ref_no) + (e.last_item > 1 && e.item_no ? ` / ${e.item_no}` : '')).join('، ')
    : f.kind === 'completion' ? number('ك', f.ref_year, f.ref_no) : '') || '—';
  const size = (n) => { n = Number(n); return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B'; };

  // Seconds of one document; null when it was uploaded before timing started.
  const secs = (f) => (f.upload_sec == null ? null : Number(f.upload_sec) + Number(f.prep_sec || 0));
  const min = (s) => (s == null ? '—' : (s / 60).toFixed(1));
  // 74 minutes -> "74 د (1:14 س)"
  function total(s) {
    const m = Math.round(s / 60);
    return m < 60 ? `${m} ${t('wr_min')}` : `${m} ${t('wr_min')} (${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} ${t('wr_hour')})`;
  }

  // One summary line per employee and day.
  function summary() {
    const lines = new Map();
    const line = (id, d, who) => {
      const key = `${d}|${id}`;
      if (!lines.has(key)) lines.set(key, { id, day: d, who, docs: 0, incoming: 0, completion: 0, first: '', last: '', sec: 0, timed: 0, long: 0, untimed: 0, seen: '', lastSeen: '' });
      return lines.get(key);
    };
    for (const a of data.activity) Object.assign(line(a.user_id, a.day, name(a, 'name')), { seen: a.first_seen, lastSeen: a.last_seen });
    for (const f of data.rows) {
      const l = line(f.sender_id, f.day, name(f, 'sender_name'));
      l.docs++;
      if (f.kind === 'incoming' || f.kind === 'completion') l[f.kind]++;
      if (!l.first) l.first = f.time;
      l.last = f.time;
      const s = secs(f);
      if (s == null) l.untimed++;
      else { l.sec += s; if (s > LONG) l.long++; else l.timed++; }
    }
    return [...lines.values()].map((l) => {
      const counted = data.rows.filter((f) => f.sender_id === l.id && f.day === l.day && secs(f) != null && secs(f) <= LONG);
      l.avg = counted.length ? counted.reduce((n, f) => n + secs(f), 0) / counted.length : null;
      return l;
    }).sort((a, b) => a.day.localeCompare(b.day) || b.docs - a.docs || a.who.localeCompare(b.who));
  }

  const manyDays = () => $('wrFrom').value !== $('wrTo').value;

  function sumHeads() {
    return [...(manyDays() ? ['wr_day'] : []), 'employee', 'wr_first_seen', 'wr_last_seen', 'wr_docs', 'kind_incoming', 'kind_completion', 'wr_first_up', 'wr_last_up', 'wr_total_min', 'wr_avg_min', 'wr_long', 'wr_no_time'];
  }
  function sumCells(l) {
    return [...(manyDays() ? [day(l.day)] : []), l.who, l.seen || '—', l.lastSeen || '—', l.docs, l.incoming, l.completion, l.first || '—', l.last || '—',
      l.sec ? total(l.sec) : '—', l.avg == null ? '—' : `${(l.avg / 60).toFixed(1)} ${t('wr_min')}`, l.long || '—', l.untimed || '—'];
  }
  function sumTotal(lines) {
    const sec = lines.reduce((n, l) => n + l.sec, 0);
    const counted = data.rows.filter((f) => secs(f) != null && secs(f) <= LONG);
    const avg = counted.length ? counted.reduce((n, f) => n + secs(f), 0) / counted.length : null;
    const n = (k) => lines.reduce((x, l) => x + l[k], 0);
    return [...(manyDays() ? [''] : []), t('total'), '', '', n('docs'), n('incoming'), n('completion'), '', '', sec ? total(sec) : '—', avg == null ? '—' : `${(avg / 60).toFixed(1)} ${t('wr_min')}`, n('long') || '—', n('untimed') || '—'];
  }

  const detailHeads = () => ['upload_time', ...(manyDays() ? ['wr_day'] : []), 'employee', 'up_kind', 'ref_no', 'taxpayer_name', 'file_name', 'save_place', 'file_size', 'wr_prep', 'wr_upload', 'wr_doc_min'];
  const place = (f) => (f.inbox ? t('inbox') : f.folder_path || t('main_folder'));
  const detailCells = (f) => [f.time, ...(manyDays() ? [day(f.day)] : []), name(f, 'sender_name'), t('kind_' + f.kind), refOf(f), name(f, 'client_name'), f.name, place(f), size(f.size),
    f.upload_sec == null ? '—' : min(Number(f.prep_sec || 0)), min(f.upload_sec == null ? null : Number(f.upload_sec)), min(secs(f))];

  function render() {
    const lines = summary();
    const heads = sumHeads();
    $('wrSumCard').hidden = !lines.length;
    $('wrSum').innerHTML = !lines.length ? '' : `<thead><tr>${heads.map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead>
      <tbody>${lines.map((l) => `<tr>${sumCells(l).map((v, i) => `<td class="${heads[i] === 'wr_total_min' || heads[i] === 'wr_avg_min' ? 'wr-min' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}
      ${lines.length > 1 ? `<tr class="wr-sum-total">${sumTotal(lines).map((v) => `<th>${esc(v)}</th>`).join('')}</tr>` : ''}</tbody>`;

    const dh = detailHeads();
    const timed = data.rows.filter((f) => secs(f) != null);
    const allSec = timed.reduce((n, f) => n + secs(f), 0);
    $('wrCount').textContent = `${t('wr_docs')}: ${data.rows.length}` + (timed.length ? ` — ${t('wr_total_min')}: ${total(allSec)}` : '') + (data.all ? '' : ` — ${t('wr_only_me')}`);
    $('wrEmpty').hidden = data.rows.length > 0 || lines.length > 0;
    $('wrEmpty').textContent = t('wr_empty');
    const minCol = (k) => ['wr_prep', 'wr_upload', 'wr_doc_min'].includes(k);
    $('wrTbl').innerHTML = !data.rows.length ? '' : `<thead><tr>${dh.map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead>
      <tbody>${data.rows.map((f) => {
        const long = secs(f) != null && secs(f) > LONG;
        return `<tr class="${long ? 'wr-long' : ''}" ${long ? `title="${esc(t('wr_long_hint'))}"` : ''}>${detailCells(f).map((v, i) => `<td class="${minCol(dh[i]) ? 'wr-min' : ''}" ${dh[i] === 'upload_time' || dh[i] === 'file_size' ? 'dir="ltr"' : ''}>${dh[i] === 'wr_doc_min' && long ? '⚠ ' : ''}${esc(v)}</td>`).join('')}</tr>`;
      }).join('')}
      <tr class="wr-sum-total"><th colspan="${dh.length - 1}">${esc(t('total'))}</th><th class="wr-min">${timed.length ? esc(total(allSec)) : '—'}</th></tr></tbody>`;
  }

  function subtitle() {
    const from = $('wrFrom').value, to = $('wrTo').value;
    const who = $('wrStaff').value ? $('wrStaff').selectedOptions[0].textContent : '';
    return [from === to ? day(from) : `${t('date_from')}: ${day(from)} — ${t('date_to')}: ${day(to)}`, who && `${t('employee')}: ${who}`, `${t('wr_docs')}: ${data.rows.length}`].filter(Boolean).join(' — ');
  }

  async function load() {
    const filter = { from: $('wrFrom').value, to: $('wrTo').value, staff: $('wrStaff').value };
    if (!filter.from || !filter.to) return;
    if (filter.from > filter.to) return UI.toast(t('err_date_range'), 'err');
    try {
      data = await UI.api('/admin/work-report?' + new URLSearchParams(filter));
      const keep = $('wrStaff').value;
      $('wrStaffField').hidden = !data.all;
      $('wrStaff').innerHTML = `<option value="">${esc(t('all'))}</option>` + data.staff.map((s) => `<option value="${s.id}">${esc(name(s, 'name'))}</option>`).join('');
      $('wrStaff').value = keep;
      $('wrPrintSub').textContent = subtitle();
      render();
    } catch (e) { UI.errToast(e); }
  }

  // The Excel library loads only when it is needed.
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      s.onload = ok; s.onerror = fail;
      document.head.append(s);
    });
  }

  async function excel() {
    try { await loadXlsx(); } catch (e) { return UI.toast(t('wr_excel_fail'), 'err'); }
    const lines = summary();
    const sheet = (rows) => { const ws = window.XLSX.utils.aoa_to_sheet(rows); ws['!views'] = [{ rightToLeft: window.I18N.lang === 'ar' }]; return ws; };
    const wb = window.XLSX.utils.book_new();
    const sumRows = [[t('work_report')], [subtitle()], [], sumHeads().map(t), ...lines.map(sumCells), ...(lines.length > 1 ? [sumTotal(lines)] : [])];
    const timed = data.rows.filter((f) => secs(f) != null);
    const num = (v) => (v === '—' ? '' : Number(v));
    const detail = [detailHeads().map(t), ...data.rows.map((f) => { const c = detailCells(f); return [...c.slice(0, -3), ...c.slice(-3).map(num)]; }),
      [t('total'), ...Array(detailHeads().length - 2).fill(''), Number((timed.reduce((n, f) => n + secs(f), 0) / 60).toFixed(1))]];
    window.XLSX.utils.book_append_sheet(wb, sheet(sumRows), t('staff_summary').slice(0, 31));
    window.XLSX.utils.book_append_sheet(wb, sheet(detail), t('wr_details').slice(0, 31));
    const from = $('wrFrom').value, to = $('wrTo').value;
    window.XLSX.writeFile(wb, `${t('work_report')} ${from === to ? from : from + ' - ' + to}.xlsx`);
  }

  function show() {
    if (!bound) {
      bound = true;
      $('wrFrom').value = $('wrTo').value = today();
      $('wrFilter').onsubmit = (e) => { e.preventDefault(); load(); };
      $('wrToday').onclick = () => { $('wrFrom').value = $('wrTo').value = today(); load(); };
      $('wrPrint').onclick = () => window.print();
      $('wrExcel').onclick = excel;
    }
    load();
  }

  window.WorkReport = { show };
})();
