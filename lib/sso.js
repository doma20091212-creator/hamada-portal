'use strict';
// Sign-in handoff with the office task manager (its SQL side is sql/sso.sql there).
// Codes are single-use and expire after five minutes.
const { db } = require('./db');

const LINK_KEY = 'sso.link_key';
const TASKS_URL = 'sso.tasks_url';

async function rpc(cfg, name, body) {
  const url = process.env.TASKS_SUPABASE_URL || cfg.supabase_url;
  const key = process.env.TASKS_SUPABASE_KEY || cfg.supabase_key;
  const r = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

const getSetting = async (key) => (await db.get(`SELECT value FROM portal_settings WHERE key=$1`, [key]))?.value || '';
const setSetting = (key, value) => db.run(`INSERT INTO portal_settings(key,value) VALUES($1,$2)
  ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()`, [key, value]);

function cleanUrl(v, allowHttp) {
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) return '';
    return u.origin + u.pathname;
  } catch { return ''; }
}

/** Task manager -> portal. Returns the matching office account, or { error }. */
async function signIn(cfg, code, allowHttp) {
  const needKey = !(await getSetting(LINK_KEY));
  const who = await rpc(cfg, 'app_sso_redeem', { p_code: code, p_need_key: needKey });
  if (!who) return { error: 'sso_expired' };
  if (who.is_gm) {
    if (who.key) await setSetting(LINK_KEY, who.key);
    const url = cleanUrl(who.return_url, allowHttp);
    if (url) await setSetting(TASKS_URL, url);
  }
  // The general manager opens the owner account. Everyone else is matched by
  // email, and never to the owner or to a client account.
  const user = who.sole_gm
    ? await db.get(`SELECT * FROM users WHERE role='admin' AND is_owner=1 ORDER BY id LIMIT 1`)
    : await db.get(`SELECT * FROM users WHERE role='admin' AND lower(email)=$1 AND (is_owner=0 OR $2)`, [who.email, !!who.is_gm]);
  if (!user) return { error: 'sso_no_account' };
  if (!user.active) return { error: 'account_disabled' };
  return { user };
}

/** Portal -> task manager. Returns the address to open, or { error }. */
async function tasksLink(cfg, user) {
  const [key, url] = [await getSetting(LINK_KEY), await getSetting(TASKS_URL)];
  if (!key || !url) return { error: 'tasks_not_linked' };
  const r = await rpc(cfg, 'app_sso_from_portal', { p_key: key, p_email: user.email, p_owner: !!user.is_owner });
  if (r.error === 'not_linked') {
    await db.run(`DELETE FROM portal_settings WHERE key=$1`, [LINK_KEY]); // the next visit by the general manager sets a new one
    return { error: 'tasks_not_linked' };
  }
  if (r.error) return { error: 'tasks_no_account' };
  return { url: `${url}#sso=${r.code}` };
}

module.exports = { signIn, tasksLink };
