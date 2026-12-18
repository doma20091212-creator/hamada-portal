/* تقرير ملف الممول: بيتبعت للعميل. ممول واحد أو حساب مركزي بكل شركاته، رسمي أو غير رسمي */
(function () {
  const t = window.__t, UI = window.UI, Kit = window.RegisterKit || {};
  const esc = UI.esc;
  const $ = (id) => document.getElementById(id);
  const SOON_DAYS = 30;
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const fold = (s) => String(s || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  let clients = [], bound = false, last = null;

  const day = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
  const nameOf = (c) => c.name_ar || c.name;
  const num = (n) => Number(n || 0).toLocaleString('en-US');

  function clientByName(v) {
    const n = fold(v);
    const hits = n ? clients.filter((c) => fold(c.name) === n || fold(c.name_ar) === n) : [];
    return hits.length === 1 ? hits[0] : null;
  }

  function expiry(d) {
    if (d.days_left === null || d.days_left === undefined) return '—';
    if (d.days_left < 0) return `<span class="fr-st no">منتهية ${day(d.expires_on)}</span>`;
    if (d.days_left <= SOON_DAYS) return `<span class="fr-st soon">تنتهي ${day(d.expires_on)}</span>`;
    return `<span class="fr-st ok">سارية حتى ${day(d.expires_on)}</span>`;
  }
  function legalState(d) {
    if (d.fresh) return `<span class="fr-st nw">جديد ✦${d.count > 1 ? ` (${d.count})` : ''}</span>`;
    if (d.count) return `<span class="fr-st ok">متاح${d.count > 1 ? ` (${d.count})` : ''}</span>`;
    if (d.exempt) return '<span class="fr-st na">غير منطبق</span>';
    return d.required ? '<span class="fr-st no">ناقص</span>' : '<span class="fr-st na">غير متاح</span>';
  }
  function yearCell(cell, required, year, current) {
    if (cell.n) return `<span class="fr-ck">✓${cell.n > 1 ? ` <small>${cell.n}</small>` : ''}</span>`;
    if (cell.exempt) return '<span class="fr-mu">غ.م</span>';
    if (cell.na) return '<span class="fr-mu" title="قبل بداية النشاط / التسجيل في القيمة المضافة">—</span>';
    return required && year < current ? '<span class="fr-x">✗</span>' : '<span class="fr-mu">—</span>';
  }

  function chart(months) {
    const max = Math.max(1, ...months.map((m) => m.n));
    return `<div class="fr-chart">${months.map((m, i) => `<div class="${i === months.length - 1 ? 'cur' : ''}" style="height:${Math.max(3, Math.round(m.n / max * 100))}%"><span>${m.n}</span></div>`).join('')}</div>
      <div class="fr-months">${months.map((m) => { const [y, mm] = m.month.split('-'); return `<span>${MONTHS[Number(mm) - 1]}${months.length > 6 || mm === '01' ? `<br>${y}` : ''}</span>`; }).join('')}</div>`;
  }

  // أقسام ممول واحد (بتتكرر لكل شركة في الحساب المركزي)
  function clientBody(c, d, current) {
    const sec = (n, title, html) => `<div class="fr-sec"><h4>${n}: ${title}</h4>${html}</div>`;
    const tbl = (head, rows) => `<table class="fr-t"><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
    const y = c.years;
    return [
      sec('أولًا', 'المستندات القانونية', tbl(['م', 'المستند', 'الحالة', 'آخر تحديث', 'الصلاحية'],
        c.legal.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.label)}</td><td>${legalState(x)}</td><td>${day(x.last)}</td><td>${expiry(x)}</td></tr>`))),
      c.year_rows.length ? sec('ثانيًا', 'موقف السنوات الضريبية', `<table class="fr-t fr-yr"><thead><tr><th>المستند</th>${y.map((v) => `<th>${v}${v === current ? ' (الحالية)' : ''}</th>`).join('')}</tr></thead><tbody>${
        c.year_rows.map((r) => `<tr><td>${esc(r.label)}</td>${r.cells.map((cell, i) => `<td>${yearCell(cell, r.required, y[i], current)}</td>`).join('')}</tr>`).join('')}</tbody></table>`) : '',
      sec('ثالثًا', 'تطور الملف — عدد المستندات المرفوعة شهريًا', chart(c.months)),
      sec('رابعًا', `ما تم رفعه خلال الفترة (${num(c.totals.fresh)})`, c.recent.length ? tbl(['التاريخ', 'المستند', 'القسم'],
        c.recent.map((r) => `<tr><td class="fr-nw">${day(r.day)}</td><td><bdi>${esc(r.name)}</bdi></td><td>${esc(r.folder)}</td></tr>`)
          .concat(c.more ? [`<tr><td colspan="3" class="fr-more">… و${num(c.more)} مستند آخر</td></tr>`] : [])) : '<p class="fr-empty">لم يتم رفع مستندات خلال الفترة.</p>'),
      sec('خامسًا', 'مطلوب من سيادتكم', c.needed.length ? tbl(['م', 'المستند المطلوب', 'السنة'],
        c.needed.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.label)}</td><td>${r.year || '—'}</td></tr>`)) : '<p class="fr-empty fr-good">✓ الملف مكتمل — لا توجد مستندات مطلوبة حاليًا.</p>'),
    ].join('');
  }

  const kpis = (x) => `<div class="fr-kpis"><div class="fr-kpi"><b>${num(x.files)}</b><span>إجمالي المستندات</span></div><div class="fr-kpi g"><b dir="ltr">+${num(x.fresh)}</b><span>جديد في الفترة</span></div>
    <div class="fr-kpi"><b>${x.legal_have} / ${x.legal_total}</b><span>المستندات القانونية</span></div><div class="fr-kpi ${x.needed ? 'r' : 'g'}"><b>${num(x.needed)}</b><span>مستندات مطلوبة</span></div>
    <div class="fr-kpi ${x.expiring ? 'y' : ''}"><b>${num(x.expiring)}</b><span>منتهية أو تنتهي قريبًا</span></div></div>`;
  const meter = (label, v) => `<div class="fr-meter"><div class="lab">${label}</div><div class="v">${v}%</div><div class="fr-bar"><i style="width:${v}%"></i></div></div>`;

  // ترويسة المكتب، مشتركة مع تقرير تواريخ الانتهاء
  const letterhead = (official, ref, today) => (official ? `<img class="fr-wm" src="/assets/logo.png" alt="">
      <div class="fr-head"><div class="fr-ring"><img src="/assets/logo-white.png" alt=""></div><div><div class="t1">Hamada Ahmed Ali</div><div class="t2">ACCOUNTING · AUDITING · TAXATION</div><div class="t3">مكتب حمادة أحمد علي — محاسبون ومراجعون</div></div>
        <div class="ref">رقم التقرير: <bdi>${ref}</bdi><br>تاريخ الإصدار: ${day(today)}</div></div>
      <div class="fr-micro">${'HAMADA AHMED ALI · ACCOUNTING · AUDITING · TAXATION · '.repeat(6)}</div>` : '<div class="fr-plain"></div>');

  function documentHtml(d, official) {
    const current = Number(d.today.slice(0, 4));
    const group = d.group !== null, list = d.clients;
    const ref = `FR-${d.today.replace(/-/g, '')}-${group ? 'G' + list.length : list[0].id}`;
    const head = letterhead(official, ref, d.today);
    const title = group ? ['تقرير ملفات الحساب المركزي', 'GROUP FILES STATUS REPORT'] : ['تقرير ملف الممول', 'CLIENT FILE STATUS REPORT'];
    const total = (k) => list.reduce((s, c) => s + c.totals[k], 0);
    const avg = Math.round(list.reduce((s, c) => s + c.totals.complete, 0) / list.length);
    const one = list[0];
    const who = group
      ? `<div><div class="lab">مقدَّم إلى السادة</div><div class="nm">${esc(d.group || '—')}</div><div class="sub">${list.length} ${list.length > 10 ? 'شركة' : 'شركات'} تابعة</div></div>${meter('متوسط اكتمال الملفات', avg)}`
      : `<div><div class="lab">مقدَّم إلى السادة</div><div class="nm">${esc(nameOf(one))}</div>${one.group_name ? `<div class="sub">الحساب المركزي: ${esc(one.group_name)}</div>` : ''}</div>${meter('اكتمال الملف', one.totals.complete)}`;
    const summary = group ? `<div class="fr-sec"><h4>ملخص الشركات</h4><table class="fr-t"><thead><tr><th>الشركة</th><th>المستندات</th><th>جديد في الفترة</th><th>القانونية</th><th>مطلوب</th><th>اكتمال</th></tr></thead><tbody>${
      list.map((c) => `<tr><td><b>${esc(nameOf(c))}</b></td><td>${num(c.totals.files)}</td><td><span dir="ltr">+${num(c.totals.fresh)}</span></td><td>${c.totals.legal_have} / ${c.totals.legal_total}</td><td>${c.totals.needed ? `<span class="fr-st no">${c.totals.needed}</span>` : '<span class="fr-st ok">0</span>'}</td><td>${c.totals.complete}%</td></tr>`).join('')
      }<tr class="fr-sum"><td>الإجمالي</td><td>${num(total('files'))}</td><td><span dir="ltr">+${num(total('fresh'))}</span></td><td>—</td><td>${num(total('needed'))}</td><td>${avg}%</td></tr></tbody></table></div>` : '';
    const body = group
      ? list.map((c, i) => `<div class="fr-client${i ? '' : ' first'}"><div class="fr-ch"><span>${i + 1}) ${esc(nameOf(c))}</span><span>اكتمال ${c.totals.complete}%</span></div>${kpis(c.totals)}${clientBody(c, d, current)}</div>`).join('')
      : kpis(one.totals) + clientBody(one, d, current);
    const foot = official ? '<div class="fr-sign"><div>إعداد</div><div>مراجعة</div><div>اعتماد</div></div>' : '';
    return `<div class="fr-paper ${official ? '' : 'informal'}">${head}<div class="fr-body">
      <div class="fr-title"><div><h2>${title[0]}</h2><small>${title[1]}</small></div><div class="meta">الفترة: ${day(d.from)} — ${day(d.to)}${official ? '' : `<br>تاريخ الإصدار: ${day(d.today)}`}</div></div>
      <div class="fr-who">${who}</div>${summary}${body}
      <div class="fr-notes"><b>ملاحظات:</b> «غير متاح» = لم يتم رفعه ولا يُعد مطلوبًا حاليًا. «غ.م» = غير منطبق على المنشأة. السنة الحالية لا تُحسب ضمن المطلوب.</div>
      ${foot}<div class="fr-foot"><span>${official ? 'هذا التقرير سري ومُعد لاستخدام الممول فقط' : ''}</span><span>${day(d.today)}</span></div></div></div>`;
  }

  async function load() {
    const err = $('frErr'); err.hidden = true;
    const name = $('frName').value.trim(), group = $('frGroup').value;
    const q = { from: $('frFrom').value, to: $('frTo').value };
    if (name) { const c = clientByName(name); if (!c) { err.textContent = t('fr_not_found'); err.hidden = false; return; } q.client = c.id; }
    else if (group && group !== 'none') q.group = group;
    else { err.textContent = t('fr_pick'); err.hidden = false; return; }
    try { last = await UI.api('/admin/file-report?' + new URLSearchParams(q)); } catch (e) { return UI.errToast(e); }
    draw();
  }
  function draw() { if (last) $('frDoc').innerHTML = documentHtml(last, $('frMode').value !== 'informal'); }

  function show(list) {
    clients = list; Kit.use(list); Kit.fillGroups($('frGroup'));
    const g = $('frGroup'); g.options[0].textContent = '—'; g.options[g.options.length - 1].hidden = true;    // «بدون حساب مركزي» مش حساب يتعمله تقرير
    if (!bound) {
      bound = true;
      Kit.linkGroup('frGroup', 'frName');
      const today = Kit.today();
      $('frFrom').value = today.slice(0, 4) + '-01-01'; $('frTo').value = today;
      $('frFilter').onsubmit = (e) => { e.preventDefault(); load(); };
      $('frMode').onchange = draw;
      $('frName').addEventListener('change', () => { if (clientByName($('frName').value)) $('frFilter').requestSubmit(); });
      $('frPrint').onclick = () => (last ? window.print() : load().then(() => last && window.print()));
    }
  }

  // باقي التقارير (الوارد، الرفع، الإنجاز، الشامل، النواقص): وقت الطباعة بتاخد نفس ترويسة المكتب وتنسيقه
  const PRINTED = { incoming: ['IN', 'INCOMING REGISTER REPORT'], uploads: ['UP', 'DOCUMENT UPLOADS REPORT'], work: ['WR', 'DAILY WORK REPORT'], perf: ['PF', 'PERFORMANCE REPORT'], missing: ['MS', 'MISSING DOCUMENTS REPORT'] };
  window.addEventListener('beforeprint', () => {
    const tab = Object.keys(PRINTED).map((k) => $('tab-' + k)).find((el) => el && !el.hidden);
    if (!tab) return;
    const [code, en] = PRINTED[tab.id.slice(4)];
    const today = Kit.today();
    const head = tab.querySelector('.inc-print-head');
    tab.classList.add('rp');
    tab.querySelectorAll('.rp-lh,.rp-foot').forEach((el) => el.remove());
    head.insertAdjacentHTML('beforebegin', `<div class="rp-lh">${letterhead(true, `${code}-${today.replace(/-/g, '')}`, today)}</div>`);
    const h2 = head.querySelector('h2');
    if (!h2.querySelector('small')) h2.insertAdjacentHTML('beforeend', `<small>${en}</small>`);
    tab.insertAdjacentHTML('beforeend', `<div class="fr-foot rp-foot"><span>صادر من بوابة مكتب حمادة أحمد علي — هذا التقرير سري</span><span>تاريخ الإصدار: ${day(today)}</span></div>`);
  });

  window.FileReport = { show, letterhead, documentHtml };
})();
