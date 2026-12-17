'use strict';

// Page layouts made in the owner's "Page design" editor.
// A layout only changes how a page looks (order, width, height, titles, hidden
// blocks, notice blocks). It never changes what data a page loads: every API
// keeps its own access checks, so a client still sees only their own files.

const PAGES = ['client', 'admin', 'staff'];
const TARGETS = ['all', 'groups', 'users'];
const TONES = ['plain', 'info', 'gold', 'warn'];
const ID_RE = /^[a-z][a-z0-9_-]{0,39}$/;

const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max);
const int = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

function sanitizeConfig(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const seen = new Set();
  const blocks = [];
  for (const b of (Array.isArray(cfg.blocks) ? cfg.blocks : []).slice(0, 60)) {
    if (!b || typeof b !== 'object' || !ID_RE.test(String(b.id || '')) || seen.has(b.id)) continue;
    seen.add(b.id);
    const out = {
      id: b.id,
      span: int(b.span, 1, 12, 12),
      height: int(b.height, 0, 3000, 0),
      hidden: !!b.hidden,
      title_en: str(b.title_en, 200),
      title_ar: str(b.title_ar, 200),
      sub_en: str(b.sub_en, 300),
      sub_ar: str(b.sub_ar, 300),
    };
    if (b.custom) {
      out.custom = true;
      out.text_en = str(b.text_en, 4000);
      out.text_ar = str(b.text_ar, 4000);
      out.tone = TONES.includes(b.tone) ? b.tone : 'info';
    }
    blocks.push(out);
  }
  const navSeen = new Set();
  const nav = [];
  for (const n of (Array.isArray(cfg.nav) ? cfg.nav : []).slice(0, 60)) {
    if (!n || typeof n !== 'object' || !ID_RE.test(String(n.tab || '')) || navSeen.has(n.tab)) continue;
    navSeen.add(n.tab);
    nav.push({ tab: n.tab, hidden: !!n.hidden, label_en: str(n.label_en, 80), label_ar: str(n.label_ar, 80) });
  }
  return { blocks, nav };
}

function sanitizeLayout(body, existing) {
  const b = body && typeof body === 'object' ? body : {};
  const page = b.page !== undefined ? b.page : existing && existing.page;
  if (!PAGES.includes(page)) return { error: 'invalid_page' };
  const target = b.target !== undefined ? b.target : (existing ? existing.target : 'all');
  if (!TARGETS.includes(target)) return { error: 'invalid_target' };
  if (page === 'admin' && target !== 'all') return { error: 'invalid_target' };
  if (target === 'groups' && page !== 'client') return { error: 'invalid_target' };
  const ids = b.target_ids !== undefined ? b.target_ids : (existing ? existing.target_ids : []);
  const targetIds = target === 'all' ? [] : [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 5000);
  if (target !== 'all' && !targetIds.length) return { error: 'no_targets' };
  return {
    page,
    name: str(b.name !== undefined ? b.name : existing && existing.name, 120).trim(),
    target,
    target_ids: targetIds,
    config: sanitizeConfig(b.config !== undefined ? b.config : existing && existing.config),
    active: b.active !== undefined ? !!b.active : (existing ? !!existing.active : true),
  };
}

// The most specific active layout wins: named people, then their group, then everyone.
async function resolveFor(db, user, ownerFlag) {
  if (!user) return null;
  let page;
  if (user.role === 'client') page = 'client';
  else if (user.role === 'admin') page = ownerFlag ? 'admin' : 'staff';
  else return null;
  const row = await db.get(
    `SELECT l.id, l.config FROM page_layouts l
      WHERE l.page=$1 AND l.active
        AND (l.target='all'
             OR (l.target='users' AND $2 = ANY(l.target_ids))
             OR (l.target='groups' AND (SELECT group_id FROM users WHERE id=$2) = ANY(l.target_ids)))
      ORDER BY CASE l.target WHEN 'users' THEN 0 WHEN 'groups' THEN 1 ELSE 2 END, l.updated_at DESC
      LIMIT 1`, [page, user.id]);
  return row ? { page, id: row.id, config: row.config } : { page, id: null, config: null };
}

module.exports = { PAGES, sanitizeConfig, sanitizeLayout, resolveFor };
