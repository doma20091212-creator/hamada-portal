'use strict';
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  max: 5,
  keepAlive: true,
  connectionTimeoutMillis: 15000,
});
// Neon drops idle connections; pg re-emits that on the pool, and an unhandled
// 'error' event would terminate the process. The pool discards the dead client itself.
pool.on('error', (err) => console.error('[db] idle client error:', err.message));

async function initDb() {
  // Neon can occasionally reset an idle/new TLS connection. Retry startup a few times
  // so a transient ECONNRESET does not crash the whole portal.
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await pool.query('SELECT 1');
      lastError = null;
      break;
    } catch (e) {
      lastError = e;
      if (attempt === 5) throw e;
      const delay = attempt * 1000;
      console.warn(`[db] Connection attempt ${attempt}/5 failed (${e.code || e.message}); retrying in ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('admin','client')),
      name TEXT NOT NULL,
      name_ar TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      must_change INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      is_owner INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_owner INTEGER NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS client_groups (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS group_id INTEGER REFERENCES client_groups(id) ON DELETE SET NULL;
    -- Drive folder that holds this client's standard folders, so 40 clients don't
    -- fill the Drive root with identically named folders.
    ALTER TABLE users ADD COLUMN IF NOT EXISTS drive_folder_id TEXT;
    CREATE INDEX IF NOT EXISTS idx_users_group ON users(group_id);

    CREATE TABLE IF NOT EXISTS folders (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      drive_id TEXT NOT NULL UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(client_id,parent_id,name)
    );

    -- Office-only folder: hidden from the client together with everything inside it.
    ALTER TABLE folders ADD COLUMN IF NOT EXISTS staff_only BOOLEAN NOT NULL DEFAULT FALSE;

    CREATE TABLE IF NOT EXISTS files (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      inbox INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      stored TEXT NOT NULL UNIQUE,
      size BIGINT NOT NULL DEFAULT 0,
      mime TEXT NOT NULL DEFAULT '',
      folder TEXT NOT NULL DEFAULT '',
      folder_id INTEGER,
      note TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_files_client ON files(client_id, inbox);
    CREATE INDEX IF NOT EXISTS idx_files_inbox ON files(inbox, is_read);
    CREATE INDEX IF NOT EXISTS idx_files_sender ON files(sender_id);
    ALTER TABLE files ADD COLUMN IF NOT EXISTS folder_id INTEGER;
    CREATE INDEX IF NOT EXISTS idx_files_folder ON files(folder_id);

    CREATE TABLE IF NOT EXISTS admin_permissions (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      permission_key TEXT NOT NULL,
      granted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(admin_id, permission_key)
    );
    CREATE INDEX IF NOT EXISTS idx_admin_permissions_active ON admin_permissions(admin_id, permission_key, starts_at, expires_at);

    CREATE TABLE IF NOT EXISTS admin_client_access (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      granted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(admin_id, client_id)
    );
    CREATE INDEX IF NOT EXISTS idx_admin_client_access_active ON admin_client_access(admin_id, client_id, starts_at, expires_at);

    CREATE TABLE IF NOT EXISTS client_folder_access (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      granted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(client_id, folder_id)
    );
    CREATE INDEX IF NOT EXISTS idx_client_folder_access_client ON client_folder_access(client_id, folder_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGSERIAL PRIMARY KEY,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL DEFAULT '',
      entity_id TEXT,
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id BIGSERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sender_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      sender_role TEXT NOT NULL CHECK (sender_role IN ('admin','client')),
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_chat_day ON chat_messages(client_id, created_at DESC);
    -- Multi-company accounts: one login (role 'portfolio') linked to several client companies,
    -- each of which keeps its own separate login.
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','client','portfolio'));
    CREATE TABLE IF NOT EXISTS portfolio_clients (
      portfolio_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (portfolio_id, client_id)
    );
    CREATE INDEX IF NOT EXISTS idx_portfolio_clients_client ON portfolio_clients(client_id);

    -- When an admin opened the client's message in the Messages page; NULL = unread.
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;
    CREATE INDEX IF NOT EXISTS idx_chat_unread ON chat_messages(client_id) WHERE sender_role='client' AND read_at IS NULL;

    CREATE TABLE IF NOT EXISTS file_notes (
      id BIGSERIAL PRIMARY KEY,
      file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
      author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      note TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_file_notes_file ON file_notes(file_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS file_note_reads (
      note_id BIGINT NOT NULL REFERENCES file_notes(id) ON DELETE CASCADE,
      admin_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY(note_id, admin_id)
    );

    CREATE INDEX IF NOT EXISTS idx_file_note_reads_admin ON file_note_reads(admin_id, note_id);

    -- Incoming register (دفتر الوارد): documents the office received from a taxpayer.
    -- The name is stored as written, so an entry survives if the client account is removed.
    CREATE TABLE IF NOT EXISTS incoming_register (
      id SERIAL PRIMARY KEY,
      client_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      taxpayer_name TEXT NOT NULL,
      received_date DATE NOT NULL,
      subject TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_incoming_date ON incoming_register(received_date);

    -- Portal documents attached to an incoming entry. Removing either side only drops the link.
    CREATE TABLE IF NOT EXISTS incoming_files (
      incoming_id INTEGER NOT NULL REFERENCES incoming_register(id) ON DELETE CASCADE,
      file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (incoming_id, file_id)
    );
    CREATE INDEX IF NOT EXISTS idx_incoming_files_file ON incoming_files(file_id);
    CREATE INDEX IF NOT EXISTS idx_files_created ON files(created_at);

    -- Yearly serial numbers: و-2026-0015 for register entries, ك-2026-0042 for documents uploaded
    -- straight to a client's folder. The counter only moves forward, so a deleted number is never reused.
    CREATE TABLE IF NOT EXISTS register_counters (
      kind TEXT NOT NULL CHECK (kind IN ('incoming','completion')),
      year INTEGER NOT NULL,
      last INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (kind, year)
    );
    ALTER TABLE incoming_register ADD COLUMN IF NOT EXISTS ref_year INTEGER;
    ALTER TABLE incoming_register ADD COLUMN IF NOT EXISTS ref_no INTEGER;
    ALTER TABLE incoming_register ADD COLUMN IF NOT EXISTS last_item INTEGER NOT NULL DEFAULT 0;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_incoming_ref ON incoming_register(ref_year, ref_no);
    ALTER TABLE incoming_files ADD COLUMN IF NOT EXISTS item_no INTEGER;
    ALTER TABLE files ADD COLUMN IF NOT EXISTS ref_year INTEGER;
    ALTER TABLE files ADD COLUMN IF NOT EXISTS ref_no INTEGER;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_files_ref ON files(ref_year, ref_no);
    -- Files already here when numbering started stay unnumbered; every later file is born with false.
    ALTER TABLE files ADD COLUMN IF NOT EXISTS legacy BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE files ALTER COLUMN legacy SET DEFAULT FALSE;

    -- The accountant in charge of a client's file.
    ALTER TABLE users ADD COLUMN IF NOT EXISTS accountant_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

    -- Required documents that do not apply to a client (e.g. a sole trader has no articles).
    CREATE TABLE IF NOT EXISTS client_doc_exempt (
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      doc_key TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (client_id, doc_key)
    );

    CREATE TABLE IF NOT EXISTS client_expiries (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      doc_name TEXT NOT NULL,
      expires_on DATE NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_client_expiries_date ON client_expiries(expires_on);

    -- Work report: minutes an employee spent on each upload, and when they were active each day.
    ALTER TABLE files ADD COLUMN IF NOT EXISTS prep_sec REAL;
    ALTER TABLE files ADD COLUMN IF NOT EXISTS upload_sec REAL;
    CREATE TABLE IF NOT EXISTS staff_activity (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      day DATE NOT NULL,
      first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, day)
    );

    CREATE TABLE IF NOT EXISTS page_layouts (
      id SERIAL PRIMARY KEY,
      page TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      target TEXT NOT NULL DEFAULT 'all',
      target_ids INTEGER[] NOT NULL DEFAULT '{}',
      config JSONB NOT NULL DEFAULT '{}',
      active BOOLEAN NOT NULL DEFAULT TRUE,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS portal_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // Convert legacy text folders into portal folders. Existing files are not deleted or moved.
  const legacy = await pool.query(`SELECT DISTINCT f.client_id,f.folder,u.name AS client_name FROM files f JOIN users u ON u.id=f.client_id WHERE f.inbox=0 AND f.folder<>'' AND f.folder_id IS NULL`);
  for (const row of legacy.rows) {
    let folder = (await pool.query(`SELECT id FROM folders WHERE client_id=$1 AND parent_id IS NULL AND name=$2 LIMIT 1`, [row.client_id,row.folder])).rows[0];
    if (!folder) {
      try {
        const driveId=(await require('./drive').createFolder(`${row.client_name} - ${row.folder}`)).id;
        folder=(await pool.query(`INSERT INTO folders(client_id,parent_id,name,sort_order,drive_id) VALUES($1,NULL,$2,(SELECT COALESCE(MAX(sort_order),0)+1 FROM folders WHERE client_id=$1 AND parent_id IS NULL),$3) RETURNING id`,[row.client_id,row.folder,driveId])).rows[0];
      } catch(e) { console.error('[db] legacy folder migration:',e.message); continue; }
    }
    await pool.query(`UPDATE files SET folder_id=$1 WHERE client_id=$2 AND folder=$3 AND folder_id IS NULL`,[folder.id,row.client_id,row.folder]);
  }

  const defaults = {
    'brand.name_en': process.env.BRAND_NAME_EN || 'Hamada Ahmed Ali',
    'brand.name_ar': process.env.BRAND_NAME_AR || 'حمادة أحمد علي',
    'brand.tagline_en': process.env.BRAND_TAGLINE_EN || 'Accounting, Auditing and Taxation',
    'brand.tagline_ar': process.env.BRAND_TAGLINE_AR || 'للمحاسبة والمراجعة والضرائب'
  };
  for (const [key,value] of Object.entries(defaults)) await pool.query(`INSERT INTO portal_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING`,[key,value]);

  // One-time content update: carry existing installs from the old default brand
  // name/tagline to the new one. Only touches rows still holding the old text,
  // so a value someone already customized via Portal Settings is left alone.
  const renames = [
    ['brand.name_en', 'Hamada Ahmed Ali', 'Hamada Ahmed Ali for Accounting'],
    ['brand.name_ar', 'حمادة أحمد علي', 'حمادة أحمد علي للمحاسبة والمراجعة'],
    ['brand.tagline_en', 'Accounting, Auditing and Taxation', 'Accounting & Auditing — Client Documents Portal'],
    ['brand.tagline_ar', 'للمحاسبة والمراجعة والضرائب', 'المحاسبة والمراجعة — بوابة مستندات العملاء'],
  ];
  for (const [key, next, prev] of renames) {
    await pool.query(`UPDATE portal_settings SET value=$1, updated_at=NOW() WHERE key=$2 AND value=$3`, [next, key, prev]);
  }

  // The first existing admin is the permanent owner. This is additive and does not alter clients/files.
  await pool.query(`
    UPDATE users SET is_owner=1
    WHERE id=(SELECT id FROM users WHERE role='admin' ORDER BY id ASC LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM users WHERE role='admin' AND is_owner=1);
  `);

  await numberMissing();
}

async function nextRef(tx, kind, year) {
  const r = await tx.query(`INSERT INTO register_counters(kind, year, last) VALUES($1,$2,1)
    ON CONFLICT (kind, year) DO UPDATE SET last=register_counters.last+1 RETURNING last`, [kind, year]);
  return r.rows[0].last;
}

// Give a completion number to office uploads that are not part of any register entry.
async function numberCompletions(tx, fileIds) {
  const { rows } = await tx.query(`
    SELECT f.id, EXTRACT(YEAR FROM f.created_at AT TIME ZONE 'Africa/Cairo')::int AS year
    FROM files f JOIN users s ON s.id=f.sender_id AND s.role='admin'
    WHERE ($1::int[] IS NULL OR f.id=ANY($1::int[])) AND NOT f.legacy AND f.ref_no IS NULL AND f.inbox=0
      AND NOT EXISTS (SELECT 1 FROM incoming_files i WHERE i.file_id=f.id)
    ORDER BY f.id FOR UPDATE OF f`, [fileIds]);
  for (const f of rows) {
    await tx.query(`UPDATE files SET ref_year=$1, ref_no=$2 WHERE id=$3`, [f.year, await nextRef(tx, 'completion', f.year), f.id]);
  }
}

// Number the entries recorded before numbering existed (oldest date first). Later starts find nothing to do.
async function numberMissing() {
  await db.transaction(async (tx) => {
    await tx.query(`LOCK TABLE register_counters IN EXCLUSIVE MODE`);
    await tx.query(`
      WITH todo AS (
        SELECT id, EXTRACT(YEAR FROM received_date)::int AS year,
               ROW_NUMBER() OVER (PARTITION BY EXTRACT(YEAR FROM received_date) ORDER BY received_date, id) AS n
        FROM incoming_register WHERE ref_no IS NULL)
      UPDATE incoming_register r SET ref_year=todo.year, ref_no=todo.n + COALESCE((SELECT last FROM register_counters k WHERE k.kind='incoming' AND k.year=todo.year), 0)
      FROM todo WHERE r.id=todo.id`);
    await tx.query(`
      INSERT INTO register_counters(kind, year, last) SELECT 'incoming', ref_year, MAX(ref_no) FROM incoming_register WHERE ref_no IS NOT NULL GROUP BY ref_year
      ON CONFLICT (kind, year) DO UPDATE SET last=GREATEST(register_counters.last, EXCLUDED.last)`);
    await tx.query(`
      WITH todo AS (SELECT incoming_id, file_id, ROW_NUMBER() OVER (PARTITION BY incoming_id ORDER BY file_id) AS n FROM incoming_files WHERE item_no IS NULL)
      UPDATE incoming_files i SET item_no=todo.n + r.last_item FROM todo, incoming_register r
      WHERE r.id=todo.incoming_id AND i.incoming_id=todo.incoming_id AND i.file_id=todo.file_id`);
    await tx.query(`
      UPDATE incoming_register r SET last_item=x.m FROM (SELECT incoming_id, MAX(item_no) AS m FROM incoming_files GROUP BY incoming_id) x
      WHERE x.incoming_id=r.id AND x.m>r.last_item`);
    await numberCompletions(tx, null);
  });
}

const db = {
  async get(text, params = []) { const r = await pool.query(text, params); return r.rows[0] || undefined; },
  async all(text, params = []) { const r = await pool.query(text, params); return r.rows; },
  async run(text, params = []) { return pool.query(text, params); },
  async transaction(fn) {
    const client = await pool.connect();
    try { await client.query('BEGIN'); const result = await fn({ query: (text, params=[]) => client.query(text, params) }); await client.query('COMMIT'); return result; }
    catch (e) { await client.query('ROLLBACK'); throw e; }
    finally { client.release(); }
  }
};

module.exports = { db, initDb, nextRef, numberCompletions };
