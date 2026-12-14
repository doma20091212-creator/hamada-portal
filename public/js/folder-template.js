/* Standard folders: one editable layout, applied to the chosen taxpayers */
(function () {
  const t = window.__t, UI = window.UI;
  const esc = UI.esc;
  const label = (c) => (window.I18N.lang === 'ar' && c.name_ar) || c.name;
  const thisYear = () => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric' }).format(new Date()));

  async function open(clients) {
    let data;
    try { data = await UI.api('/admin/folder-template?year=' + thisYear()); } catch (e) { return UI.errToast(e); }
    let running = false, stop = false;
    let status = new Map(data.clients.map((c) => [c.id, c.missing]));
    const list = clients.filter((c) => status.has(c.id)).sort((a, b) => label(a).localeCompare(label(b)));
    const picked = new Set();
    const results = new Map();
    const groups = new Map(list.filter((c) => c.group_id).map((c) => [String(c.group_id), c.group_name]));

    const { box, wrap } = UI.openModal(`<h2>${esc(t('ft_title'))}</h2><p class="sub">${esc(t('ft_hint'))}</p>
      <h3>1. ${esc(t('ft_layout'))}</h3>
      <div data-x="rows"></div>
      <div class="ft-bar" data-x="edit" ${data.can_edit ? '' : 'hidden'}><button type="button" class="btn ghost sm" data-x="add">+ ${esc(t('ft_add'))}</button><button type="button" class="btn primary sm" data-x="save" hidden>${esc(t('ft_save'))}</button></div>
      <h3>2. ${esc(t('ft_choose'))}</h3>
      <div class="inc-filters">
        <label class="field"><span>${esc(t('central_account'))}</span><select class="input" data-x="group"><option value="">${esc(t('all'))}</option>${[...groups].map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}<option value="none">${esc(t('client_group_base'))}</option></select></label>
        <label class="field"><span>${esc(t('ft_year'))}</span><select class="input" data-x="year">${[-2, -1, 0, 1].map((d) => thisYear() + d).map((y) => `<option ${y === thisYear() ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
      </div>
      <label class="check ft-all"><input type="checkbox" data-x="all"><b>${esc(t('ft_all'))}</b></label>
      <div class="ft-clients" data-x="clients"></div>
      <p class="muted" data-x="progress" aria-live="polite"></p>
      <div class="modal-foot"><button type="button" class="btn ghost" data-x="close">${esc(t('close'))}</button><button type="button" class="btn primary" data-x="apply"></button></div>`, { wide: true });
    const x = (n) => box.querySelector(`[data-x=${n}]`);
    const year = () => x('year').value;

    /* layout editor */
    let dirty = false;
    function addRow(f) {
      const row = document.createElement('div');
      row.className = 'ft-row';
      const off = data.can_edit ? '' : 'disabled';
      row.innerHTML = `<input class="input" data-f="name" maxlength="60" value="${esc(f.name)}" placeholder="${esc(t('inc_folder_name'))}" aria-label="${esc(t('inc_folder_name'))}" ${off}>
        <input class="input" data-f="subs" maxlength="600" value="${esc(f.subs.join('، '))}" placeholder="${esc(t('ft_subs'))}" aria-label="${esc(t('ft_subs'))}" ${off}>
        <label class="check"><input type="checkbox" data-f="yearly" ${f.yearly ? 'checked' : ''} ${off}> ${esc(t('ft_yearly'))}</label>
        ${data.can_edit ? `<button type="button" class="iconbtn danger" title="${esc(t('ft_remove'))}" aria-label="${esc(t('ft_remove'))}">${UI.icon('x')}</button>` : ''}`;
      row.oninput = changed;
      const del = row.querySelector('button');
      if (del) del.onclick = () => { row.remove(); changed(); };
      x('rows').append(row);
      return row;
    }
    function changed() { dirty = true; x('save').hidden = false; draw(); }
    const read = () => [...x('rows').children].map((r) => ({
      name: r.querySelector('[data-f=name]').value.trim(),
      subs: r.querySelector('[data-f=subs]').value.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
      yearly: r.querySelector('[data-f=yearly]').checked,
    })).filter((f) => f.name);

    async function refresh(keepResults) {
      const asked = year();
      try {
        const d = await UI.api('/admin/folder-template?year=' + asked);
        if (year() !== asked) return;
        status = new Map(d.clients.map((c) => [c.id, c.missing]));
        if (keepResults !== true) results.clear();
        draw();
      } catch (e) { UI.errToast(e); }
    }

    /* taxpayers */
    const shown = () => list.filter((c) => !x('group').value || (x('group').value === 'none' ? !c.group_id : String(c.group_id) === x('group').value));
    const todo = () => shown().filter((c) => picked.has(c.id) && status.get(c.id) > 0);

    function draw() {
      const rows = shown();
      x('clients').innerHTML = rows.map((c) => {
        const missing = status.get(c.id);
        const tag = results.get(c.id) === 'fail' ? ['red', t('ft_failed')] : missing ? ['gold', `${t('ft_missing')}: ${missing}`] : ['green', t('ft_complete')];
        return `<label class="check"><input type="checkbox" value="${c.id}" ${picked.has(c.id) ? 'checked' : ''} ${running || !missing ? 'disabled' : ''}><span class="ft-name">${esc(label(c))}</span><span class="tag ${tag[0]}">${esc(tag[1])}</span></label>`;
      }).join('') || `<p class="muted">${esc(t('no_clients'))}</p>`;
      x('clients').querySelectorAll('input').forEach((i) => (i.onchange = () => { if (i.checked) picked.add(+i.value); else picked.delete(+i.value); draw(); }));
      const open_ = rows.filter((c) => status.get(c.id) > 0);
      x('all').checked = open_.length > 0 && open_.every((c) => picked.has(c.id));
      x('all').disabled = running || !open_.length;
      const n = todo().length;
      x('apply').textContent = running ? t('ft_stop') : `${t('ft_apply')} (${n})`;
      x('apply').disabled = running ? stop : dirty || !n;
      if (!running && dirty) x('progress').textContent = t('ft_save_first');
      else if (!running && x('progress').textContent === t('ft_save_first')) x('progress').textContent = '';
      box.querySelectorAll('.ft-row input, .ft-row button, [data-x=edit] button, [data-x=group], [data-x=year], [data-x=close]').forEach((el) => { el.disabled = running || (!data.can_edit && !!el.closest('.ft-row')); });
    }

    async function apply() {
      if (running) { stop = true; draw(); return; }
      const queue = todo();
      const total = queue.reduce((s, c) => s + status.get(c.id), 0);
      if (!(await UI.confirmBox(t('ft_confirm', { clients: queue.length, folders: total }), false))) return;
      if (running || !box.isConnected) return; // closed or started while confirming
      running = true; stop = false;
      wrap.classList.add('noclose');
      const y = year();
      let done = 0, created = 0, failed = 0;
      for (const c of queue) {
        if (stop) break;
        x('progress').textContent = `${t('ft_working')} ${done + failed + 1} / ${queue.length} — ${label(c)}`;
        draw();
        try {
          const r = await UI.api(`/admin/clients/${c.id}/apply-template`, { method: 'POST', body: { year: y }, busy: false });
          created += r.created; done++;
          status.set(c.id, 0); results.delete(c.id); picked.delete(c.id);
        } catch (e) {
          failed++; results.set(c.id, 'fail');
          UI.errToast(e);
          // Drive or the connection is down: the rest would fail the same way.
          if (['drive_auth_failed', 'net'].includes(e.code)) break;
        }
      }
      running = false;
      wrap.classList.remove('noclose');
      if (!box.isConnected) return;
      x('progress').textContent = `${t('ft_done')}: ${done} — ${t('ft_created')}: ${created}${failed ? ` — ${t('ft_failed')}: ${failed}` : ''}`;
      draw();
      if (failed) await refresh(true); // a failed taxpayer may have received some folders
    }

    data.template.forEach(addRow);
    x('add').onclick = () => { addRow({ name: '', subs: [], yearly: false }).querySelector('input').focus(); changed(); };
    x('save').onclick = async () => {
      try {
        const r = await UI.api('/admin/folder-template', { method: 'PUT', body: { template: read() } });
        x('rows').innerHTML = '';
        r.template.forEach(addRow);
        dirty = false; x('save').hidden = true;
        UI.toast(t('saved'), 'ok');
        await refresh();
      } catch (e) { UI.errToast(e); }
    };
    x('group').onchange = draw;
    x('year').onchange = () => refresh();
    x('all').onchange = () => { shown().forEach((c) => { if (x('all').checked && status.get(c.id) > 0) picked.add(c.id); else picked.delete(c.id); }); draw(); };
    x('close').onclick = () => UI.closeModal();
    x('apply').onclick = apply;
    draw();
  }

  window.FolderTemplate = { open };
})();
