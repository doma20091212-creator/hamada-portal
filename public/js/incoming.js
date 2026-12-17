/* Incoming register (دفتر الوارد) with portal documents, and the daily uploads report */
(function () {
  const t = window.__t, UI = window.UI;
  const esc = UI.esc;
  const $ = (id) => document.getElementById(id);
  const ACCEPT = '.pdf,.png,.jpg,.jpeg,.xlsx,.xls,.docx,.doc,.csv,.txt,.zip';
  const NEW_FOLDER = '__new';
  let clients = [];
  let perms = { upload: false, folders: false };

  const day = (iso) => iso.split('-').reverse().join('/');
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const label = (c) => (window.I18N.lang === 'ar' && c.name_ar) || c.name;
  // Same spelling rules as foldName() in server.js.
  const fold = (s) => String(s || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

  function clientByName(name) {
    const n = fold(name);
    const hits = n ? clients.filter((c) => fold(c.name) === n || fold(c.name_ar) === n) : [];
    return hits.length === 1 ? hits[0] : null;
  }

  /* ------------------------------ shared pickers ----------------------------- */
  const groupOf = (c) => (c.group_id ? String(c.group_id) : 'none');
  // group: الحساب المركزي المختار، علشان قايمة الأسماء تعرض ممولينه بس
  function fillNames(group = '') {
    const names = new Set(clients.filter((c) => !group || groupOf(c) === group).map(label));
    $('incNames').innerHTML = [...names].map((n) => `<option value="${esc(n)}"></option>`).join('');
  }
  // اختيار الحساب المركزي: قايمة الأسماء بتتقصر على ممولينه، والاسم اللي مش تبعه بيتمسح، والتقرير بيتحدّث
  function linkGroup(groupId, nameId) {
    const g = $(groupId), n = $(nameId);
    if (!g || !n || g.dataset.linked) return;
    g.dataset.linked = '1'; n.dataset.group = groupId;
    g.addEventListener('change', () => {
      fillNames(g.value);
      const c = n.value ? clientByName(n.value) : null;
      if (n.value && g.value && (!c || groupOf(c) !== g.value)) n.value = '';
      if (g.form) g.form.requestSubmit();
    });
  }
  // القايمة واحدة لكل الصفحات: كل خانة اسم بتاخد ممولين الحساب المركزي بتاعها، والباقي بياخد الكل
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (el && el.getAttribute && (el.getAttribute('list') || el.dataset.list) === 'incNames') fillNames(el.dataset.group ? ($(el.dataset.group) || {}).value || '' : '');
  });

  /* ---------------------------- numbers and staff ---------------------------- */
  let staff = [];
  const person = (r, key) => (window.I18N.lang === 'ar' && r[key + '_name_ar']) || r[key + '_name'] || '—';
  const number = (letter, year, no) => (no ? `${letter}-${year}-${String(no).padStart(4, '0')}` : '—');
  // An entry with several documents numbers each one: و-2026-0015 / 2
  const entryNo = (e, item) => number('و', e.ref_year, e.ref_no) + (item && e.last_item > 1 ? ` / ${item}` : '');
  const tagNo = (text) => `<bdi class="ref-no">${esc(text)}</bdi>`;

  async function loadStaff() {
    try { staff = (await UI.api('/admin/staff', { busy: false })).staff; } catch (e) { UI.errToast(e); }
  }
  function fillOptions(select, options) {
    const keep = select.value;
    select.innerHTML = options.map(([v, text]) => `<option value="${v}">${esc(text)}</option>`).join('');
    select.value = options.some(([v]) => String(v) === keep) ? keep : '';
  }
  const staffOptions = () => staff.map((a) => [a.id, label(a)]);
  const fillAccountants = (select) => fillOptions(select, [['', t('all')], ...staffOptions(), ['none', t('no_accountant')]]);

  function fillGroups(select) {
    const keep = select.value;
    const groups = new Map(clients.filter((c) => c.group_id).map((c) => [String(c.group_id), c.group_name]));
    select.innerHTML = `<option value="">${esc(t('all'))}</option>`
      + [...groups].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => `<option value="${id}">${esc(name)}</option>`).join('')
      + `<option value="none">${esc(t('client_group_base'))}</option>`;
    if ([...select.options].some((o) => o.value === keep)) select.value = keep;
  }

  async function fillFolders(select, clientId, chosen) {
    select.dataset.client = clientId || '';
    select.innerHTML = `<option value="">${esc(t('main_folder'))}</option>`;
    select.disabled = !clientId;
    if (!clientId) return;
    try {
      const { folders } = await UI.api(`/admin/clients/${clientId}/folders`, { busy: false });
      if (select.dataset.client !== String(clientId)) return; // the taxpayer changed meanwhile
      const byId = new Map(folders.map((f) => [f.id, f]));
      const officeOnly = (f) => !!f && (f.staff_only || officeOnly(byId.get(f.parent_id)));
      select.innerHTML += folders.map((f) => `<option value="${f.id}">${esc(f.folder_path)}${officeOnly(f) ? ' 🔒' : ''}</option>`).join('')
        + (perms.folders ? `<option value="${NEW_FOLDER}">${esc(t('inc_new_folder'))}</option>` : '');
      select.value = chosen ? String(chosen) : '';
    } catch (e) { UI.errToast(e); }
  }

  // Choosing "new folder" asks for its name and place, then selects it.
  function wireFolders(select) {
    let last = '';
    select.onchange = () => {
      if (select.value !== NEW_FOLDER) { last = select.value; return; }
      select.value = last;
      const clientId = select.dataset.client;
      const parents = [...select.options].filter((o) => o.value !== NEW_FOLDER).map((o) => `<option value="${o.value}">${esc(o.textContent)}</option>`).join('');
      const { box } = UI.openModal(`<h2>${esc(t('inc_new_folder'))}</h2><form>
        <label class="field"><span>${esc(t('inc_folder_name'))}</span><input class="input" data-x="name" maxlength="120" required></label>
        <label class="field"><span>${esc(t('inc_folder_inside'))}</span><select class="input" data-x="parent">${parents}</select></label>
        <div class="modal-foot"><button type="button" class="btn ghost" data-x="no">${esc(t('cancel'))}</button><button class="btn primary">${esc(t('incoming_save'))}</button></div></form>`);
      box.querySelector('[data-x=parent]').value = last;
      box.querySelector('[data-x=no]').onclick = () => UI.closeModal();
      box.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const name = box.querySelector('[data-x=name]').value.trim();
        const parent = box.querySelector('[data-x=parent]').value;
        if (!name) return;
        try {
          const r = await UI.api(`/admin/clients/${clientId}/folders`, { method: 'POST', body: { name, parent_id: parent || null } });
          UI.closeModal();
          await fillFolders(select, clientId, r.folder.id);
          last = select.value;
        } catch (ex) { UI.errToast(ex); }
      };
    };
  }

  // "شركة النور - إقرار قيمة مضافة - 11-2026.pdf"; without a description the file keeps its name.
  function uniformName({ client, doc, period }, file, index, total) {
    const clean = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!client || !clean(doc)) return file.name;
    const base = [clean(client.name_ar || client.name), clean(doc), clean(period)].filter(Boolean).join(' - ').slice(0, 130).trim();
    const ext = (file.name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
    return `${base}${total > 1 ? ` (${index + 1})` : ''}${ext}`;
  }
  const uniformFiles = (parts, files) => files.map((f, i) => new File([f], uniformName(parts, f, i, files.length), { type: f.type }));
  const monthOf = (iso) => (iso ? `${iso.slice(5, 7)}-${iso.slice(0, 4)}` : '');

  const okFiles = (input) => UI.clientCheckFiles([...input.files]);

  // prepMs: time the employee spent before pressing save, for the daily work report.
  let prepFrom = Date.now();
  async function upload(entryId, clientId, folderId, files, prepMs) {
    const fd = new FormData();
    if (prepMs != null) fd.append('prep_ms', String(Math.round(prepMs)));
    fd.append('client_id', clientId);
    if (folderId) fd.append('folder_id', folderId);
    files.forEach((f) => fd.append('files', f));
    await UI.api(`/admin/incoming/${entryId}/files`, { method: 'POST', body: fd, loadingMessage: t('inc_uploading') });
  }

  /* -------------------------------- report ----------------------------------- */
  let entries = [];
  let applied = {}; // filter behind the rows on screen
  let bound = false;

  const groupLabel = (select, value) => ([...select.options].find((o) => o.value === value) || {}).textContent;

  async function load() {
    const filter = { name: $('incQName').value.trim(), from: $('incFrom').value, to: $('incTo').value, group: $('incGroup').value, accountant: $('incAccountant').value, doc: $('incDoc').value };
    if (filter.from && filter.to && filter.from > filter.to) return UI.toast(t('err_date_range'), 'err');
    try {
      entries = (await UI.api('/admin/incoming?' + new URLSearchParams(filter))).entries;
      applied = filter;
      render();
    } catch (e) { UI.errToast(e); }
  }

  const place = (f) => (f.inbox ? t('inbox') : f.folder_path || t('main_folder'));

  function docCell(r) {
    const docs = r.files.map((f) => `<div class="inc-doc"><div class="inc-doc-name">
        ${UI.isPreviewable(f.mime) ? `<button type="button" class="inc-link" data-view="${f.id}">${esc(f.name)}</button>` : `<a class="inc-link" href="/api/file/${f.id}/download" download>${esc(f.name)}</a>`}
        ${r.last_item > 1 ? `<span class="cell-sub">/ ${f.item_no}</span>` : ''}${r.can_attach ? `<button type="button" class="iconbtn danger inc-noprint" data-unlink="${f.id}" data-entry="${r.id}" title="${esc(t('inc_unlink'))}" aria-label="${esc(t('inc_unlink'))}">${UI.icon('x')}</button>` : ''}
      </div><div class="cell-sub">${UI.icon('folder')} ${esc(place(f))}</div></div>`).join('');
    const none = r.files.length ? '' : `<span class="tag red">${esc(t('inc_no_doc'))}</span>`;
    const add = r.can_attach ? `<button type="button" class="btn ghost sm inc-noprint" data-attach="${r.id}">${esc(t(r.files.length ? 'inc_attach_more' : 'inc_attach'))}</button>` : '';
    return docs + none + add;
  }

  function render() {
    $('incPrintTitle').textContent = t('incoming_report');
    $('incPrintSub').textContent = [
      applied.group && `${t('central_account')}: ${groupLabel($('incGroup'), applied.group)}`,
      applied.accountant && `${t('accountant')}: ${groupLabel($('incAccountant'), applied.accountant)}`,
      applied.name && `${t('taxpayer_name')}: ${applied.name}`,
      applied.from && `${t('date_from')}: ${day(applied.from)}`,
      applied.to && `${t('date_to')}: ${day(applied.to)}`,
      applied.doc && `${t('inc_document')}: ${t(applied.doc === 'yes' ? 'inc_doc_yes' : 'inc_doc_no')}`,
      `${t('entries_count')}: ${entries.length}`,
    ].filter(Boolean).join(' — ');
    $('incCount').textContent = `${t('entries_count')}: ${entries.length} — ${t('inc_doc_no')}: ${entries.filter((r) => !r.files.length).length}`;
    $('incEmpty').hidden = entries.length > 0;
    $('incEmpty').textContent = t('incoming_empty');
    $('incTbl').innerHTML = !entries.length ? '' : `<thead><tr>${['incoming_no', 'received_date', 'central_account', 'taxpayer_name', 'incoming_subject', 'incoming_notes', 'inc_document', 'accountant', 'recorded_by'].map((k) => `<th>${esc(t(k))}</th>`).join('')}<th class="inc-noprint"></th></tr></thead><tbody>${entries.map((r) => `
      <tr><td>${tagNo(entryNo(r))}</td><td>${day(r.received_date)}</td><td>${esc(r.group_name || (r.client_id ? t('client_group_base') : '—'))}</td><td>${esc(r.taxpayer_name)}</td><td>${esc(r.subject)}</td><td>${esc(r.notes)}</td><td>${docCell(r)}</td><td>${esc(person(r, 'accountant'))}</td><td>${esc(person(r, 'created_by'))}</td>
      <td class="inc-noprint">${r.can_delete ? `<button class="iconbtn danger" type="button" data-del="${r.id}" title="${esc(t('incoming_delete'))}">${UI.icon('trash')}</button>` : ''}</td></tr>`).join('')}</tbody>`;
    const on = (attr, fn) => $('incTbl').querySelectorAll(`[${attr}]`).forEach((b) => (b.onclick = () => fn(b)));
    on('data-del', async (b) => {
      if (!(await UI.confirmBox(t('incoming_delete_confirm')))) return;
      try { await UI.api('/admin/incoming/' + b.dataset.del, { method: 'DELETE' }); await load(); } catch (e) { UI.errToast(e); }
    });
    on('data-unlink', async (b) => {
      if (!(await UI.confirmBox(t('inc_unlink_confirm')))) return;
      try { await UI.api(`/admin/incoming/${b.dataset.entry}/files/${b.dataset.unlink}`, { method: 'DELETE' }); await load(); } catch (e) { UI.errToast(e); }
    });
    on('data-view', (b) => UI.previewFile(entries.flatMap((r) => r.files).find((f) => f.id === +b.dataset.view)));
    on('data-attach', (b) => attachModal(entries.find((r) => r.id === +b.dataset.attach)));
  }

  /* --------------------- attach a document to a saved entry ------------------- */
  function attachModal(entry) {
    const linked = clients.find((c) => c.id === entry.client_id) || null;
    const guess = linked || clientByName(entry.taxpayer_name);
    const { box } = UI.openModal(`<h2>${esc(t('inc_attach'))}</h2><p class="sub">${tagNo(entryNo(entry))} — ${esc(entry.taxpayer_name)} — ${esc(entry.subject)}</p><form>
      <label class="field"><span>${esc(t('inc_client'))}</span><select class="input" data-x="client" required ${linked ? 'disabled' : ''}><option value="">—</option>${clients.slice().sort((a, b) => label(a).localeCompare(label(b))).map((c) => `<option value="${c.id}" ${guess && guess.id === c.id ? 'selected' : ''}>${esc(label(c))}</option>`).join('')}</select></label>
      <div class="inc-modes"><label class="check"><input type="radio" name="incMode" value="new" checked> ${esc(t('inc_mode_new'))}</label><label class="check"><input type="radio" name="incMode" value="old"> ${esc(t('inc_mode_old'))}</label></div>
      <div data-x="new"><label class="field"><span>${esc(t('inc_document'))}</span><input class="input" type="file" data-x="files" multiple accept="${ACCEPT}"></label>
        <label class="field"><span>${esc(t('inc_save_in'))}</span><select class="input" data-x="folder"></select></label><label class="check"><input type="checkbox" data-x="uniform" checked> ${esc(t('nm_use'))}</label><p class="muted" data-x="preview"></p><p class="muted">${esc(t('inc_visible_hint'))}</p></div>
      <div data-x="old" hidden><input class="input" data-x="q" placeholder="${esc(t('inc_find_file'))}" aria-label="${esc(t('inc_find_file'))}"><div class="inc-pick" data-x="list"></div></div>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x="no">${esc(t('cancel'))}</button><button class="btn primary" data-x="ok">${esc(t('incoming_save'))}</button></div></form>`);
    const x = (n) => box.querySelector(`[data-x=${n}]`);
    const mode = () => box.querySelector('[name=incMode]:checked').value;
    const picked = new Set();
    let stored = [];
    const have = new Set(entry.files.map((f) => f.id));

    function drawStored() {
      const rows = stored.filter((f) => !have.has(f.id) && UI.searchMatch([f.name, f.folder_path], x('q').value)).slice(0, 200);
      x('list').innerHTML = rows.map((f) => `<label class="check"><input type="checkbox" value="${f.id}" ${picked.has(f.id) ? 'checked' : ''}><span>${esc(f.name)}<span class="cell-sub"> — ${esc(f.folder_path || t('main_folder'))}</span></span></label>`).join('') || `<p class="muted">${esc(t('inc_no_files'))}</p>`;
      x('list').querySelectorAll('input').forEach((i) => (i.onchange = () => (i.checked ? picked.add(+i.value) : picked.delete(+i.value))));
    }
    async function refresh() {
      const id = x('client').value;
      picked.clear(); stored = [];
      x('new').hidden = mode() !== 'new';
      x('old').hidden = mode() !== 'old';
      if (mode() === 'new') return fillFolders(x('folder'), id);
      if (id) {
        try {
          const d = await UI.api(`/admin/clients/${id}/files`);
          if (x('client').value !== id) return;
          const paths = new Map(d.folderTree.map((f) => [f.id, f.folder_path]));
          stored = d.files.map((f) => ({ ...f, folder_path: paths.get(f.folder_id) || '' })).sort((a, b) => b.id - a.id);
        } catch (e) { UI.errToast(e); }
      }
      drawStored();
    }
    const naming = () => ({ client: clients.find((c) => String(c.id) === x('client').value), doc: entry.subject, period: monthOf(entry.received_date) });
    const preview = () => { const f = [...x('files').files]; x('preview').textContent = f.length && x('uniform').checked ? f.map((v, i) => uniformName(naming(), v, i, f.length)).join('، ') : ''; };
    x('files').onchange = x('uniform').onchange = preview;
    wireFolders(x('folder'));
    x('client').onchange = () => { preview(); refresh(); };
    x('q').oninput = drawStored;
    box.querySelectorAll('[name=incMode]').forEach((r) => (r.onchange = refresh));
    x('no').onclick = () => UI.closeModal();
    const opened = Date.now();
    box.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const clientId = x('client').value;
      if (!clientId) return UI.toast(t('err_incoming_client'), 'err');
      const files = mode() === 'new' ? okFiles(x('files')) : [];
      if (mode() === 'new' ? !files.length : !picked.size) return UI.toast(t('err_no_files'), 'err');
      x('ok').disabled = true;
      try {
        if (mode() === 'new') await upload(entry.id, clientId, x('folder').value, x('uniform').checked ? uniformFiles(naming(), files) : files, Date.now() - opened);
        else await UI.api(`/admin/incoming/${entry.id}/link`, { method: 'POST', body: { client_id: clientId, file_ids: [...picked] } });
        UI.closeModal();
        UI.toast(t('saved'), 'ok');
        await load();
      } catch (ex) { UI.errToast(ex); x('ok').disabled = false; }
    };
    refresh();
  }

  /* ------------------------------- add entries -------------------------------- */
  function syncRows() {
    const rows = [...$('incRows').children];
    rows.forEach((r) => { r.querySelector('[data-rm]').style.display = rows.length < 2 ? 'none' : ''; });
  }

  function addRow(after) {
    const row = document.createElement('div');
    row.className = 'inc-row';
    const ph = (k) => `placeholder="${esc(t(k))}" aria-label="${esc(t(k))}"`;
    row.innerHTML = `<input class="input" data-f="taxpayer_name" list="incNames" maxlength="120" autocomplete="off" required ${ph('taxpayer_name')}>
      <input class="input" data-f="subject" maxlength="300" required ${ph('incoming_subject')}>
      <input class="input" data-f="notes" maxlength="500" ${ph('incoming_notes')}>
      <div class="inc-row-actions"><button type="button" class="iconbtn" data-add title="${esc(t('add_row'))}">+</button><button type="button" class="iconbtn danger" data-rm title="${esc(t('remove_row'))}">×</button></div>
      <div class="inc-row-doc"><label class="btn ghost sm">${UI.icon('upload')} <span>${esc(t('inc_choose_doc'))}</span><input type="file" data-f="files" multiple accept="${ACCEPT}" class="inc-file"></label>
        <span class="inc-file-names muted"></span>
        <label class="inc-place" hidden><span>${esc(t('inc_save_in'))}</span><select class="input" data-f="folder" disabled></select></label>
        <label class="check inc-uniform" hidden><input type="checkbox" data-f="uniform" checked> ${esc(t('nm_use'))}</label></div>`;
    if (after) after.after(row); else $('incRows').append(row);
    const f = (n) => row.querySelector(`[data-f="${n}"]`);
    const sync = () => {
      const has = f('files').files.length > 0, client = clientByName(f('taxpayer_name').value);
      row.querySelector('.inc-place').hidden = !has || !client;
      row.querySelector('.inc-uniform').hidden = !has || !client;
      const files = [...f('files').files];
      const parts = { client, doc: f('subject').value, period: monthOf($('incDate').value) };
      row.querySelector('.inc-file-names').textContent = !has ? '' : files.map((x, i) => (f('uniform').checked ? uniformName(parts, x, i, files.length) : x.name)).join('، ') + (client ? '' : ` — ${t('err_incoming_client')}`);
      row.querySelector('.inc-file-names').classList.toggle('inc-warn', has && !client);
      const id = client ? String(client.id) : '';
      if (has && f('folder').dataset.client !== id) fillFolders(f('folder'), id);
    };
    f('files').onchange = sync;
    f('taxpayer_name').oninput = f('subject').oninput = f('uniform').onchange = sync;
    row.syncName = sync;
    wireFolders(f('folder'));
    row.querySelector('[data-add]').onclick = () => { const next = addRow(row); next.querySelector('input').focus(); };
    row.querySelector('[data-rm]').onclick = () => { row.remove(); syncRows(); };
    syncRows();
    return row;
  }

  async function save(event) {
    event.preventDefault();
    const button = $('incSave');
    const rows = [...$('incRows').children].map((r) => {
      const el = (f) => r.querySelector(`[data-f="${f}"]`);
      const picked = [...el('files').files];
      const client = clientByName(el('taxpayer_name').value);
      return { entry: { taxpayer_name: el('taxpayer_name').value.trim(), subject: el('subject').value.trim(), notes: el('notes').value.trim() }, picked, files: picked.length ? okFiles(el('files')) : [], client, folder: el('folder').value, uniform: el('uniform').checked };
    });
    // Check documents before anything is recorded, so a bad file never leaves a half-saved entry.
    if (rows.some((r) => r.picked.length && !r.client)) return UI.toast(t('err_incoming_client'), 'err');
    if (rows.some((r) => r.files.length !== r.picked.length)) return;
    const period = monthOf($('incDate').value);
    const prep = Date.now() - prepFrom, fileCount = rows.reduce((n, r) => n + r.files.length, 0);
    button.disabled = true;
    try {
      const { ids, refs: numbers } = await UI.api('/admin/incoming', { method: 'POST', body: { received_date: $('incDate').value, entries: rows.map((r) => r.entry) } });
      const refs = numbers.map((r) => number('و', r.year, r.no));
      const failed = [];
      for (let i = 0; i < rows.length; i++) {
        if (!rows[i].files.length) continue;
        try { const r = rows[i]; await upload(ids[i], r.client.id, r.folder, r.uniform ? uniformFiles({ client: r.client, doc: r.entry.subject, period }, r.files) : r.files, prep * r.files.length / fileCount); }
        catch (e) { UI.errToast(e); failed.push(refs[i]); }
      }
      if (failed.length) UI.toast(`${t('inc_upload_partial')} ${failed.join('، ')}`, 'err');
      else UI.toast(`${t('inc_saved_as')} ${refs.length > 2 ? `${refs[0]} ← ${refs[refs.length - 1]}` : refs.join('، ')}`, 'ok');
      $('incRows').innerHTML = '';
      addRow();
      prepFrom = Date.now();
      await load();
    } catch (e) { UI.errToast(e); }
    button.disabled = false;
  }

  async function show(list, allowed) {
    clients = list; perms = allowed;
    await loadStaff();
    fillNames();
    fillGroups($('incGroup'));
    linkGroup('incGroup', 'incQName');
    fillAccountants($('incAccountant'));
    const doc = $('incDoc').value;
    $('incDoc').innerHTML = [['', 'all'], ['yes', 'inc_doc_yes'], ['no', 'inc_doc_no']].map(([v, k]) => `<option value="${v}">${esc(t(k))}</option>`).join('');
    $('incDoc').value = window.Incoming.preset || doc;
    window.Incoming.preset = '';
    if (!bound) {
      bound = true;
      $('incForm').onsubmit = save;
      $('incFilter').onsubmit = (e) => { e.preventDefault(); load(); };
      $('incPrint').onclick = () => window.print();
      $('incDate').value = today();
      $('incDate').onchange = () => [...$('incRows').children].forEach((r) => r.syncName());
      addRow();
    }
    $('incForm').hidden = !perms.upload;
    if (!$('incRows').querySelector('input[type=file]')?.files.length) prepFrom = Date.now();
    load();
  }

  /* --------------------------- daily uploads report --------------------------- */
  let upBound = false;
  let uploads = [];
  const size = (n) => { n = Number(n); return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B'; };

  const KIND_TAG = { incoming: 'blue', completion: 'gold', client: 'green', old: '' };
  const uploadNo = (f) => (f.kind === 'incoming' ? f.entries.map((e) => tagNo(entryNo(e, e.item_no))).join('<br>')
    : f.kind === 'completion' ? tagNo(number('ك', f.ref_year, f.ref_no)) : '—');

  // How many register and completion documents each employee uploaded.
  function renderStaffSummary() {
    const people = new Map();
    for (const f of uploads) {
      if (f.sender_role !== 'admin' || (f.kind !== 'incoming' && f.kind !== 'completion')) continue;
      const p = people.get(f.sender_id) || { name: person(f, 'sender'), incoming: 0, completion: 0 };
      p[f.kind]++;
      people.set(f.sender_id, p);
    }
    const rows = [...people.values()].sort((a, b) => (b.incoming + b.completion) - (a.incoming + a.completion) || a.name.localeCompare(b.name));
    const row = (p, tag) => `<tr>${[p.name, p.incoming, p.completion, p.incoming + p.completion].map((v) => `<${tag}>${esc(v)}</${tag}>`).join('')}</tr>`;
    const sum = (k) => rows.reduce((n, p) => n + p[k], 0);
    $('upStaffCard').hidden = !rows.length;
    $('upStaffTbl').innerHTML = !rows.length ? '' : `<thead><tr>${['employee', 'kind_incoming', 'kind_completion', 'total'].map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((p) => row(p, 'td')).join('')}${rows.length > 1 ? row({ name: t('total'), incoming: sum('incoming'), completion: sum('completion') }, 'th') : ''}</tbody>`;
  }

  async function loadUploads() {
    const filter = { from: $('upFrom').value, to: $('upTo').value, group: $('upGroup').value, name: $('upName').value.trim(), by: $('upBy').value, accountant: $('upAccountant').value, kind: $('upKind').value };
    if (filter.from > filter.to) return UI.toast(t('err_date_range'), 'err');
    try {
      uploads = (await UI.api('/admin/uploads-report?' + new URLSearchParams(filter))).uploads;
      $('upPrintTitle').textContent = t('uploads_report');
      $('upPrintSub').textContent = [
        filter.from === filter.to ? day(filter.from) : `${t('date_from')}: ${day(filter.from)} — ${t('date_to')}: ${day(filter.to)}`,
        filter.group && `${t('central_account')}: ${groupLabel($('upGroup'), filter.group)}`,
        filter.name && `${t('taxpayer_name')}: ${filter.name}`,
        filter.accountant && `${t('accountant')}: ${groupLabel($('upAccountant'), filter.accountant)}`,
        filter.by && `${t('uploaded_by')}: ${groupLabel($('upBy'), filter.by)}`,
        filter.kind && `${t('up_kind')}: ${t('kind_' + filter.kind)}`,
        `${t('uploads_count')}: ${uploads.length}`,
      ].filter(Boolean).join(' — ');
      $('upCount').textContent = `${t('uploads_count')}: ${uploads.length} — ${t('taxpayers_count')}: ${new Set(uploads.map((f) => f.client_id)).size}`;
      $('upEmpty').hidden = uploads.length > 0;
      $('upEmpty').textContent = t('uploads_empty');
      renderStaffSummary();
      const heads = ['upload_time', 'up_kind', 'ref_no', 'central_account', 'taxpayer_name', 'file_name', 'save_place', 'file_size', 'accountant', 'uploaded_by'];
      let current = '';
      $('upTbl').innerHTML = !uploads.length ? '' : `<thead><tr>${heads.map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead><tbody>${uploads.map((f) => {
        const head = f.day === current ? '' : `<tr class="up-day"><td colspan="${heads.length}">${day(f.day)} — ${t('uploads_count')}: ${uploads.filter((x) => x.day === f.day).length}</td></tr>`;
        current = f.day;
        return `${head}<tr><td dir="ltr">${esc(f.time)}</td><td><span class="tag ${KIND_TAG[f.kind]}">${esc(t('kind_' + f.kind))}</span></td><td>${uploadNo(f)}</td><td>${esc(f.group_name || t('client_group_base'))}</td><td>${esc((window.I18N.lang === 'ar' && f.client_name_ar) || f.client_name)}</td>
          <td>${UI.isPreviewable(f.mime) ? `<button type="button" class="inc-link" data-view="${f.id}">${esc(f.name)}</button>` : `<a class="inc-link" href="/api/file/${f.id}/download" download>${esc(f.name)}</a>`}</td>
          <td>${esc(place(f))}</td><td dir="ltr">${size(f.size)}</td><td>${esc(person(f, 'accountant'))}</td><td>${esc(f.sender_role === 'client' || f.sender_role === 'portfolio' ? t('by_client') : person(f, 'sender'))}</td></tr>`;
      }).join('')}</tbody>`;
      $('upTbl').querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => UI.previewFile(uploads.find((f) => f.id === +b.dataset.view))));
    } catch (e) { UI.errToast(e); }
  }

  async function showUploads(list) {
    clients = list;
    await loadStaff();
    fillNames();
    fillGroups($('upGroup'));
    linkGroup('upGroup', 'upName');
    fillAccountants($('upAccountant'));
    fillOptions($('upBy'), [['', t('all')], ['office', t('by_office')], ['client', t('by_client')], ...staffOptions()]);
    fillOptions($('upKind'), [['', t('all')], ...Object.keys(KIND_TAG).map((k) => [k, t('kind_' + k)])]);
    if (!upBound) {
      upBound = true;
      $('upFrom').value = $('upTo').value = today();
      $('upFilter').onsubmit = (e) => { e.preventDefault(); loadUploads(); };
      $('upPrint').onclick = () => window.print();
      $('upToday').onclick = () => { $('upFrom').value = $('upTo').value = today(); loadUploads(); };
    }
    loadUploads();
  }

  window.RegisterKit = { use: (list) => { clients = list; fillNames(); }, fillGroups, linkGroup, label, day, today, uniformFiles, uniformName };
  window.Incoming = { show };
  window.Uploads = { show: showUploads };
})();
