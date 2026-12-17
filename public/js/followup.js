/* Follow-up pages: today, missing documents, expiry dates */
(function () {
  const t = window.__t, UI = window.UI, Kit = window.RegisterKit;
  const esc = UI.esc;
  const $ = (id) => document.getElementById(id);
  const SOON_DAYS = 30;
  const MAX_ROWS = 8;
  let clients = [];
  let canEdit = false;

  const name = (r) => (window.I18N.lang === 'ar' && r.client_name_ar) || r.client_name;
  const groupName = (r) => r.group_name || t('client_group_base');
  const chosen = (select) => (select.selectedOptions[0] || {}).textContent;
  const prepare = (list, allowed) => { clients = list; canEdit = allowed; Kit.use(list); };
  const options = (select, pairs, fallback = '') => {
    const keep = select.options.length ? select.value : fallback;
    select.innerHTML = pairs.map(([v, k]) => `<option value="${v}">${esc(k)}</option>`).join('');
    select.value = keep;
  };

  function expiryTag(days) {
    if (days < 0) return `<span class="tag red">${esc(t('exp_expired_since', { n: -days }))}</span>`;
    if (days === 0) return `<span class="tag red">${esc(t('exp_today'))}</span>`;
    return `<span class="tag ${days <= SOON_DAYS ? 'gold' : 'green'}">${esc(t('exp_left', { n: days }))}</span>`;
  }

  /* ---------------------------------- today ---------------------------------- */
  function setBadge(n) {
    const b = $('expiryBadge');
    b.hidden = !n;
    b.textContent = n;
  }

  async function today(list) {
    prepare(list, canEdit);
    try {
      const d = await UI.api('/admin/today');
      setBadge(d.expiring.length);
      const card = (title, rows, tab, line, alert) => `<div class="card today-card"><div class="today-head"><h2>${esc(t(title))}</h2><span class="tag ${!rows.length ? 'green' : alert ? 'red' : 'gold'}">${rows.length}</span></div>
        ${rows.length ? `<ul>${rows.slice(0, MAX_ROWS).map((r) => `<li>${line(r)}</li>`).join('')}</ul>` : `<p class="muted">${esc(t('today_none'))}</p>`}
        <button type="button" class="btn ghost sm" data-go="${tab}">${esc(t('today_open'))}${rows.length > MAX_ROWS ? ` (${rows.length})` : ''}</button></div>`;
      $('todayCards').innerHTML =
        card('today_expiring', d.expiring, 'expiry', (r) => `<b>${esc(name(r))}</b> ${expiryTag(r.days_left)}<div class="cell-sub">${esc(r.doc_name)} — ${Kit.day(r.expires_on)}</div>`, true)
        + card('today_incoming', d.incoming, 'incoming', (r) => `<b>${esc(r.taxpayer_name)}</b><div class="cell-sub">${esc(r.subject)} — ${Kit.day(r.received_date)}</div>`, true)
        + card('today_inbox', d.inbox, 'inbox', (r) => `<b>${esc(name(r))}</b><div class="cell-sub"><bdi>${esc(r.name)}</bdi> — ${Kit.day(r.day)}</div>`)
        + card('today_uploads', d.uploads, 'uploads', (r) => `<b>${esc(name(r))}</b><div class="cell-sub"><bdi>${esc(r.name)}</bdi><br>${UI.icon('folder')} <bdi>${esc(r.folder_path || t('main_folder'))}</bdi></div>`);
      $('todayCards').querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => {
        if (b.dataset.go === 'incoming') window.Incoming.preset = 'no';
        window.AdminNav.go(b.dataset.go);
      }));
    } catch (e) { UI.errToast(e); }
  }

  /* ----------------------------- missing documents ---------------------------- */
  let missBound = false;

  async function loadMissing() {
    const filter = { year: $('missYear').value, group: $('missGroup').value, name: $('missName').value.trim() };
    let d;
    try { d = await UI.api('/admin/missing-docs?' + new URLSearchParams(filter)); } catch (e) { return UI.errToast(e); }
    const only = $('missShow').value === 'missing';
    const rows = only ? d.clients.filter((c) => c.missing) : d.clients;
    const total = d.clients.reduce((s, c) => s + c.missing, 0);

    $('missPrintTitle').textContent = t('missing_report');
    $('missPrintSub').textContent = [
      `${t('miss_year')}: ${filter.year === 'all' ? t('miss_all_years') : filter.year}`,
      filter.group && `${t('central_account')}: ${chosen($('missGroup'))}`,
      filter.name && `${t('taxpayer_name')}: ${filter.name}`,
      `${t('miss_total')}: ${total}`,
    ].filter(Boolean).join(' — ');
    $('missCount').textContent = `${t('taxpayers_count')}: ${d.clients.length} — ${t('miss_incomplete')}: ${d.clients.filter((c) => c.missing).length} — ${t('miss_total')}: ${total}`;

    const groups = new Map();
    for (const c of d.clients) {
      const g = groups.get(groupName(c)) || { clients: 0, incomplete: 0, missing: 0 };
      g.clients++; g.missing += c.missing; if (c.missing) g.incomplete++;
      groups.set(groupName(c), g);
    }
    $('missGroupsCard').hidden = groups.size < 2;
    $('missGroupsTbl').innerHTML = `<thead><tr>${['central_account', 'taxpayers_count', 'miss_incomplete', 'miss_total'].map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead><tbody>${[...groups].sort((a, b) => b[1].missing - a[1].missing).map(([g, v]) => `<tr><td>${esc(g)}</td><td>${v.clients}</td><td>${v.incomplete}</td><td>${v.missing ? `<span class="tag red">${v.missing}</span>` : `<span class="tag green">0</span>`}</td></tr>`).join('')}</tbody>`;

    $('missEmpty').hidden = rows.length > 0 && d.docs.length > 0;
    $('missEmpty').textContent = t(d.docs.length ? 'miss_none' : 'miss_no_docs');
    const cell = (c, doc) => {
      const v = c.docs[doc.key];
      if (v === 'na') return '<span class="muted">—</span>';
      if (v === 'exempt') return canEdit ? `<button type="button" class="tag gray" data-exempt="0" data-client="${c.id}" data-key="${esc(doc.key)}" title="${esc(t('miss_restore'))}">${esc(t('miss_exempt'))}</button>` : `<span class="tag gray">${esc(t('miss_exempt'))}</span>`;
      if (v > 0) return `<span class="tag green">✓ ${v}</span>`;
      return canEdit ? `<button type="button" class="tag red" data-exempt="1" data-client="${c.id}" data-key="${esc(doc.key)}" title="${esc(t('miss_mark_exempt'))}">${esc(t('miss_missing'))}</button>` : `<span class="tag red">${esc(t('miss_missing'))}</span>`;
    };
    // صف لكل سنة: المستندات الثابتة مرة واحدة للممول، وعمود «السنوات» وجنبه مستندات السنة
    const base = (x) => (x.year ? x.key.split('|').filter((p) => p !== String(x.year)).join('|') : x.key);
    const legal = d.docs.filter((x) => !x.year);
    const cols = []; const colOf = new Map();
    for (const x of d.docs.filter((x) => x.year)) { const b = base(x); if (!colOf.has(b)) { colOf.set(b, cols.length); cols.push(x.label); } }
    const years = [...new Set(d.docs.filter((x) => x.year).map((x) => x.year))];
    const at = new Map(d.docs.filter((x) => x.year).map((x) => [`${x.year}|${base(x)}`, x]));
    const yearMissing = (c, y) => [...colOf.keys()].reduce((s, b) => { const x = at.get(`${y}|${b}`); return s + (x && c.docs[x.key] === 0 ? 1 : 0); }, 0);
    const yearRows = (c) => {
      let ys = years.filter((y) => [...colOf.keys()].some((b) => { const x = at.get(`${y}|${b}`); return x && c.docs[x.key] !== 'na'; }));
      if (only) { const m = ys.filter((y) => yearMissing(c, y)); ys = m.length ? m : ys.slice(0, 1); }
      return ys.length ? ys : [null];
    };
    const clientRows = (c) => {
      const ys = yearRows(c), span = ys.length > 1 ? ` rowspan="${ys.length}"` : '';
      return ys.map((y, i) => `<tr${i === 0 ? ' class="miss-first"' : ''}>${i === 0 ? `<td${span}>${esc(groupName(c))}</td><td${span}><b>${esc(name(c))}</b></td>${legal.map((x) => `<td${span}>${cell(c, x)}</td>`).join('')}` : ''}`
        + `<td class="miss-year"><b>${y === null ? '—' : y}</b></td>${[...colOf.keys()].map((b) => { const x = y === null ? null : at.get(`${y}|${b}`); return `<td>${x ? cell(c, x) : '<span class="muted">—</span>'}</td>`; }).join('')}`
        + `${cols.length ? `<td>${y === null ? '—' : (yearMissing(c, y) ? `<span class="tag red">${yearMissing(c, y)}</span>` : '0')}</td>` : ''}${i === 0 ? `<td${span}><b>${c.missing}</b></td>` : ''}</tr>`).join('');
    };
    $('missTbl').innerHTML = !rows.length || !d.docs.length ? '' : `<thead><tr><th class="miss-grp">${esc(t('central_account'))}</th><th class="miss-name">${esc(t('taxpayer_name'))}</th>${legal.map((x) => `<th>${esc(x.label)}</th>`).join('')}<th class="miss-year">${esc(t('miss_years'))}</th>${cols.map((l) => `<th>${esc(l)}</th>`).join('')}${cols.length ? `<th>${esc(t('miss_year_count'))}</th>` : ''}<th>${esc(t('miss_total'))}</th></tr></thead>${rows.map((c) => `<tbody class="miss-client">${clientRows(c)}</tbody>`).join('')}`;
    $('missTbl').querySelectorAll('[data-exempt]').forEach((b) => (b.onclick = async () => {
      const exempt = b.dataset.exempt === '1';
      if (exempt && !(await UI.confirmBox(t('miss_exempt_confirm'), false))) return;
      try {
        await UI.api('/admin/missing-docs/exempt', { method: 'PUT', body: { client_id: +b.dataset.client, key: b.dataset.key, exempt } });
        await loadMissing();
      } catch (e) { UI.errToast(e); }
    }));
  }

  function missing(list, allowed) {
    prepare(list, allowed);
    Kit.fillGroups($('missGroup'));
    Kit.linkGroup('missGroup', 'missName');
    options($('missShow'), [['', t('all')], ['missing', t('miss_only')]]);
    if (!missBound) {
      missBound = true;
      const year = Number(Kit.today().slice(0, 4));
      const years = [['all', t('miss_all_years')]];
      for (let y = year; y >= 2015; y--) years.push([y, y]);
      // All years by default; the current year's returns are not due yet, so "all" stops at last year.
      options($('missYear'), years, 'all');
      $('missFilter').onsubmit = (e) => { e.preventDefault(); loadMissing(); };
      $('missPrint').onclick = () => window.print();
    }
    loadMissing();
  }

  /* -------------------------------- expiry dates ------------------------------- */
  let expBound = false;
  let expiries = [];

  const clientOptions = (selected) => `<option value="">—</option>${clients.slice().sort((a, b) => Kit.label(a).localeCompare(Kit.label(b))).map((c) => `<option value="${c.id}" ${c.id === selected ? 'selected' : ''}>${esc(Kit.label(c))}</option>`).join('')}`;

  async function loadExpiries() {
    const filter = { group: $('expGroup').value, name: $('expName').value.trim(), state: $('expState').value };
    try { expiries = (await UI.api('/admin/expiries?' + new URLSearchParams(filter))).expiries; } catch (e) { return UI.errToast(e); }
    $('expPrintTitle').textContent = t('expiry_dates');
    $('expPrintSub').textContent = [
      filter.group && `${t('central_account')}: ${chosen($('expGroup'))}`,
      filter.name && `${t('taxpayer_name')}: ${filter.name}`,
      filter.state && chosen($('expState')),
      `${t('entries_count')}: ${expiries.length}`,
    ].filter(Boolean).join(' — ');
    $('expEmpty').hidden = expiries.length > 0;
    $('expEmpty').textContent = t('exp_empty');
    $('expTbl').innerHTML = !expiries.length ? '' : `<thead><tr>${['central_account', 'taxpayer_name', 'exp_doc', 'exp_date', 'status', 'incoming_notes'].map((k) => `<th>${esc(t(k))}</th>`).join('')}<th class="inc-noprint"></th></tr></thead><tbody>${expiries.map((r) => `<tr><td>${esc(groupName(r))}</td><td><b>${esc(name(r))}</b></td><td>${esc(r.doc_name)}</td><td>${Kit.day(r.expires_on)}</td><td>${expiryTag(r.days_left)}</td><td>${esc(r.notes)}</td>
      <td class="inc-noprint">${r.can_edit ? `<div class="row-actions"><button type="button" class="iconbtn" data-edit="${r.id}" title="${esc(t('exp_renew'))}">${UI.icon('pencil')}</button><button type="button" class="iconbtn danger" data-del="${r.id}" title="${esc(t('incoming_delete'))}">${UI.icon('trash')}</button></div>` : ''}</td></tr>`).join('')}</tbody>`;
    $('expTbl').querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => renew(expiries.find((r) => r.id === +b.dataset.edit))));
    $('expTbl').querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!(await UI.confirmBox(t('exp_delete_confirm')))) return;
      try { await UI.api('/admin/expiries/' + b.dataset.del, { method: 'DELETE' }); await reloadExpiries(); } catch (e) { UI.errToast(e); }
    }));
  }

  // نسخة الطباعة: تقرير بيتبعت للممول، بنفس شكل تقرير ملف الممول
  const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
  function expState(days) {
    if (days < 0) return `<span class="fr-st no">منتهية منذ ${-days} يوم</span>`;
    if (days === 0) return '<span class="fr-st no">تنتهي اليوم</span>';
    if (days <= SOON_DAYS) return `<span class="fr-st soon">تنتهي خلال ${days} يوم</span>`;
    return '<span class="fr-st ok">سارية</span>';
  }
  function expiryDoc() {
    const official = $('expMode').value !== 'informal';
    const today = Kit.today();
    const rows = expiries.slice().sort((a, b) => a.days_left - b.days_left);
    const byClient = new Map();
    for (const r of rows) { if (!byClient.has(r.client_id)) byClient.set(r.client_id, []); byClient.get(r.client_id).push(r); }
    const list = [...byClient.values()];
    const one = list.length === 1 ? list[0][0] : null;
    const group = $('expGroup').value;
    const to = one ? esc(name(one)) : group ? esc(chosen($('expGroup'))) : 'السادة الممولين';
    const sub = one ? (one.group_name ? `الحساب المركزي: ${esc(one.group_name)}` : '') : group ? `${list.length} ${list.length > 10 ? 'شركة' : 'شركات'} تابعة` : `${list.length} ${list.length > 10 ? 'ممول' : 'ممولين'}`;
    const n = (f) => rows.filter(f).length;
    const expired = n((r) => r.days_left <= 0), soon = n((r) => r.days_left > 0 && r.days_left <= SOON_DAYS);
    const kpi = (v, label, cls = '') => `<div class="fr-kpi ${cls}"><b>${v}</b><span>${label}</span></div>`;
    const tbl = (rs) => `<table class="fr-t exp-t"><thead><tr><th>م</th><th>المستند</th><th>تاريخ الانتهاء</th><th>الحالة</th><th>ملاحظات</th></tr></thead><tbody>${
      rs.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.doc_name)}</b></td><td class="fr-nw">${dmy(r.expires_on)}</td><td>${expState(r.days_left)}</td><td>${esc(r.notes || '')}</td></tr>`).join('')}</tbody></table>`;
    const body = !rows.length ? '<p class="fr-empty">لا توجد مستندات مسجلة.</p>'
      : one ? `<div class="fr-sec"><h4>المستندات وتواريخ انتهائها</h4>${tbl(list[0])}</div>`
        : list.map((rs, i) => `<div class="fr-sec"><h4>${i + 1}) ${esc(name(rs[0]))}${!group && rs[0].group_name ? ` <span class="fr-mu">— ${esc(rs[0].group_name)}</span>` : ''}</h4>${tbl(rs)}</div>`).join('');
    const ref = `EX-${today.replace(/-/g, '')}-${one ? one.client_id : 'L' + rows.length}`;
    $('expReport').innerHTML = `<div class="fr-paper ${official ? '' : 'informal'}">${window.FileReport.letterhead(official, ref, today)}<div class="fr-body">
      <div class="fr-title"><div><h2>تقرير تواريخ انتهاء المستندات</h2><small>DOCUMENT EXPIRY REPORT</small></div><div class="meta">${official ? '' : `تاريخ الإصدار: ${dmy(today)}`}</div></div>
      <div class="fr-who"><div><div class="lab">مقدَّم إلى السادة</div><div class="nm">${to}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div></div>
      <div class="fr-kpis exp-kpis">${kpi(rows.length, 'إجمالي المستندات')}${kpi(expired, 'منتهية', expired ? 'r' : 'g')}${kpi(soon, `تنتهي خلال ${SOON_DAYS} يوم`, soon ? 'y' : '')}${kpi(rows.length - expired - soon, 'سارية', 'g')}</div>
      ${body}
      ${expired + soon ? '<div class="fr-notes"><b>برجاء:</b> المبادرة بتجديد المستندات المنتهية أو التي قاربت على الانتهاء، وموافاتنا بصورة من المستند بعد التجديد لتحديث ملفكم لدينا.</div>' : '<div class="fr-notes fr-good">✓ جميع المستندات سارية.</div>'}
      ${official ? '<div class="fr-sign"><div>إعداد</div><div>مراجعة</div><div>اعتماد</div></div>' : ''}
      <div class="fr-foot"><span>${official ? 'هذا التقرير سري ومُعد لاستخدام الممول فقط' : ''}</span><span>${dmy(today)}</span></div></div></div>`;
  }

  async function reloadExpiries() { await loadExpiries(); refreshBadge(); }

  function renew(r) {
    const { box } = UI.openModal(`<h2>${esc(t('exp_renew'))}</h2><p class="sub">${esc(name(r))}</p><form>
      <label class="field"><span>${esc(t('exp_doc'))}</span><input class="input" data-x="doc" list="expDocs" maxlength="120" required value="${esc(r.doc_name)}"></label>
      <label class="field"><span>${esc(t('exp_date'))}</span><input class="input" data-x="date" type="date" required value="${r.expires_on}"></label>
      <label class="field"><span>${esc(t('incoming_notes'))}</span><input class="input" data-x="notes" maxlength="300" value="${esc(r.notes)}"></label>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x="no">${esc(t('cancel'))}</button><button class="btn primary">${esc(t('incoming_save'))}</button></div></form>`);
    const x = (n) => box.querySelector(`[data-x=${n}]`);
    x('no').onclick = () => UI.closeModal();
    box.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        await UI.api('/admin/expiries/' + r.id, { method: 'PUT', body: { doc_name: x('doc').value.trim(), expires_on: x('date').value, notes: x('notes').value.trim() } });
        UI.closeModal();
        UI.toast(t('saved'), 'ok');
        await reloadExpiries();
      } catch (ex) { UI.errToast(ex); }
    };
  }

  // إضافة كل مستندات الممول مرة واحدة: سطر لكل مستند معتاد، واللي له تاريخ بس هو اللي بيتحفظ
  function bulkAdd() {
    const docs = t('exp_doc_list').split('|');
    const row = (doc = '', fixed = true) => `<div class="exp-bulk-row" data-doc="${esc(doc)}">
      ${fixed ? `<div class="exp-bulk-name"><b>${esc(doc)}</b><small data-x="was"></small></div>` : `<input class="input" data-x="name" list="expDocs" maxlength="120" placeholder="${esc(t('exp_doc'))}">`}
      <input class="input" data-x="date" type="date" aria-label="${esc(t('exp_date'))}">
      <input class="input" data-x="notes" maxlength="300" placeholder="${esc(t('incoming_notes'))}"></div>`;
    const { box } = UI.openModal(`<h2>${esc(t('exp_bulk'))}</h2><p class="sub">${esc(t('exp_bulk_hint'))}</p><form>
      <label class="field"><span>${esc(t('taxpayer_name'))}</span><select class="input" data-x="client" required>${clientOptions(Number($('expClient').value))}</select></label>
      <div class="exp-bulk-head"><span>${esc(t('exp_doc'))}</span><span>${esc(t('exp_date'))}</span><span>${esc(t('incoming_notes'))}</span></div>
      <div class="exp-bulk-list">${docs.map((d) => row(d)).join('')}</div>
      <button type="button" class="btn ghost sm" data-x="more">+ ${esc(t('exp_bulk_more'))}</button>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x="no">${esc(t('cancel'))}</button><button class="btn primary">${esc(t('incoming_save'))}</button></div></form>`, { wide: true });
    const x = (n) => box.querySelector(`[data-x=${n}]`);
    const list = box.querySelector('.exp-bulk-list');
    x('no').onclick = () => UI.closeModal();
    x('more').onclick = () => { list.insertAdjacentHTML('beforeend', row('', false)); list.lastElementChild.querySelector('input').focus(); };
    // لما يتختار الممول: نملا التواريخ المسجلة له قبل كده
    const fill = async () => {
      list.querySelectorAll('.exp-bulk-row').forEach((r) => { if (!r.dataset.doc) return r.remove(); r.querySelector('[data-x=date]').value = r.querySelector('[data-x=notes]').value = ''; r.querySelector('[data-x=was]').textContent = ''; });
      const id = Number(x('client').value);
      if (!id) return;
      let rows;
      try { rows = (await UI.api('/admin/expiries?' + new URLSearchParams({ client: id }))).expiries; } catch (e) { return UI.errToast(e); }
      if (Number(x('client').value) !== id) return;
      const key = (s) => s.trim().toLowerCase();
      for (const e of rows) {
        let r = [...list.children].find((el) => el.dataset.doc && key(el.dataset.doc) === key(e.doc_name));
        if (!r) { list.insertAdjacentHTML('beforeend', row('', false)); r = list.lastElementChild; r.querySelector('[data-x=name]').value = e.doc_name; }
        r.querySelector('[data-x=date]').value = e.expires_on;
        r.querySelector('[data-x=notes]').value = e.notes || '';
        const was = r.querySelector('[data-x=was]');
        if (was) was.textContent = t('exp_recorded');
      }
    };
    x('client').onchange = fill;
    fill();
    box.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const items = [...list.children].map((r) => ({
        doc_name: (r.dataset.doc || r.querySelector('[data-x=name]').value).trim(),
        expires_on: r.querySelector('[data-x=date]').value,
        notes: r.querySelector('[data-x=notes]').value.trim(),
      })).filter((i) => i.doc_name && i.expires_on);
      if (!items.length) return UI.toast(t('exp_bulk_none'), 'err');
      try {
        const d = await UI.api('/admin/expiries/bulk', { method: 'POST', body: { client_id: Number(x('client').value), items } });
        UI.closeModal();
        UI.toast(t('exp_bulk_saved', { a: d.added, u: d.updated }), 'ok');
        await reloadExpiries();
      } catch (ex) { UI.errToast(ex); }
    };
  }

  function expiry(list, allowed) {
    prepare(list, allowed);
    Kit.fillGroups($('expGroup'));
    Kit.linkGroup('expGroup', 'expName');
    options($('expState'), [['', t('all')], ['soon', t('exp_soon')], ['expired', t('exp_expired')]]);
    const keep = Number($('expClient').value);
    $('expClient').innerHTML = clientOptions(keep);
    $('expDocs').innerHTML = t('exp_doc_list').split('|').map((d) => `<option value="${esc(d)}"></option>`).join('');
    if (!expBound) {
      expBound = true;
      $('expFilter').onsubmit = (e) => { e.preventDefault(); loadExpiries(); };
      $('expPrint').onclick = () => { expiryDoc(); window.print(); };
      $('expBulk').onclick = bulkAdd;
      $('expForm').onsubmit = async (e) => {
        e.preventDefault();
        try {
          await UI.api('/admin/expiries', { method: 'POST', body: { client_id: +$('expClient').value, doc_name: $('expDoc').value.trim(), expires_on: $('expDate').value, notes: $('expNotes').value.trim() } });
          UI.toast(t('saved'), 'ok');
          $('expDoc').value = $('expDate').value = $('expNotes').value = '';
          await reloadExpiries();
        } catch (ex) { UI.errToast(ex); }
      };
    }
    $('expForm').hidden = !canEdit;
    loadExpiries();
  }

  async function refreshBadge() {
    try { setBadge((await UI.api('/admin/expiries?state=alert', { busy: false })).expiries.length); } catch { /* the page itself reports errors */ }
  }

  window.Followup = { today, missing, expiry };
})();
