/* Client dashboard: own files (read/download) + mailbox to send documents to the office */
(function () {
  const t = window.__t, UI = window.UI;
  const esc = UI.esc;

  let me = null;
  let files = [], sent = [];
  let q = '', folderSel = '';
  let pending = [];
  const selectedFolders = new Set();
  const selectedFiles = new Set();
  let chatMessages = [];
  let folders = [];
  const RECENT = 8;

  const state = { ready: false };

  async function init() {
    try { await UI.boot('client'); } catch { return; }
    UI.bindTopActions();
    await UI.loadBrand();
    // Multi-company owner who has not picked a company yet: show the picker only.
    if (window.APP.user.role === 'portfolio') { UI.finishPageLoad && UI.finishPageLoad(); window.Portfolio.open(); return; }
    if (window.APP.portfolio) setupCompanySwitch();
    setupTopBar();
    await window.Layout.load();
    await refresh();
    state.ready = true;
    window.__onLangChange = () => { UI.loadBrand(); render(); renderSent(); renderPending(); labelCompanySwitch(); renderReport(); renderChat(); labelTop(); };
  }


  /* ------------------------------ top bar ------------------------------ */
  function setupTopBar() {
    const btn = document.getElementById('userBtn'), drop = document.getElementById('userDrop');
    const close = () => { drop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.onclick = (e) => { e.stopPropagation(); drop.hidden = !drop.hidden; btn.setAttribute('aria-expanded', String(!drop.hidden)); };
    document.addEventListener('click', (e) => { if (!drop.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    drop.querySelectorAll('button').forEach((b) => b.addEventListener('click', close));
    labelTop();
  }
  function labelTop() {
    const u = window.APP.user || {}, ar = window.I18N.lang === 'ar';
    const nm = (ar && u.name_ar) ? u.name_ar : (u.name || '');
    document.getElementById('topName').textContent = nm;
    const words = nm.replace(/[-_]/g, ' ').trim().split(/\s+/).filter(Boolean);
    document.getElementById('topAv').textContent = words.slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  }

  function setupCompanySwitch() {
    const btn = document.getElementById('companySwitch'); if (!btn) return;
    btn.hidden = false;
    document.body.classList.add('has-company-switch');
    btn.onclick = () => window.Portfolio.open({ closable: true });
    labelCompanySwitch();
  }
  function labelCompanySwitch() {
    const u = window.APP.user, owner = window.APP.portfolio; if (!owner) return;
    const ar = window.I18N.lang === 'ar';
    document.getElementById('csName').textContent = ar && u.name_ar ? u.name_ar : u.name;
    document.getElementById('csMono').textContent = String(u.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    const v = document.getElementById('pfViewing');
    if (v) { v.hidden = false; v.textContent = `${t('viewing_as')} ${ar && owner.name_ar ? owner.name_ar : owner.name}`; }
  }

  async function refresh() {
    try {
      const d = await UI.api('/me');
      me = d.user; files = d.files || []; sent = d.sent || []; folders = orderFolders(d.folders || []); files = orderFilesByFolder(files, folders);
      await loadChat();
      render(); renderSent();
    } catch (e) { UI.errToast(e); }
    loadReport();
  }

  /* ------------------------------ my reports ------------------------------ */
  // نفس تقرير ملف الممول بتاع المكتب، والسيرفر بيرجّع بيانات العميل اللي داخل بس
  let report = null;
  const repOpenAll = { need: false, exp: false };
  function repTab(name) {
    document.querySelectorAll('#myReports [data-rtab]').forEach((b) => b.classList.toggle('on', b.dataset.rtab === name));
    document.getElementById('repNeed').hidden = name !== 'need';
    document.getElementById('repExp').hidden = name !== 'exp';
  }
  document.querySelectorAll('#myReports [data-rtab]').forEach((b) => (b.onclick = () => repTab(b.dataset.rtab)));
  const goReports = (name) => { repTab(name); const el = document.getElementById('myReports'); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); };
  document.getElementById('kpiNeeded').onclick = () => goReports('need');
  document.getElementById('kpiExp').onclick = () => goReports('exp');
  const dmy = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
  async function loadReport() {
    try { report = await UI.api('/me/report', { csrf: false }); } catch (e) { report = null; return; }
    renderReport();
  }
  function renderReport() {
    if (!report) return;
    const c = report.clients[0], x = c.totals, soonDays = report.alert_days || 30;
    const exps = report.expiries || [];
    const expiring = exps.filter((e) => e.days_left <= soonDays).length;
    document.getElementById('stComplete').textContent = x.complete + '%';
    document.getElementById('stNeeded').textContent = x.needed;
    document.getElementById('stExpiring').textContent = expiring;
    document.getElementById('repRing').style.setProperty('--p', x.complete);
    document.getElementById('repPct').textContent = x.complete + '%';
    document.getElementById('repMeterSub').textContent = `${x.legal_have} / ${x.legal_total} ${t('rep_legal')}`;

    const LIMIT = 5;
    const li = (dot, title, sub, pill) => `<li><span class="rep-dot ${dot}"></span><div class="rep-main"><b>${esc(title)}</b>${sub ? `<small>${sub}</small>` : ''}</div>${pill || ''}</li>`;
    const more = (n, key) => n > LIMIT ? `<li class="rep-more"><button type="button" class="linkbtn" data-more="${key}">${esc(repOpenAll[key] ? t('rep_show_less') : `${t('rep_show_all')} (${n})`)}</button></li>` : '';
    const cut = (list, key) => (repOpenAll[key] ? list : list.slice(0, LIMIT));

    const expEl = document.getElementById('repExp');
    expEl.innerHTML = exps.length ? cut(exps, 'exp').map((e) => {
      const st = e.days_left < 0 ? ['no', t('rep_exp_expired')] : e.days_left <= soonDays ? ['soon', t('rep_exp_soon')] : ['ok', t('rep_exp_valid')];
      const left = e.days_left >= 0 && e.days_left <= soonDays ? ` · ${e.days_left} ${esc(t('rep_days_left'))}` : '';
      return li(st[0], e.doc_name, dmy(e.expires_on) + left, `<span class="fr-st ${st[0]}">${esc(st[1])}</span>`);
    }).join('') + more(exps.length, 'exp') : `<li class="rep-empty">${esc(t('rep_exp_none'))}</li>`;

    const need = c.needed || [];
    document.getElementById('repNeedCount').textContent = need.length || '';
    document.getElementById('repExpCount').textContent = expiring || '';
    const needEl = document.getElementById('repNeed');
    needEl.innerHTML = need.length
      ? cut(need, 'need').map((r) => li('no', r.label, r.year || '')).join('') + more(need.length, 'need')
      : `<li class="rep-empty good">✓ ${esc(t('needed_none'))}</li>`;
    document.querySelectorAll('#myReports [data-more]').forEach((b) => (b.onclick = () => { repOpenAll[b.dataset.more] = !repOpenAll[b.dataset.more]; renderReport(); }));
    document.getElementById('repOpen').disabled = false;
    document.getElementById('repPrint').disabled = false;
    document.getElementById('repArNote').hidden = window.I18N.lang === 'ar';
  }
  function reportHtml() { return window.FileReport.documentHtml(report, true); }
  function openReport() {
    if (!report) return;
    UI.openModal(`<div class="modal-head"><div><h2>${esc(t('rep_full_report'))}</h2></div>
        <div style="display:flex;gap:8px"><button class="btn ghost sm" id="repModalPrint">${esc(t('rep_print_report'))}</button><button class="iconbtn" id="repModalClose">${UI.icon('x')}</button></div></div>
      <div class="cli-report-doc">${reportHtml()}</div>`, { wide: true });
    document.getElementById('repModalClose').onclick = () => UI.closeModal();
    document.getElementById('repModalPrint').onclick = printReport;
  }
  function printReport() {
    if (!report) return;
    const box = document.getElementById('myReportPrint');
    box.innerHTML = reportHtml();
    document.body.classList.add('print-report');
    window.print();
  }
  window.addEventListener('afterprint', () => document.body.classList.remove('print-report'));
  document.getElementById('repOpen').onclick = openReport;
  document.getElementById('repPrint').onclick = printReport;


  function orderFolders(list) {
    const byParent = new Map();
    list.forEach(f => { const key = f.parent_id == null ? 'root' : String(f.parent_id); if (!byParent.has(key)) byParent.set(key, []); byParent.get(key).push(f); });
    for (const arr of byParent.values()) arr.sort((a,b) => (Number(a.sort_order)||0)-(Number(b.sort_order)||0) || String(a.name).localeCompare(String(b.name)));
    const out=[];
    function walk(parent){ const key=parent==null?'root':String(parent); for(const f of (byParent.get(key)||[])){ out.push(f); walk(f.id); } }
    walk(null); return out;
  }
  function orderFilesByFolder(list, folderList) {
    const rank=new Map(folderList.map((f,i)=>[String(f.id),i]));
    return [...list].sort((a,b)=>(rank.get(String(a.folder_id)) ?? 999999)-(rank.get(String(b.folder_id)) ?? 999999) || String(a.name).localeCompare(String(b.name)));
  }

  const myName = () => (window.I18N.lang === 'ar' && me && me.name_ar) ? me.name_ar : (me ? me.name : '');

  function directChildFolders(parentId) {
    const pid = parentId == null ? null : String(parentId);
    return folders
      .filter((f) => (f.parent_id == null ? null : String(f.parent_id)) === pid)
      .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) || String(a.name).localeCompare(String(b.name)));
  }

  function directFiles(parentId) {
    const pid = parentId == null ? null : String(parentId);
    return files
      .filter((f) => (f.folder_id == null ? null : String(f.folder_id)) === pid)
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }

  // Files inside a folder and all its subfolders (only what the client can see).
  function deepCount(id) {
    const ids = new Set([String(id)]);
    let grew = true;
    while (grew) { grew = false; for (const f of folders) if (f.parent_id != null && ids.has(String(f.parent_id)) && !ids.has(String(f.id))) { ids.add(String(f.id)); grew = true; } }
    return files.filter((x) => x.folder_id != null && ids.has(String(x.folder_id))).length;
  }
  const folderPath = (id) => { const out = []; let cur = folders.find((x) => Number(x.id) === Number(id)); while (cur) { out.unshift(cur); cur = cur.parent_id == null ? null : folders.find((x) => Number(x.id) === Number(cur.parent_id)); } return out; };

  function folderCardHtml(f) {
    const n = deepCount(f.id);
    const sel = selectedFolders.has(Number(f.id));
    return `
      <div class="fold-card${sel ? ' sel' : ''}" data-folder-open="${esc(f.id)}" role="button" tabindex="0" title="${esc(f.name)}">
        <input type="checkbox" class="fold-check client-folder-select" data-folder-select="${esc(f.id)}" ${sel ? 'checked' : ''} aria-label="${esc(t('select_all'))}">
        <div class="fold-ic">${UI.icon('folder')}</div>
        <div class="fold-main"><b>${esc(f.name)}</b><small>${n ? `${n} ${esc(t('folder_files'))}` : esc(t('folder_empty'))}</small></div>
        <a class="fold-dl" href="/api/folder/${f.id}/download" download title="${esc(t('download'))}">${UI.icon('download')}</a>
      </div>`;
  }

  function fileRowHtml(f, withPath) {
    const where = withPath && f.folder_id ? folderPath(f.folder_id).map((x) => x.name).join(' / ') : '';
    return `
      <div class="frow file-row${selectedFiles.has(Number(f.id)) ? ' sel' : ''}" data-id="${f.id}">
        <input type="checkbox" class="client-file-select" data-file-select="${f.id}" ${selectedFiles.has(Number(f.id)) ? 'checked' : ''}>
        <div class="f-ico">${UI.icon('file')}</div>
        <div class="f-main">
          <div class="f-name" title="${esc(f.name)}">${esc(f.name)}</div>
          <div class="f-meta">${where ? `${esc(where)} · ` : ''}${esc(window.I18N.fmtDate(f.created_at))} · ${window.I18N.fmtSize(f.size)}</div>
        </div>
        <div class="row-acts">
          ${UI.isPreviewable(f.mime) ? `<button type="button" class="iconbtn" data-preview="${f.id}" title="${esc(t('preview'))}">${UI.icon('eye')}</button>` : ''}
          <a class="iconbtn" href="/api/file/${f.id}/download" download title="${esc(t('download'))}">${UI.icon('download')}</a>
        </div>
      </div>`;
  }

  function wireFolderRows(root = document) {
    root.querySelectorAll('[data-folder-open]').forEach((card) => {
      const go = () => { folderSel = card.dataset.folderOpen; q = ''; document.getElementById('mySearch').value = ''; render(); };
      card.onclick = (e) => { if (e.target.closest('input,a')) return; go(); };
      card.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    });
    root.querySelectorAll('.client-folder-select').forEach(cb=>cb.onchange=()=>{const id=Number(cb.dataset.folderSelect);cb.checked?selectedFolders.add(id):selectedFolders.delete(id);render();});
    root.querySelectorAll('.client-file-select').forEach(cb=>cb.onchange=()=>{const id=Number(cb.dataset.fileSelect);cb.checked?selectedFiles.add(id):selectedFiles.delete(id);render();});
    root.querySelectorAll('[data-preview]').forEach((b) => { b.onclick = () => { const f = files.find((x) => Number(x.id) === Number(b.dataset.preview)); if (f) UI.previewFile(f); }; });
  }

  function renderClientSelectionBar(){
    const el=document.getElementById('clientSelectionBar'); if(!el)return; const n=selectedFolders.size+selectedFiles.size; el.hidden=!n;
    document.querySelector('.cli-files').classList.toggle('selecting', n > 0);
    if(!n)return;
    el.innerHTML=`<span><b>${n}</b> ${esc(t('selected'))}</span><span class="selection-actions"><button class="btn ghost sm" id="clientBulkDownload">${UI.icon('download')} ${esc(t('download_selected'))}</button><button class="btn ghost sm" id="clientClearSelection">${esc(t('clear_selection'))}</button></span>`;
    document.getElementById('clientClearSelection').onclick=()=>{selectedFolders.clear();selectedFiles.clear();render();};
    document.getElementById('clientBulkDownload').onclick=()=>{location.href='/api/client/download-selected?folder_ids='+encodeURIComponent(JSON.stringify([...selectedFolders]))+'&file_ids='+encodeURIComponent(JSON.stringify([...selectedFiles]));};
  }

  function renderCrumbs(searching) {
    const el = document.getElementById('myCrumbs');
    const path = folderSel ? folderPath(folderSel) : [];
    const parts = [`<button type="button" class="crumb${!path.length && !searching ? ' on' : ''}" data-crumb="">${esc(t('all'))}</button>`]
      .concat(path.map((f, i) => `<span class="crumb-sep">/</span><button type="button" class="crumb${i === path.length - 1 && !searching ? ' on' : ''}" data-crumb="${f.id}">${esc(f.name)}</button>`));
    if (searching) parts.push(`<span class="crumb-sep">/</span><span class="crumb on">${esc(t('search_results'))}</span>`);
    el.innerHTML = parts.join('');
    el.querySelectorAll('[data-crumb]').forEach((b) => (b.onclick = () => { folderSel = b.dataset.crumb; q = ''; document.getElementById('mySearch').value = ''; render(); }));
  }

  function render() {
    if (!me) return;
    document.getElementById('meName').textContent = myName();
    document.getElementById('stCount').textContent = files.length;
    if (folderSel && !folders.some((f) => String(f.id) === String(folderSel))) folderSel = '';

    const selectedParent = folderSel ? Number(folderSel) : null;
    const searching = q.trim().length > 0;
    renderCrumbs(searching);
    // While searching, look across every folder (not just the one open).
    const shownFolders = searching
      ? folders.filter((f) => UI.searchMatch([f.name], q))
      : directChildFolders(selectedParent);
    let shown, title;
    if (searching) { shown = files.filter((f) => UI.searchMatch([f.name, f.folder], q)); title = t('search_results'); }
    else if (selectedParent == null) { shown = [...files].sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))).slice(0, RECENT); title = t('recent_files'); }
    else { shown = directFiles(selectedParent); title = t('files_here'); }

    const grid = document.getElementById('myFolders');
    grid.innerHTML = shownFolders.map(folderCardHtml).join('');
    grid.hidden = !shownFolders.length;
    const head = document.getElementById('myFilesHead');
    head.hidden = !shown.length;
    document.getElementById('myFilesTitle').textContent = title;
    const box = document.getElementById('myFiles');
    box.innerHTML = shown.map((f) => fileRowHtml(f, searching || selectedParent == null)).join('');

    const selectAllBox = document.getElementById('selectAllClientItems');
    const ids = shown.map((f) => Number(f.id));
    selectAllBox.checked = ids.length > 0 && ids.every((id) => selectedFiles.has(id));
    selectAllBox.indeterminate = !selectAllBox.checked && ids.some((id) => selectedFiles.has(id));
    selectAllBox.onchange = () => { ids.forEach((id) => (selectAllBox.checked ? selectedFiles.add(id) : selectedFiles.delete(id))); render(); };

    const empty = document.getElementById('myEmpty');
    if (!shownFolders.length && !shown.length) {
      empty.hidden = false;
      empty.innerHTML = `<div class="big"><svg viewBox="0 0 24 24" width="34" height="34"><path fill="currentColor" d="M6 2h8l4 4v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm7 1.5V7h3.5L13 3.5ZM7 12h10v1.6H7V12Zm0 3.4h10V17H7v-1.6Z"/></svg></div>${esc(files.length ? t('all_files_empty') : t('no_files_client'))}`;
    } else empty.hidden = true;
    wireFolderRows(document.querySelector('.cli-files'));
    renderClientSelectionBar();
  }

  function renderSent() {
    const el = document.getElementById('sentList');
    if (!sent.length) { el.innerHTML = `<li class="muted" style="border-style:dashed">${esc(t('no_sent'))}</li>`; return; }
    el.innerHTML = sent.map((s) => `
      <li data-id="${s.id}">
        ${UI.icon('upload')}
        <span class="nm" title="${esc(s.name)}">${esc(s.name)}</span>
        <span class="when">${esc(window.I18N.fmtDate(s.created_at))}</span>
        ${s.is_read
          ? `<span class="tag green">${esc(t('sent_read'))}</span>`
          : `<span class="tag gold">${esc(t('sent_pending'))}</span><button class="iconbtn danger" data-rm="${s.id}" title="${esc(t('remove'))}">${UI.icon('trash')}</button>`}
      </li>`).join('');
    el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => {
      if (!(await UI.confirmBox(t('remove_sent_confirm')))) return;
      try { await UI.api('/me/sent/' + b.dataset.rm, { method: 'DELETE' }); UI.toast(t('deleted'), 'ok'); refresh(); }
      catch (e) { UI.errToast(e); refresh(); }
    }));
  }

  /* ------------------------------ send mailbox ------------------------------ */
  const sendWrap = document.getElementById('sendWrap');
  const openSend = () => { sendWrap.hidden = false; document.body.classList.add('no-scroll'); setTimeout(() => document.getElementById('sendDrop').focus(), 50); };
  const closeSend = () => { sendWrap.hidden = true; document.body.classList.remove('no-scroll'); };
  document.getElementById('openSend').onclick = openSend;
  document.getElementById('closeSend').onclick = closeSend;
  sendWrap.addEventListener('click', (e) => { if (e.target === sendWrap) closeSend(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sendWrap.hidden) closeSend(); });
  const drop = document.getElementById('sendDrop');
  const input = document.getElementById('sendInput');
  UI.wireDropzone(drop, input, (fl) => {
    const ok = UI.clientCheckFiles(fl);
    for (const f of ok) {
      if (pending.some((p) => p.name === f.name && p.size === f.size)) continue;
      pending.push(f);
    }
    renderPending();
  });

  function renderPending() {
    const ul = document.getElementById('pendList');
    ul.innerHTML = pending.map((f, i) => `
      <li><span>${UI.icon('file')}</span><span class="nm" title="${esc(f.name)}">${esc(f.name)}</span>
      <span class="muted">${window.I18N.fmtSize(f.size)}</span><button class="rm" data-i="${i}" title="${esc(t('remove'))}">✕</button></li>`).join('');
    ul.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { pending.splice(+b.dataset.i, 1); renderPending(); }));
    document.getElementById('sendBtn').disabled = pending.length === 0;
    const badge = document.getElementById('sendBadge'); badge.hidden = !pending.length; badge.textContent = pending.length;
  }

  document.getElementById('sendBtn').onclick = async () => {
    if (!pending.length) return;
    const btn = document.getElementById('sendBtn');
    btn.disabled = true;
    const fd = new FormData();
    for (const f of pending) fd.append('files', f);
    const note = document.getElementById('sendNote').value.trim();
    if (note) fd.append('note', note);
    try {
      await UI.api('/me/send', { method: 'POST', body: fd, loadingMessage: t('uploading') });
      UI.toast(t('send_ok'), 'ok');
      pending = []; renderPending();
      closeSend();
      document.getElementById('sendNote').value = '';
      refresh();
    } catch (e) { UI.errToast(e); }
    btn.disabled = pending.length === 0;
  };

  document.getElementById('mySearch').addEventListener('input', (e) => { q = e.target.value; render(); });

  /* ------------------------------ floating chat ------------------------------ */
  const chatPanel = document.getElementById('chatPanel'), chatFab = document.getElementById('chatFab');
  const seenKey = () => 'chatSeen:' + (me ? me.id : '');
  async function loadChat(silent){ try{ const d=await UI.api('/chat/'+me.id,{csrf:false,busy:false}); chatMessages=d.messages||[]; renderChat(); }catch(e){ if(!silent) UI.errToast(e); } }
  function renderChat(){
    const el=document.getElementById('chatList'); if(!el||!me)return;
    el.innerHTML=chatMessages.length?chatMessages.map(m=>{const mine=m.sender_role==='client';const sender=mine?myName():(window.I18N.lang==='ar'&&m.sender_name_ar?m.sender_name_ar:(m.sender_name||t('office_panel')));return `<div class="chat-msg${mine?' mine':''}"><b>${esc(sender)}</b><div>${esc(m.message)}</div><small>${esc(window.I18N.fmtDate(m.created_at))}</small></div>`;}).join(''):`<div class="muted chat-empty">${esc(t('no_messages_today'))}</div>`;
    el.scrollTop=el.scrollHeight;
    const seen=Number(localStorage.getItem(seenKey())||0);
    if(!chatPanel.hidden) markSeen();
    const unread=chatPanel.hidden?chatMessages.filter(m=>m.sender_role!=='client'&&Number(m.id)>seen).length:0;
    const badge=document.getElementById('chatBadge'); badge.hidden=!unread; badge.textContent=unread;
  }
  function markSeen(){ const last=chatMessages.reduce((n,m)=>Math.max(n,Number(m.id)||0),0); if(last) localStorage.setItem(seenKey(),String(last)); }
  function toggleChat(open){ chatPanel.hidden=!open; chatFab.classList.toggle('open',open); if(open){ markSeen(); renderChat(); document.getElementById('chatInput').focus(); } }
  chatFab.onclick=()=>toggleChat(chatPanel.hidden);
  document.getElementById('chatClose').onclick=()=>toggleChat(false);
  document.getElementById('chatSend').onclick=async()=>{const input=document.getElementById('chatInput');const message=input.value.trim();if(!message)return;try{await UI.api('/chat/'+me.id,{method:'POST',body:{message},loadingMessage:t('sending')});input.value='';await loadChat();}catch(e){UI.errToast(e);}};
  document.getElementById('chatInput').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('chatSend').click();});
  setInterval(()=>{ if(me&&!document.hidden) loadChat(true); }, 60000);

  init();
})();
