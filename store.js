'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

function normalizeDate(value) {
  if (!value) return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function normalizeTimestamp(value) {
  if (!value) return value;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function normalizeAudit(row) {
  return {
    ...row,
    id: Number(row.id),
    at: normalizeTimestamp(row.at)
  };
}

function normalizeTdoAudit(row) {
  return {
    ...row,
    id: Number(row.id),
    record_date: normalizeDate(row.record_date),
    user_id: Number(row.user_id),
    at: normalizeTimestamp(row.at)
  };
}

class PostgresStore {
  constructor({ databaseUrl, caPath, sslDisable = false }) {
    this.mode = 'postgres';
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: sslDisable
        ? false
        : {
            rejectUnauthorized: true,
            ca: fs.readFileSync(caPath, 'utf8')
          },
      max: 5,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000
    });
  }

  async init({ userHash, passwordHash }) {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        user_hash TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        expires_at BIGINT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS patients (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS audit (
        id BIGSERIAL PRIMARY KEY,
        patient_id TEXT,
        action TEXT NOT NULL,
        detail TEXT,
        at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS tdo_audit (
        id BIGSERIAL PRIMARY KEY,
        patient_id TEXT NOT NULL,
        record_date DATE NOT NULL,
        previous_mark TEXT,
        new_mark TEXT,
        user_id INTEGER NOT NULL,
        reason TEXT,
        at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_tdo_audit_patient
        ON tdo_audit (patient_id, id DESC);
    `);

    // The environment is authoritative, so rotating the configured
    // credentials actually takes effect on the next start.
    await this.pool.query(
      `INSERT INTO users (id, user_hash, password_hash)
       VALUES (1, $1, $2)
       ON CONFLICT (id) DO UPDATE
       SET user_hash = EXCLUDED.user_hash,
           password_hash = EXCLUDED.password_hash`,
      [userHash, passwordHash]
    );
    await this.pool.query(
      'DELETE FROM sessions WHERE expires_at <= $1',
      [Date.now()]
    );
  }

  async close() {
    await this.pool.end();
  }

  async getUser() {
    const result = await this.pool.query(
      'SELECT * FROM users WHERE id = 1'
    );
    return result.rows[0] || null;
  }

  async createSession(tokenHash, expiresAt) {
    await this.pool.query(
      'INSERT INTO sessions (token_hash, expires_at) VALUES ($1, $2)',
      [tokenHash, expiresAt]
    );
  }

  async getSession(tokenHash) {
    const result = await this.pool.query(
      'SELECT expires_at FROM sessions WHERE token_hash = $1',
      [tokenHash]
    );
    return result.rows[0] || null;
  }

  async deleteSession(tokenHash) {
    await this.pool.query(
      'DELETE FROM sessions WHERE token_hash = $1',
      [tokenHash]
    );
  }

  async listPatients() {
    const result = await this.pool.query(
      'SELECT id, data FROM patients ORDER BY created_at, id'
    );
    return result.rows.map(row => ({ ...row.data, id: row.id }));
  }

  async createPatient(id, patient) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO patients (id, data) VALUES ($1, $2::jsonb)',
        [id, JSON.stringify(patient)]
      );
      await client.query(
        "INSERT INTO audit (patient_id, action) VALUES ($1, 'create')",
        [id]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async patientExists(id) {
    const result = await this.pool.query(
      'SELECT id FROM patients WHERE id = $1',
      [id]
    );
    return result.rows.length > 0;
  }

  async updatePatient(id, updater) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        'SELECT data FROM patients WHERE id = $1 FOR UPDATE',
        [id]
      );
      if (!result.rows.length) {
        await client.query('ROLLBACK');
        return null;
      }

      const outcome = updater(result.rows[0].data);
      if (!outcome || outcome.changed === false) {
        await client.query('ROLLBACK');
        return outcome;
      }

      await client.query(
        `UPDATE patients
         SET data = $1::jsonb, updated_at = NOW()
         WHERE id = $2`,
        [JSON.stringify(outcome.patient), id]
      );

      if (outcome.tdoAudit) {
        const audit = outcome.tdoAudit;
        await client.query(
          `INSERT INTO tdo_audit
           (patient_id, record_date, previous_mark, new_mark, user_id, reason)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            id,
            audit.date,
            audit.previousMark,
            audit.newMark,
            audit.userId,
            audit.reason
          ]
        );
      }

      if (outcome.audit) {
        await client.query(
          `INSERT INTO audit (patient_id, action, detail)
           VALUES ($1, $2, $3)`,
          [id, outcome.audit.action, outcome.audit.detail || null]
        );
      }

      await client.query('COMMIT');
      return outcome;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {}
      throw error;
    } finally {
      client.release();
    }
  }

  async listTdoHistory(patientId) {
    const result = await this.pool.query(
      `SELECT id, record_date, previous_mark, new_mark, user_id, reason, at
       FROM tdo_audit
       WHERE patient_id = $1
       ORDER BY id DESC
       LIMIT 500`,
      [patientId]
    );
    return result.rows.map(normalizeTdoAudit);
  }

  async listAudit() {
    const result = await this.pool.query(
      'SELECT * FROM audit ORDER BY id DESC LIMIT 150'
    );
    return result.rows.map(normalizeAudit);
  }

  async seedDemoPatient(id, patient) {
    const result = await this.pool.query(
      'SELECT COUNT(*)::int AS total FROM patients'
    );
    if (result.rows[0].total > 0) return false;
    await this.createPatient(id, patient);
    return true;
  }
}

class SqliteStore {
  constructor(databasePath) {
    this.mode = 'local-sqlite';
    this.databasePath = databasePath;

    if (databasePath !== ':memory:') {
      fs.mkdirSync(path.dirname(databasePath), {
        recursive: true,
        mode: 0o700
      });
    }

    // Node's built-in SQLite avoids a native dependency that can fail to
    // install on a fresh machine. It requires Node 22.5 or newer.
    const { DatabaseSync } = require('node:sqlite');
    this.db = new DatabaseSync(databasePath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

    if (databasePath !== ':memory:') {
      try {
        fs.chmodSync(databasePath, 0o600);
      } catch {}
    }
  }

  async init({ userHash, passwordHash }) {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        user_hash TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS patients (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id TEXT,
        action TEXT NOT NULL,
        detail TEXT,
        at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS tdo_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id TEXT NOT NULL,
        record_date TEXT NOT NULL,
        previous_mark TEXT,
        new_mark TEXT,
        user_id INTEGER NOT NULL,
        reason TEXT,
        at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_tdo_audit_patient
        ON tdo_audit (patient_id, id DESC);
    `);

    this.db.prepare(`
      INSERT INTO users (id, user_hash, password_hash)
      VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        user_hash = excluded.user_hash,
        password_hash = excluded.password_hash
    `).run(userHash, passwordHash);

    this.db.prepare(
      'DELETE FROM sessions WHERE expires_at <= ?'
    ).run(Date.now());
  }

  async close() {
    this.db.close();
  }

  async getUser() {
    return this.db.prepare(
      'SELECT * FROM users WHERE id = 1'
    ).get() || null;
  }

  async createSession(tokenHash, expiresAt) {
    this.db.prepare(
      'INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)'
    ).run(tokenHash, expiresAt);
  }

  async getSession(tokenHash) {
    return this.db.prepare(
      'SELECT expires_at FROM sessions WHERE token_hash = ?'
    ).get(tokenHash) || null;
  }

  async deleteSession(tokenHash) {
    this.db.prepare(
      'DELETE FROM sessions WHERE token_hash = ?'
    ).run(tokenHash);
  }

  async listPatients() {
    return this.db.prepare(
      'SELECT id, data FROM patients ORDER BY created_at, id'
    ).all().map(row => ({ ...JSON.parse(row.data), id: row.id }));
  }

  async createPatient(id, patient) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare(
        'INSERT INTO patients (id, data) VALUES (?, ?)'
      ).run(id, JSON.stringify(patient));
      this.db.prepare(
        "INSERT INTO audit (patient_id, action) VALUES (?, 'create')"
      ).run(id);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  async patientExists(id) {
    return Boolean(this.db.prepare(
      'SELECT id FROM patients WHERE id = ?'
    ).get(id));
  }

  async updatePatient(id, updater) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare(
        'SELECT data FROM patients WHERE id = ?'
      ).get(id);
      if (!row) {
        this.db.exec('ROLLBACK');
        return null;
      }

      const outcome = updater(JSON.parse(row.data));
      if (!outcome || outcome.changed === false) {
        this.db.exec('ROLLBACK');
        return outcome;
      }

      this.db.prepare(`
        UPDATE patients
        SET data = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(JSON.stringify(outcome.patient), id);

      if (outcome.tdoAudit) {
        const audit = outcome.tdoAudit;
        this.db.prepare(`
          INSERT INTO tdo_audit
          (patient_id, record_date, previous_mark, new_mark, user_id, reason)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          id,
          audit.date,
          audit.previousMark,
          audit.newMark,
          audit.userId,
          audit.reason
        );
      }

      if (outcome.audit) {
        this.db.prepare(`
          INSERT INTO audit (patient_id, action, detail)
          VALUES (?, ?, ?)
        `).run(
          id,
          outcome.audit.action,
          outcome.audit.detail || null
        );
      }

      this.db.exec('COMMIT');
      return outcome;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {}
      throw error;
    }
  }

  async listTdoHistory(patientId) {
    return this.db.prepare(`
      SELECT id, record_date, previous_mark, new_mark, user_id, reason, at
      FROM tdo_audit
      WHERE patient_id = ?
      ORDER BY id DESC
      LIMIT 500
    `).all(patientId).map(normalizeTdoAudit);
  }

  async listAudit() {
    return this.db.prepare(
      'SELECT * FROM audit ORDER BY id DESC LIMIT 150'
    ).all().map(normalizeAudit);
  }

  async seedDemoPatient(id, patient) {
    const row = this.db.prepare(
      'SELECT COUNT(*) AS total FROM patients'
    ).get();
    if (Number(row.total) > 0) return false;
    await this.createPatient(id, patient);
    return true;
  }
}

module.exports = {
  PostgresStore,
  SqliteStore
};
