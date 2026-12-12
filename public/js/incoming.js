/* Incoming register (دفتر الوارد): record entries and report by taxpayer and date range */
(function () {
  const t = window.__t, UI = window.UI;
  const esc = UI.esc;
  const $ = (id) => document.getElementById(id);
  let entries = [];
  let applied = { name: '', from: '', to: '' }; // filter behind the rows on screen
  let bound = false;

  const day = (iso) => iso.split('-').reverse().join('/');
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

  async function load() {
    const filter = { name: $('incQName').value.trim(), from: $('incFrom').value, to: $('incTo').value };
    if (filter.from && filter.to && filter.from > filter.to) return UI.toast(t('err_date_range'), 'err');
    try {
      entries = (await UI.api('/admin/incoming?' + new URLSearchParams(filter))).entries;
      applied = filter;
      render();
    } catch (e) { UI.errToast(e); }
  }

  function render() {
    $('incPrintTitle').textContent = t('incoming_report');
    $('incPrintSub').textContent = [
      applied.name && `${t('taxpayer_name')}: ${applied.name}`,
      applied.from && `${t('date_from')}: ${day(applied.from)}`,
      applied.to && `${t('date_to')}: ${day(applied.to)}`,
      `${t('entries_count')}: ${entries.length}`,
    ].filter(Boolean).join(' — ');
    $('incEmpty').hidden = entries.length > 0;
    $('incEmpty').textContent = t('incoming_empty');
    $('incTbl').innerHTML = !entries.length ? '' : `<thead><tr>${['incoming_no', 'received_date', 'taxpayer_name', 'incoming_subject', 'incoming_notes', 'recorded_by'].map((k) => `<th>${esc(t(k))}</th>`).join('')}<th class="inc-noprint"></th></tr></thead><tbody>${entries.map((r) => `
      <tr><td>${r.id}</td><td>${day(r.received_date)}</td><td>${esc(r.taxpayer_name)}</td><td>${esc(r.subject)}</td><td>${esc(r.notes)}</td><td>${esc(r.created_by_name || '—')}</td>
      <td class="inc-noprint">${r.can_delete ? `<button class="iconbtn danger" type="button" data-del="${r.id}" title="${esc(t('incoming_delete'))}">${UI.icon('trash')}</button>` : ''}</td></tr>`).join('')}</tbody>`;
    $('incTbl').querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!(await UI.confirmBox(t('incoming_delete_confirm')))) return;
      try { await UI.api('/admin/incoming/' + b.dataset.del, { method: 'DELETE' }); await load(); }
      catch (e) { UI.errToast(e); }
    }));
  }

  async function save(event) {
    event.preventDefault();
    const button = $('incSave');
    const body = { taxpayer_name: $('incName').value.trim(), received_date: $('incDate').value, subject: $('incSubject').value.trim(), notes: $('incNotes').value.trim() };
    button.disabled = true;
    try {
      await UI.api('/admin/incoming', { method: 'POST', body });
      UI.toast(t('saved'), 'ok');
      $('incName').value = $('incSubject').value = $('incNotes').value = '';
      await load();
    } catch (e) { UI.errToast(e); }
    button.disabled = false;
  }

  function show(clients, canAdd) {
    if (!bound) {
      bound = true;
      $('incForm').onsubmit = save;
      $('incFilter').onsubmit = (e) => { e.preventDefault(); load(); };
      $('incPrint').onclick = () => window.print();
      $('incDate').value = today();
    }
    $('incForm').hidden = !canAdd;
    const names = new Set(clients.map((c) => (window.I18N.lang === 'ar' && c.name_ar) || c.name));
    $('incNames').innerHTML = [...names].map((n) => `<option value="${esc(n)}"></option>`).join('');
    load();
  }

  window.Incoming = { show };
})();
