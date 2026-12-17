/* "Page design" tab (office owner only): arrange, resize, rename and hide the
   blocks of the client page, the office panel and the staff view, and choose
   who each design applies to. Saved designs are applied by layout.js. */
(function () {
  const W = {
    title: ['Page design', 'تصميم الصفحات'],
    sub: ['Drag blocks to move them, drag the edge to resize, click a block to edit it. Saving changes the look only: everyone still sees only what they are allowed to see.', 'اسحب البلوك عشان تحركه، واسحب الحافة عشان تكبره أو تصغره، ودوس على البلوك عشان تعدله. الحفظ بيغير الشكل بس، وكل واحد هيفضل يشوف المسموح له بس.'],
    p_client: ['Client page', 'صفحة العميل'], p_admin: ['Office panel (you)', 'لوحة التحكم (أنت)'], p_staff: ['Staff view', 'شاشة الموظفين'],
    new_design: ['New design', 'تصميم جديد'], none: ['No designs yet. The page shows its default look.', 'مفيش تصميمات لسه، والصفحة بتظهر بشكلها الأصلي.'],
    edit: ['Edit', 'تعديل'], del: ['Delete', 'حذف'], on: ['On', 'شغال'], off: ['Off', 'متوقف'],
    applies: ['Applies to', 'يطبق على'], all_clients: ['All clients', 'كل العملاء'], all_staff: ['All staff', 'كل الموظفين'], you: ['You', 'أنت'],
    groups: ['Client groups', 'مجموعات عملاء'], some_clients: ['Specific clients', 'عملاء بعينهم'], some_staff: ['Specific staff', 'موظفين بعينهم'],
    name: ['Design name', 'اسم التصميم'], active: ['Turned on', 'مفعّل'], save: ['Save design', 'حفظ التصميم'], cancel: ['Back', 'رجوع'],
    reset: ['Reset to default', 'رجوع للتصميم الأصلي'], add_note: ['Add text block', 'إضافة بلوك نص'],
    block: ['Block', 'البلوك'], width: ['Width (of 12 columns)', 'العرض (من 12 عمود)'], height: ['Height in pixels (0 = automatic)', 'الارتفاع بالبكسل (0 = تلقائي)'],
    hidden: ['Hidden', 'مخفي'], show: ['Show', 'إظهار'], hide: ['Hide', 'إخفاء'],
    title_en: ['Title (English)', 'العنوان (إنجليزي)'], title_ar: ['Title (Arabic)', 'العنوان (عربي)'],
    sub_en: ['Subtitle (English)', 'الوصف (إنجليزي)'], sub_ar: ['Subtitle (Arabic)', 'الوصف (عربي)'],
    text_en: ['Text (English)', 'النص (إنجليزي)'], text_ar: ['Text (Arabic)', 'النص (عربي)'],
    tone: ['Colour', 'اللون'], t_info: ['Blue', 'أزرق'], t_gold: ['Gold', 'ذهبي'], t_warn: ['Warning', 'تنبيه'], t_plain: ['Plain', 'عادي'],
    keep_default: ['Leave empty to keep the original text.', 'سيبه فاضي عشان يفضل النص الأصلي.'],
    pick_block: ['Click a block to edit it.', 'دوس على أي بلوك عشان تعدله.'], remove_block: ['Remove block', 'حذف البلوك'],
    menu: ['Side menu', 'القائمة الجانبية'], menu_hint: ['Drag to reorder inside each heading, hide pages, or rename them. Hiding a page only hides the link; access is still controlled by permissions.', 'اسحب عشان ترتب جوه كل عنوان، أو اخفي الصفحة، أو غيّر اسمها. الإخفاء بيخفي الرابط بس، والصلاحيات زي ما هي.'],
    search: ['Search…', 'بحث…'], saved: ['Design saved', 'تم حفظ التصميم'], deleted: ['Design deleted', 'تم حذف التصميم'],
    confirm_del: ['Delete this design? The pages it applies to go back to the next matching design or the default look.', 'تحذف التصميم ده؟ الصفحات اللي كان مطبق عليها هترجع للتصميم اللي بعده أو للشكل الأصلي.'],
    no_targets: ['Choose at least one.', 'اختار واحد على الأقل.'], priority: ['When several designs match, the most specific wins: named people, then their group, then everyone.', 'لو أكتر من تصميم ينطبق، الأخص يكسب: الأسماء، بعدها المجموعة، بعدها الكل.'],
    note_default: ['New notice', 'تنبيه جديد'], label_en: ['Name (English)', 'الاسم (إنجليزي)'], label_ar: ['Name (Arabic)', 'الاسم (عربي)'],
    people: ['people', 'أشخاص'], updated: ['Updated', 'آخر تعديل'],
  };
  const ar = () => window.I18N.lang === 'ar';
  const w = (k) => (W[k] ? W[k][ar() ? 1 : 0] : k);
  const esc = (s) => window.UI.esc(s);
  const REG = () => window.Layout.REGISTRY;
  // Preview heights (px) for blocks with automatic height.
  const NATURAL = { hero: 120, reports: 300, files: 260, send: 260, chat: 160, stats: 70 };
  const SCALE = 0.5;

  const S = { page: 'client', data: null, edit: null, sel: null };
  const root = () => document.getElementById('pdRoot');

  async function show() {
    try { S.data = await window.UI.api('/admin/layouts'); } catch (e) { window.UI.errToast(e); return; }
    S.edit ? renderEditor() : renderList();
  }

  /* ------------------------------ list of designs ------------------------------ */
  function targetSummary(l) {
    if (l.page === 'admin') return w('you');
    if (l.target === 'all') return l.page === 'client' ? w('all_clients') : w('all_staff');
    if (l.target === 'groups') return l.target_ids.map((id) => (S.data.groups.find((g) => g.id === id) || {}).name || '#' + id).join('، ');
    const pool = l.page === 'client' ? S.data.clients : S.data.staff;
    const names = l.target_ids.map((id) => { const p = pool.find((x) => x.id === id); return p ? (ar() && p.name_ar ? p.name_ar : p.name) : '#' + id; });
    return names.length > 4 ? names.slice(0, 4).join('، ') + ` +${names.length - 4}` : names.join('، ');
  }

  function renderList() {
    const list = S.data.layouts.filter((l) => l.page === S.page);
    root().innerHTML = `
      <div class="card pd-card">
        <div class="pd-head"><div><h2>${esc(w('title'))}</h2><p class="muted">${esc(w('sub'))}</p></div>
          <button class="btn primary" id="pdNew"><span class="plus">+</span>${esc(w('new_design'))}</button></div>
        <div class="segmented pd-pages">${['client', 'admin', 'staff'].map((p) => `<button type="button" class="seg${p === S.page ? ' active' : ''}" data-p="${p}">${esc(w('p_' + p))}</button>`).join('')}</div>
        <p class="muted pd-prio">${esc(w('priority'))}</p>
        <div class="pd-list">${list.length ? list.map((l) => `
          <div class="pd-item" data-id="${l.id}">
            <div class="pd-item-main"><b>${esc(l.name || w('p_' + l.page))}</b>
              <div class="muted">${esc(w('applies'))}: ${esc(targetSummary(l))} · ${esc(w('updated'))} ${esc(window.I18N.fmtDate ? window.I18N.fmtDate(l.updated_at) : l.updated_at)}</div></div>
            <span class="tag ${l.active ? 'green' : 'red'}">${esc(l.active ? w('on') : w('off'))}</span>
            <button class="btn ghost sm" data-act="edit">${esc(w('edit'))}</button>
            <button class="btn danger sm" data-act="del">${esc(w('del'))}</button>
          </div>`).join('') : `<div class="empty">${esc(w('none'))}</div>`}</div>
      </div>`;
    root().querySelectorAll('.pd-pages [data-p]').forEach((b) => (b.onclick = () => { S.page = b.dataset.p; renderList(); }));
    root().querySelector('#pdNew').onclick = () => openEditor(null);
    root().querySelectorAll('.pd-item').forEach((row) => {
      const l = S.data.layouts.find((x) => x.id === +row.dataset.id);
      row.querySelector('[data-act=edit]').onclick = () => openEditor(l);
      row.querySelector('[data-act=del]').onclick = async () => {
        if (!(await window.UI.confirmBox(w('confirm_del')))) return;
        try { await window.UI.api('/admin/layouts/' + l.id, { method: 'DELETE' }); window.UI.toast(w('deleted')); show(); } catch (e) { window.UI.errToast(e); }
      };
    });
  }

  /* ---------------------------------- editor ---------------------------------- */
  function defaultConfig(page) {
    const reg = REG()[page];
    return {
      blocks: reg.blocks.map((d) => ({ id: d.id, span: d.span, height: 0, hidden: false, title_en: '', title_ar: '', sub_en: '', sub_ar: '' })),
      nav: reg.nav ? navItems().map((n) => ({ tab: n.tab, hidden: false, label_en: '', label_ar: '' })) : [],
    };
  }
  // Side-menu pages in their original groups, read from this page's own menu.
  function navItems() {
    const out = []; let group = '';
    document.querySelectorAll('.side-nav > *').forEach((el) => {
      if (el.classList.contains('navgroup')) group = el.dataset.i18n || '';
      else if (el.classList.contains('navlink') && el.dataset.tab !== 'design') {
        const k = el.querySelector('span[data-i18n]');
        out.push({ tab: el.dataset.tab, group, key: k ? k.dataset.i18n : el.dataset.tab });
      }
    });
    return out;
  }

  function openEditor(l) {
    const page = l ? l.page : S.page;
    const base = defaultConfig(page);
    const cfg = l ? JSON.parse(JSON.stringify(l.config || {})) : base;
    cfg.blocks = cfg.blocks || [];
    for (const b of base.blocks) if (!cfg.blocks.find((x) => x.id === b.id)) cfg.blocks.push(b);
    cfg.nav = cfg.nav || [];
    for (const n of base.nav) if (!cfg.nav.find((x) => x.tab === n.tab)) cfg.nav.push(n);
    S.edit = { id: l ? l.id : null, page, name: l ? l.name : '', target: l ? l.target : 'all', target_ids: l ? [...l.target_ids] : [], active: l ? l.active : true, config: cfg, q: '' };
    S.sel = null;
    renderEditor();
  }

  function blockName(b) {
    if (b.custom) return (ar() ? b.title_ar || b.title_en : b.title_en || b.title_ar) || w('note_default');
    const d = REG()[S.edit.page].blocks.find((x) => x.id === b.id);
    return d ? (ar() ? d.name_ar : d.name_en) : b.id;
  }

  function renderEditor() {
    const E = S.edit;
    root().innerHTML = `
      <div class="pd-editor">
        <div class="card pd-card pd-canvas-card">
          <div class="pd-head"><div><h2>${esc(w('p_' + E.page))}</h2><p class="muted">${esc(w('sub'))}</p></div>
            <div class="pd-tools"><button class="btn ghost sm" id="pdAddNote"><span class="plus">+</span>${esc(w('add_note'))}</button>
            <button class="btn ghost sm" id="pdReset">${esc(w('reset'))}</button></div></div>
          ${E.page === 'client' ? '<div class="pd-fake-top"><span></span><i></i><i></i><i></i></div>' : ''}
          <div class="pd-canvas" id="pdCanvas"></div>
          ${REG()[E.page].nav ? navEditorHtml() : ''}
        </div>
        <aside class="card pd-card pd-side">
          <label class="field"><span>${esc(w('name'))}</span><input class="input" id="pdName" maxlength="120" value="${esc(E.name)}"></label>
          ${targetHtml()}
          <label class="pd-check"><input type="checkbox" id="pdActive" ${E.active ? 'checked' : ''}> ${esc(w('active'))}</label>
          <div class="pd-actions"><button class="btn primary" id="pdSave">${esc(w('save'))}</button><button class="btn ghost" id="pdBack">${esc(w('cancel'))}</button></div>
          <hr class="pd-hr"><div id="pdInspector"></div>
        </aside>
      </div>`;
    renderCanvas(); renderInspector(); wireTargets();
    if (REG()[E.page].nav) wireNav();
    const $ = (id) => document.getElementById(id);
    $('pdName').oninput = (e) => (E.name = e.target.value);
    $('pdActive').onchange = (e) => (E.active = e.target.checked);
    $('pdBack').onclick = () => { S.edit = null; renderList(); };
    $('pdSave').onclick = save;
    $('pdReset').onclick = () => { E.config = defaultConfig(E.page); S.sel = null; renderEditor(); };
    $('pdAddNote').onclick = () => {
      const id = 'note' + Date.now().toString(36);
      E.config.blocks.unshift({ id, custom: true, span: 12, height: 0, hidden: false, tone: 'info', title_en: '', title_ar: '', sub_en: '', sub_ar: '', text_en: '', text_ar: '' });
      S.sel = id; renderCanvas(); renderInspector();
    };
  }

  /* ------------------------------ the block canvas ----------------------------- */
  function renderCanvas() {
    const E = S.edit, cv = document.getElementById('pdCanvas');
    cv.innerHTML = E.config.blocks.map((b) => {
      const h = Math.max(60, Math.round((b.height || NATURAL[b.id] || 90) * SCALE));
      return `<div class="pd-block${b.custom ? ' custom tone-' + (b.tone || 'info') : ''}${b.hidden ? ' is-hidden' : ''}${S.sel === b.id ? ' sel' : ''}" draggable="true" data-id="${esc(b.id)}" style="grid-column:span ${b.span};height:${h}px">
        <div class="pd-bhead"><span class="pd-grip">⋮⋮</span><b>${esc(blockName(b))}</b>
          <button type="button" class="pd-eye" title="${esc(b.hidden ? w('show') : w('hide'))}">${b.hidden ? '◌' : '◉'}</button></div>
        <div class="pd-bmeta">${b.span}/12${b.height ? ' · ' + b.height + 'px' : ''}${b.hidden ? ' · ' + esc(w('hidden')) : ''}</div>
        ${b.custom ? `<div class="pd-btext">${esc(ar() ? b.text_ar || b.text_en : b.text_en || b.text_ar)}</div>` : ''}
        <span class="pd-rx" title="${esc(w('width'))}"></span><span class="pd-ry" title="${esc(w('height'))}"></span>
      </div>`;
    }).join('');
    cv.querySelectorAll('.pd-block').forEach((el) => wireBlock(el));
  }

  function findBlock(id) { return S.edit.config.blocks.find((b) => b.id === id); }

  function wireBlock(el) {
    const id = el.dataset.id;
    el.addEventListener('click', (e) => {
      if (e.target.closest('.pd-rx,.pd-ry')) return;
      if (e.target.closest('.pd-eye')) { const b = findBlock(id); b.hidden = !b.hidden; }
      S.sel = id; renderCanvas(); renderInspector();
    });
    // Move: drop on another block to go before or after it.
    el.addEventListener('dragstart', (e) => { if (S.resizing) { e.preventDefault(); return; } e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
    el.addEventListener('dragend', () => el.classList.remove('dragging'));
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop'); });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', (e) => {
      e.preventDefault(); el.classList.remove('drop');
      const from = e.dataTransfer.getData('text/plain'); if (!from || from === id) return;
      const list = S.edit.config.blocks, moving = list.find((b) => b.id === from);
      list.splice(list.indexOf(moving), 1);
      const r = el.getBoundingClientRect();
      const rtl = getComputedStyle(el).direction === 'rtl';
      const before = rtl ? e.clientX > r.left + r.width / 2 : e.clientX < r.left + r.width / 2;
      list.splice(list.indexOf(findBlock(id)) + (before ? 0 : 1), 0, moving);
      S.sel = from; renderCanvas(); renderInspector();
    });
    // Resize width (snaps to the 12 columns) and height.
    el.querySelector('.pd-rx').addEventListener('pointerdown', (e) => startResize(e, el, 'x'));
    el.querySelector('.pd-ry').addEventListener('pointerdown', (e) => startResize(e, el, 'y'));
    el.querySelector('.pd-ry').addEventListener('dblclick', () => { findBlock(id).height = 0; renderCanvas(); renderInspector(); });
  }

  function startResize(e, el, axis) {
    e.preventDefault(); e.stopPropagation();
    const b = findBlock(el.dataset.id), cv = document.getElementById('pdCanvas');
    const rtl = getComputedStyle(cv).direction === 'rtl';
    const gap = parseFloat(getComputedStyle(cv).columnGap) || 0;
    const col = (cv.clientWidth - gap * 11) / 12 + gap;
    const x0 = e.clientX, y0 = e.clientY, span0 = b.span, h0 = el.getBoundingClientRect().height;
    S.resizing = true; el.classList.add('resizing');
    const move = (ev) => {
      if (axis === 'x') {
        const dx = (ev.clientX - x0) * (rtl ? -1 : 1);
        b.span = Math.min(12, Math.max(1, Math.round(span0 + dx / col)));
        el.style.gridColumn = `span ${b.span}`;
      } else {
        const h = Math.max(60, h0 + ev.clientY - y0);
        b.height = Math.round(h / SCALE / 10) * 10; el.style.height = h + 'px';
      }
      el.querySelector('.pd-bmeta').textContent = `${b.span}/12${b.height ? ' · ' + b.height + 'px' : ''}`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      S.resizing = false; S.sel = b.id; renderCanvas(); renderInspector();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  }

  /* --------------------------------- inspector --------------------------------- */
  function renderInspector() {
    const box = document.getElementById('pdInspector'); if (!box) return;
    const b = S.sel && findBlock(S.sel);
    if (!b) { box.innerHTML = `<p class="muted">${esc(w('pick_block'))}</p>`; return; }
    const d = !b.custom && REG()[S.edit.page].blocks.find((x) => x.id === b.id);
    const f = (k, label, area) => `<label class="field"><span>${esc(w(label))}</span>${area
      ? `<textarea class="input" rows="4" data-k="${k}" ${k.endsWith('_ar') ? 'dir="rtl"' : 'dir="ltr"'} maxlength="4000">${esc(b[k] || '')}</textarea>`
      : `<input class="input" data-k="${k}" ${k.endsWith('_ar') ? 'dir="rtl"' : 'dir="ltr"'} maxlength="300" value="${esc(b[k] || '')}">`}</label>`;
    box.innerHTML = `
      <h3 class="pd-ins-title">${esc(w('block'))}: ${esc(blockName(b))}</h3>
      <div class="grid2">
        <label class="field"><span>${esc(w('width'))}</span><input class="input" type="number" min="1" max="12" data-k="span" value="${b.span}"></label>
        <label class="field"><span>${esc(w('height'))}</span><input class="input" type="number" min="0" max="3000" step="10" data-k="height" value="${b.height || 0}"></label>
      </div>
      <label class="pd-check"><input type="checkbox" data-k="hidden" ${b.hidden ? 'checked' : ''}> ${esc(w('hidden'))}</label>
      ${b.custom || (d && d.title) ? f('title_ar', 'title_ar') + f('title_en', 'title_en') : ''}
      ${!b.custom && d && d.sub ? f('sub_ar', 'sub_ar') + f('sub_en', 'sub_en') : ''}
      ${!b.custom && d && (d.title || d.sub) ? `<p class="muted pd-small">${esc(w('keep_default'))}</p>` : ''}
      ${b.custom ? f('text_ar', 'text_ar', true) + f('text_en', 'text_en', true) + `
        <label class="field"><span>${esc(w('tone'))}</span><select class="input" data-k="tone">${['info', 'gold', 'warn', 'plain'].map((t) => `<option value="${t}" ${b.tone === t ? 'selected' : ''}>${esc(w('t_' + t))}</option>`).join('')}</select></label>
        <button class="btn danger sm" id="pdRemove">${esc(w('remove_block'))}</button>` : ''}`;
    box.querySelectorAll('[data-k]').forEach((inp) => {
      const k = inp.dataset.k;
      const ev = inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'change' : 'input';
      inp.addEventListener(ev, () => {
        if (k === 'hidden') b.hidden = inp.checked;
        else if (k === 'span') b.span = Math.min(12, Math.max(1, parseInt(inp.value, 10) || 12));
        else if (k === 'height') b.height = Math.min(3000, Math.max(0, parseInt(inp.value, 10) || 0));
        else b[k] = inp.value;
        renderCanvas();
      });
    });
    const rm = box.querySelector('#pdRemove');
    if (rm) rm.onclick = () => { S.edit.config.blocks = S.edit.config.blocks.filter((x) => x.id !== b.id); S.sel = null; renderCanvas(); renderInspector(); };
  }

  /* ------------------------------ who it applies to ----------------------------- */
  function targetHtml() {
    const E = S.edit;
    if (E.page === 'admin') return `<p class="muted">${esc(w('applies'))}: ${esc(w('you'))}</p>`;
    const opts = E.page === 'client' ? [['all', 'all_clients'], ['groups', 'groups'], ['users', 'some_clients']] : [['all', 'all_staff'], ['users', 'some_staff']];
    return `<div class="field"><span>${esc(w('applies'))}</span>
      <div class="pd-radios">${opts.map(([v, k]) => `<label><input type="radio" name="pdTarget" value="${v}" ${E.target === v ? 'checked' : ''}> ${esc(w(k))}</label>`).join('')}</div>
      <div id="pdPick"></div></div>`;
  }
  function wireTargets() {
    const E = S.edit;
    document.querySelectorAll('input[name=pdTarget]').forEach((r) => (r.onchange = () => { E.target = r.value; E.target_ids = []; renderPick(); }));
    renderPick();
  }
  function renderPick() {
    const E = S.edit, box = document.getElementById('pdPick'); if (!box) return;
    if (E.target === 'all') { box.innerHTML = ''; return; }
    const items = E.target === 'groups' ? S.data.groups.map((g) => ({ id: g.id, label: g.name }))
      : (E.page === 'client' ? S.data.clients : S.data.staff).map((p) => ({ id: p.id, label: ar() && p.name_ar ? p.name_ar : p.name, alt: p.name }));
    box.innerHTML = `<input class="input pd-q" placeholder="${esc(w('search'))}" value="${esc(E.q)}">
      <div class="pd-picklist">${items.map((i) => `<label data-s="${esc((i.label + ' ' + (i.alt || '')).toLowerCase())}"><input type="checkbox" value="${i.id}" ${E.target_ids.includes(i.id) ? 'checked' : ''}> ${esc(i.label)}</label>`).join('')}</div>
      <div class="muted pd-small" id="pdCount">${E.target_ids.length} ${esc(w('people'))}</div>`;
    const filter = () => box.querySelectorAll('.pd-picklist label').forEach((l) => (l.hidden = !window.UI.searchMatch(l.dataset.s, E.q)));
    box.querySelector('.pd-q').oninput = (e) => { E.q = e.target.value; filter(); };
    box.querySelectorAll('.pd-picklist input').forEach((c) => (c.onchange = () => {
      const id = +c.value; E.target_ids = c.checked ? [...new Set([...E.target_ids, id])] : E.target_ids.filter((x) => x !== id);
      box.querySelector('#pdCount').textContent = `${E.target_ids.length} ${w('people')}`;
    }));
    filter();
  }

  /* --------------------------------- side menu --------------------------------- */
  function navEditorHtml() {
    const t = window.I18N.t.bind(window.I18N);
    const items = navItems(), nav = S.edit.config.nav;
    const order = (tab) => { const i = nav.findIndex((n) => n.tab === tab); return i < 0 ? 999 : i; };
    const groups = [];
    for (const it of items) { let g = groups.find((x) => x.key === it.group); if (!g) groups.push((g = { key: it.group, items: [] })); g.items.push(it); }
    return `<div class="pd-nav"><h3>${esc(w('menu'))}</h3><p class="muted pd-small">${esc(w('menu_hint'))}</p>
      ${groups.map((g) => `<div class="pd-navgroup" data-g="${esc(g.key)}"><div class="pd-navhead">${esc(t(g.key))}</div>
        ${g.items.sort((a, b) => order(a.tab) - order(b.tab)).map((it) => { const n = nav.find((x) => x.tab === it.tab) || {}; return `
          <div class="pd-navitem${n.hidden ? ' is-hidden' : ''}" draggable="true" data-tab="${esc(it.tab)}">
            <span class="pd-grip">⋮⋮</span><span class="pd-navname">${esc(t(it.key))}</span>
            <input class="input sm" data-k="label_ar" dir="rtl" maxlength="80" placeholder="${esc(w('label_ar'))}" value="${esc(n.label_ar || '')}">
            <input class="input sm" data-k="label_en" dir="ltr" maxlength="80" placeholder="${esc(w('label_en'))}" value="${esc(n.label_en || '')}">
            <button type="button" class="pd-eye" title="${esc(n.hidden ? w('show') : w('hide'))}">${n.hidden ? '◌' : '◉'}</button>
          </div>`; }).join('')}</div>`).join('')}</div>`;
  }
  function wireNav() {
    const nav = S.edit.config.nav;
    const get = (tab) => { let n = nav.find((x) => x.tab === tab); if (!n) nav.push((n = { tab, hidden: false, label_en: '', label_ar: '' })); return n; };
    document.querySelectorAll('.pd-navitem').forEach((row) => {
      const tab = row.dataset.tab;
      row.querySelector('.pd-eye').onclick = () => { const n = get(tab); n.hidden = !n.hidden; row.classList.toggle('is-hidden', n.hidden); row.querySelector('.pd-eye').textContent = n.hidden ? '◌' : '◉'; };
      row.querySelectorAll('input[data-k]').forEach((inp) => (inp.oninput = () => (get(tab)[inp.dataset.k] = inp.value)));
      row.addEventListener('dragstart', (e) => { if (e.target.closest('input')) { e.preventDefault(); return; } e.dataTransfer.setData('text/plain', 'nav:' + tab); row.classList.add('dragging'); });
      row.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('drop'); });
      row.addEventListener('dragleave', () => row.classList.remove('drop'));
      row.addEventListener('drop', (e) => {
        e.preventDefault(); row.classList.remove('drop');
        const from = (e.dataTransfer.getData('text/plain') || '').replace(/^nav:/, '');
        const src = document.querySelector(`.pd-navitem[data-tab="${from}"]`);
        if (!src || src === row || src.parentNode !== row.parentNode) return; // reorder inside a heading only
        const r = row.getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) row.before(src); else row.after(src);
        // Save the new order from the screen.
        const tabs = [...document.querySelectorAll('.pd-navitem')].map((x) => x.dataset.tab);
        S.edit.config.nav = tabs.map((t) => get(t));
      });
    });
  }

  /* ------------------------------------ save ------------------------------------ */
  async function save() {
    const E = S.edit;
    if (E.target !== 'all' && !E.target_ids.length) { window.UI.toast(w('no_targets'), 'err'); return; }
    const body = { page: E.page, name: E.name, target: E.page === 'admin' ? 'all' : E.target, target_ids: E.target_ids, active: E.active, config: E.config };
    try {
      if (E.id) await window.UI.api('/admin/layouts/' + E.id, { method: 'PUT', body });
      else E.id = (await window.UI.api('/admin/layouts', { method: 'POST', body })).id;
      window.UI.toast(w('saved'));
      S.edit = null; S.page = E.page; show();
    } catch (e) { window.UI.errToast(e); }
  }

  window.PageDesign = { show };
})();
