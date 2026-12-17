/* Applies the owner's saved page design (from "Page design" in the office panel).
   It only rearranges and relabels what is already on the page; every API keeps
   its own access checks. */
(function () {
  // Blocks each page offers to the editor. sel finds the block; title/sub are
  // the texts the owner can rename.
  const REGISTRY = {
    client: {
      root: '.cli-main',
      blocks: [
        { id: 'hero', sel: '.cli-hero', title: '.cli-eyebrow', sub: '.cli-hero-text > p[data-i18n="cli_hint"]', name_en: 'Welcome banner & numbers', name_ar: 'الترحيب والأرقام', span: 12 },
        { id: 'reports', sel: '#myReports', title: '.sec-head h2', sub: '.sec-head p', name_en: 'My reports', name_ar: 'تقاريري', span: 3 },
        { id: 'files', sel: '.cli-files', title: '.sec-head h2', name_en: 'My files', name_ar: 'ملفاتي', span: 6 },
        { id: 'send', sel: '.cli-send', title: '.sec-head h2', name_en: 'Send documents', name_ar: 'إرسال مستندات', span: 3 },
        { id: 'chat', sel: '.cli-chat', title: '.sec-head h2', sub: '.sec-head p', name_en: 'Daily chat', name_ar: 'المحادثة اليومية', span: 12 },
      ],
    },
    admin: {
      root: '.content',
      blocks: [
        { id: 'stats', sel: '#statsRow', name_en: 'Numbers row', name_ar: 'صف الأرقام', span: 12 },
      ],
      nav: true,
    },
  };
  REGISTRY.staff = REGISTRY.admin;

  const L = { config: null, page: null };
  const lang = () => (window.I18N && window.I18N.lang) || 'en';
  // The other language's text stands in when one is left empty.
  const pick = (o, k) => (lang() === 'ar' ? (o[k + '_ar'] || o[k + '_en'] || '') : (o[k + '_en'] || o[k + '_ar'] || ''));

  function customBlock(b) {
    const el = document.createElement('section');
    el.className = 'card sec lay-note tone-' + (b.tone || 'info');
    el.dataset.layBlock = b.id;
    el.innerHTML = '<div class="sec-head"><h2 dir="auto"></h2></div><div class="lay-note-text" dir="auto"></div>';
    return el;
  }

  function texts() {
    const cfg = L.config, reg = REGISTRY[L.page];
    if (!cfg || !reg) return;
    for (const b of cfg.blocks || []) {
      const el = document.querySelector(`[data-lay-block="${b.id}"]`);
      if (!el) continue;
      if (b.custom) {
        const h = el.querySelector('.sec-head'); const title = pick(b, 'title');
        h.hidden = !title; h.querySelector('h2').textContent = title;
        el.querySelector('.lay-note-text').textContent = pick(b, 'text');
        if (!title && !pick(b, 'text')) el.classList.add('lay-hidden');
        continue;
      }
      const def = reg.blocks.find((d) => d.id === b.id); if (!def) continue;
      for (const k of ['title', 'sub']) {
        const v = pick(b, k); if (!v || !def[k]) continue;
        const t = el.querySelector(def[k]); if (t) t.textContent = v;
      }
    }
    if (reg.nav) for (const n of cfg.nav || []) {
      const v = pick(n, 'label'); if (!v) continue;
      const btn = document.querySelector(`.side-nav .navlink[data-tab="${n.tab}"]`);
      const span = btn && btn.querySelector('span[data-i18n]'); if (span) span.textContent = v;
    }
  }

  function applyBlocks(reg, cfg) {
    const root = document.querySelector(reg.root); if (!root) return;
    const grid = document.createElement('div');
    grid.className = 'lay-grid';
    const list = [...(cfg.blocks || [])];
    // Blocks added to the page after the layout was saved still show, at the end.
    for (const d of reg.blocks) if (!list.find((b) => b.id === d.id)) list.push({ id: d.id, span: d.span });
    for (const b of list) {
      let el;
      if (b.custom) el = customBlock(b);
      else { const d = reg.blocks.find((x) => x.id === b.id); el = d && document.querySelector(d.sel); }
      if (!el) continue;
      el.dataset.layBlock = b.id;
      el.style.setProperty('--span', b.span || 12);
      if (b.height) { el.style.height = b.height + 'px'; el.style.overflow = 'auto'; }
      el.classList.toggle('lay-hidden', !!b.hidden);
      grid.appendChild(el);
    }
    root.insertBefore(grid, root.firstChild);
    // The old wrapper is empty now.
    root.querySelectorAll(':scope > .cli-grid').forEach((w) => { if (!w.children.length) w.remove(); });
    document.body.classList.add('has-layout');
  }

  function applyNav(cfg) {
    const nav = document.querySelector('.side-nav'); if (!nav || !(cfg.nav || []).length) return;
    // Order inside each heading group.
    const groups = [];
    let cur = null;
    for (const el of [...nav.children]) {
      if (el.classList.contains('navgroup')) { cur = { head: el, links: [] }; groups.push(cur); }
      else if (cur && el.classList.contains('navlink')) cur.links.push(el);
    }
    const pos = new Map(cfg.nav.map((n, i) => [n.tab, i]));
    for (const g of groups) {
      const sorted = [...g.links].sort((a, b) => (pos.has(a.dataset.tab) ? pos.get(a.dataset.tab) : 999) - (pos.has(b.dataset.tab) ? pos.get(b.dataset.tab) : 999));
      let after = g.head;
      for (const l of sorted) { after.after(l); after = l; }
    }
    for (const n of cfg.nav) {
      const btn = nav.querySelector(`.navlink[data-tab="${n.tab}"]`);
      if (btn) btn.classList.toggle('lay-hidden', !!n.hidden);
    }
    navHeads();
  }

  // A heading hides when every page under it is hidden.
  function navHeads() {
    document.querySelectorAll('.side-nav .navgroup').forEach((g) => {
      let n = g.nextElementSibling, any = false;
      while (n && !n.classList.contains('navgroup')) { if (!n.hidden && !n.classList.contains('lay-hidden')) any = true; n = n.nextElementSibling; }
      g.hidden = !any;
    });
    // If the open page was hidden, open the first one still showing.
    const active = document.querySelector('.side-nav .navlink.active');
    if (active && active.classList.contains('lay-hidden')) {
      const next = [...document.querySelectorAll('.side-nav .navlink')].find((b) => !b.hidden && !b.classList.contains('lay-hidden'));
      if (next) next.click();
    }
  }

  async function load() {
    try {
      const r = await window.UI.api('/my-layout', { csrf: false, busy: false });
      L.page = r.page; L.config = r.layout;
      const reg = REGISTRY[L.page];
      if (!reg || !L.config) return;
      applyBlocks(reg, L.config);
      if (reg.nav) applyNav(L.config);
      texts();
    } catch (e) { /* the page still works with its default look */ }
  }

  // Keep renamed texts when the language is switched.
  if (window.I18N) {
    const orig = window.I18N.apply;
    window.I18N.apply = function () { const r = orig.apply(this, arguments); try { texts(); } catch (e) {} return r; };
  }

  window.Layout = { REGISTRY, load, navHeads };
})();
