/* البحث الفوري في كل البوابة:
   - أي خانة ليها قايمة اقتراحات (datalist) بتعرض النتايج من أول حرف، والحروف المكتوبة بتتلوّن
   - أي قايمة اختيار طويلة (10 اختيارات أو أكتر) بيتحط فوقها خانة بحث بنفس الطريقة
   - البحث مش بيفرّق بين أ/إ/آ/ا ولا ة/ه ولا ى/ي ولا التشكيل
   - في فورم فلاتر التقارير، التقرير بيتحدّث لوحده وانت بتكتب أو لما تختار */
(function () {
  const MIN_OPTIONS = 10, MAX_SHOWN = 60, TYPE_DELAY = 450;
  const t = (k) => (window.__t ? window.__t(k) : k);
  const fold = (s) => String(s ?? '').toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْـ]/g, '');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // كل كلمة في البحث لازم تكون موجودة، بأي ترتيب
  const matches = (text, q) => { const f = fold(text); return fold(q).split(/\s+/).filter(Boolean).every((w) => f.includes(w)); };
  function mark(text, q) {
    const f = fold(text), words = fold(q).split(/\s+/).filter(Boolean);
    const on = new Array(text.length).fill(false);
    // fold بيحذف التشكيل، فبنرجع لمكان الحرف الأصلي
    const map = []; for (let i = 0; i < text.length; i++) if (fold(text[i]).length) map.push(i);
    for (const w of words) { let at = f.indexOf(w); while (at >= 0) { for (let k = at; k < at + w.length; k++) on[map[k]] = true; at = f.indexOf(w, at + w.length); } }
    let out = '', open = false;
    for (let i = 0; i < text.length; i++) { if (on[i] !== open) { out += on[i] ? '<mark>' : '</mark>'; open = on[i]; } out += esc(text[i]); }
    return out + (open ? '</mark>' : '');
  }
  window.UI = Object.assign(window.UI || {}, { fold, searchFold: matches });

  /* ------------------------------ القايمة المنسدلة ----------------------------- */
  let box = null, owner = null, items = [], act = -1;
  function ensureBox() {
    if (box) return box;
    box = document.createElement('div');
    box.className = 'combo-dd'; box.hidden = true; box.setAttribute('role', 'listbox');
    box.addEventListener('mousedown', (e) => { const el = e.target.closest('[data-i]'); if (el) { e.preventDefault(); pick(+el.dataset.i); } });
    document.body.appendChild(box);
    window.addEventListener('scroll', place, true); window.addEventListener('resize', place);
    return box;
  }
  function place() {
    if (!box || box.hidden || !owner) return;
    const r = owner.input.getBoundingClientRect();
    if (!r.width) return close();
    const below = window.innerHeight - r.bottom;
    box.style.width = Math.max(r.width, 220) + 'px';
    box.style.left = Math.min(r.left, window.innerWidth - Math.max(r.width, 220) - 6) + 'px';
    if (below < 200 && r.top > below) { box.style.top = ''; box.style.bottom = (window.innerHeight - r.top + 4) + 'px'; }
    else { box.style.bottom = ''; box.style.top = (r.bottom + 4) + 'px'; }
  }
  function open(c) {
    ensureBox(); owner = c;
    const q = c.query();
    const all = c.options();
    items = (q ? all.filter((o) => matches(o.label + ' ' + (o.hint || ''), q)) : all).slice(0, MAX_SHOWN);
    act = items.length && q ? 0 : -1;
    box.innerHTML = items.length
      ? items.map((o, i) => `<div data-i="${i}" role="option" class="${i === act ? 'act' : ''}${o.selected ? ' sel' : ''}"><span>${mark(o.label, q)}</span>${o.hint ? `<small>${mark(o.hint, q)}</small>` : ''}</div>`).join('')
      : `<div class="none">${esc(t('search_none'))}</div>`;
    box.hidden = false; place();
  }
  function close() { if (box) box.hidden = true; owner = null; items = []; }
  function move(d) {
    if (!items.length) return;
    act = (act + d + items.length) % items.length;
    [...box.children].forEach((el, i) => el.classList.toggle('act', i === act));
    const el = box.children[act]; if (el) el.scrollIntoView({ block: 'nearest' });
  }
  function pick(i) { const c = owner, o = items[i]; close(); if (c && o) c.choose(o); }
  function keys(e, c) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (box && !box.hidden && owner === c) move(e.key === 'ArrowDown' ? 1 : -1); else open(c); e.preventDefault(); }
    else if (e.key === 'Enter' && box && !box.hidden && owner === c && act >= 0) { e.preventDefault(); pick(act); }
    else if (e.key === 'Escape' && box && !box.hidden) { close(); e.stopPropagation(); }
  }

  // فورم فلاتر تقرير؟ (incFilter, missFilter, ...)
  const filterForm = (el) => (el.form && /Filter$/.test(el.form.id) ? el.form : null);
  let typing = 0;
  function refresh(el, now) {
    const f = filterForm(el); if (!f || el.dataset.noAuto) return;
    clearTimeout(typing);
    typing = setTimeout(() => f.requestSubmit(), now ? 0 : TYPE_DELAY);
  }

  /* ----------------------- خانة نص ليها قايمة اقتراحات ------------------------ */
  function enhanceInput(input) {
    const listId = input.getAttribute('list');
    if (!listId || input.dataset.combo) return;
    input.dataset.combo = '1'; input.dataset.list = listId;
    input.removeAttribute('list');                        // من غير القايمة بتاعة المتصفح
    input.setAttribute('autocomplete', 'off');
    const c = {
      input,
      query: () => input.value.trim(),
      options: () => { const dl = document.getElementById(listId); return dl ? [...dl.options].map((o) => ({ label: o.value, hint: o.label && o.label !== o.value ? o.label : '' })) : []; },
      choose: (o) => { input.value = o.label; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); clearTimeout(typing); refresh(input, true); },
    };
    // incoming.js بيملا قايمة الأسماء على حسب الحساب المركزي وقت الـ focus
    input.addEventListener('focus', () => setTimeout(() => open(c), 0));
    input.addEventListener('input', (e) => { if (e.isTrusted) { open(c); refresh(input); } });
    input.addEventListener('keydown', (e) => keys(e, c));
    input.addEventListener('blur', () => setTimeout(() => { if (owner === c) close(); }, 150));
  }

  /* ------------------------ قايمة اختيار طويلة (select) ------------------------ */
  function enhanceSelect(sel) {
    if (sel.dataset.combo || sel.multiple || sel.options.length < MIN_OPTIONS) return;
    sel.dataset.combo = '1';
    const input = document.createElement('input');
    input.type = 'text'; input.className = (sel.className || 'input') + ' combo-in'; input.autocomplete = 'off';
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list');
    const lab = sel.closest('label'); if (lab && !sel.id) input.title = lab.textContent.trim();
    sel.classList.add('combo-hidden'); sel.tabIndex = -1;
    sel.parentNode.insertBefore(input, sel);
    const text = () => { const o = sel.selectedOptions[0]; return o ? o.textContent.trim() : ''; };
    const sync = () => { if (document.activeElement !== input) input.value = text(); input.disabled = sel.disabled; input.placeholder = text() || '—'; };
    // أي كود بيغيّر sel.value مباشرة لازم الخانة تتحدّث معاه
    const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(sel, 'value', { configurable: true, get() { return proto.get.call(this); }, set(v) { proto.set.call(this, v); sync(); } });
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    sel.addEventListener('change', sync);
    sel.addEventListener('invalid', () => input.focus());
    const c = {
      input,
      query: () => (input.value === text() ? '' : input.value.trim()),
      options: () => [...sel.options].filter((o) => !o.hidden && !o.disabled).map((o) => ({ value: o.value, label: o.textContent.trim(), selected: o.selected })),
      choose: (o) => { proto.set.call(sel, o.value); input.value = o.label; sel.dispatchEvent(new Event('change', { bubbles: true })); },
    };
    input.addEventListener('focus', () => { input.select(); open(c); });
    input.addEventListener('input', () => open(c));
    input.addEventListener('keydown', (e) => keys(e, c));
    input.addEventListener('blur', () => setTimeout(() => { if (owner === c) close(); input.value = text(); }, 150));
    sync();
  }

  function scan(root) {
    if (!root.querySelectorAll) return;
    root.querySelectorAll('input[list]').forEach(enhanceInput);
    root.querySelectorAll('select').forEach(enhanceSelect);
  }
  // القوايم بتتملي بعد ما الصفحة تفتح، فبنتابع أي تغيير
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; scan(document); }); };
  function start() { scan(document); new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
