import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({ ...config.db, connectionLimit: 8, charset: 'utf8mb4', dateStrings: true, supportBigNumbers: true });
export const q = async (sql, args = [], c = pool) => (await c.query(sql, args))[0];
export const one = async (sql, args, c) => (await q(sql, args, c))[0];
export async function tx(work) {
  const c = await pool.getConnection();
  try { await c.beginTransaction(); const r = await work(c); await c.commit(); return r; }
  catch (e) { await c.rollback(); throw e; }
  finally { c.release(); }
}

/* Times are milliseconds since 1970. Each entry runs once; add new ones to the end. */
const MIGRATIONS = [[
  `CREATE TABLE players (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL, mobile CHAR(10) NOT NULL, email VARCHAR(190) NULL, pw_hash VARCHAR(100) NOT NULL, created BIGINT NOT NULL,
    dob DATE NULL, gender VARCHAR(10) NOT NULL DEFAULT '', contact CHAR(10) NOT NULL, emergency VARCHAR(10) NOT NULL DEFAULT '',
    address VARCHAR(300) NOT NULL DEFAULT '', city VARCHAR(80) NOT NULL DEFAULT '', state VARCHAR(60) NOT NULL DEFAULT '',
    photo_v INT UNSIGNED NOT NULL DEFAULT 0, category VARCHAR(20) NOT NULL DEFAULT '',
    kyc_status ENUM('none','pending','failed','verified') NOT NULL DEFAULT 'none', kyc_ref VARCHAR(50) NULL, kyc_consent BIGINT NULL,
    kyc_last4 CHAR(4) NULL, kyc_name VARCHAR(150) NULL, kyc_at BIGINT NULL, kyc_reason VARCHAR(300) NULL,
    pay_status ENUM('none','pending','failed','paid') NOT NULL DEFAULT 'none',
    app ENUM('draft','submitted','correction','approved','rejected') NOT NULL DEFAULT 'draft', note VARCHAR(500) NOT NULL DEFAULT '',
    submitted BIGINT NULL, decided BIGINT NULL, last_decision TEXT NULL,
    UNIQUE KEY mobile (mobile), UNIQUE KEY email (email), KEY app (app, submitted), KEY created (created), KEY kyc (kyc_last4, dob)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE photos (player_id INT UNSIGNED PRIMARY KEY, data MEDIUMBLOB NOT NULL, FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE) ENGINE=InnoDB`,
  `CREATE TABLE payments (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, player_id INT UNSIGNED NOT NULL, order_id VARCHAR(45) NOT NULL UNIQUE, session_id VARCHAR(400) NULL,
    status ENUM('created','pending','failed','paid') NOT NULL DEFAULT 'created', closed TINYINT NOT NULL DEFAULT 0, ref VARCHAR(80) NOT NULL DEFAULT '',
    amount INT NOT NULL, created BIGINT NOT NULL, updated BIGINT NOT NULL,
    KEY player (player_id, created), KEY sweep (closed, created), FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE notifications (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, player_id INT UNSIGNED NOT NULL, t BIGINT NOT NULL, title VARCHAR(120) NOT NULL, body VARCHAR(600) NOT NULL, tone VARCHAR(10) NOT NULL, seen TINYINT NOT NULL DEFAULT 0, KEY player (player_id, t), FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE admins (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, email VARCHAR(190) NOT NULL UNIQUE, pw_hash VARCHAR(100) NOT NULL, totp VARCHAR(200) NOT NULL, totp_step BIGINT NOT NULL DEFAULT 0, active TINYINT NOT NULL DEFAULT 0, created BIGINT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE sessions (token CHAR(64) PRIMARY KEY, kind ENUM('player','admin','code') NOT NULL, owner INT UNSIGNED NOT NULL, expires BIGINT NOT NULL, KEY expires (expires), KEY owner (kind, owner)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE audit (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, t BIGINT NOT NULL, who VARCHAR(190) NOT NULL, text VARCHAR(800) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE throttle (k CHAR(64) PRIMARY KEY, n INT NOT NULL, resets BIGINT NOT NULL, KEY resets (resets)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE counters (yr INT PRIMARY KEY, n INT NOT NULL) ENGINE=InnoDB`,
]];
export async function migrate() {
  const c = await pool.getConnection();
  try {
    await c.query(`SELECT GET_LOCK('kcc_migrate', 30)`); // several app processes may start together
    await c.query('CREATE TABLE IF NOT EXISTS migrations (id INT PRIMARY KEY)');
    const done = new Set((await c.query('SELECT id FROM migrations'))[0].map((r) => r.id));
    for (const [i, steps] of MIGRATIONS.entries()) if (!done.has(i)) { for (const s of steps) await c.query(s); await c.query('INSERT INTO migrations VALUES (?)', [i]); }
  } finally { await c.query(`SELECT RELEASE_LOCK('kcc_migrate')`).catch(() => {}); c.release(); }
}
