const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');
const config = require('../config/config');

let dbInstance = null;

/**
 * Initializes or returns the singleton SQLite database instance.
 * Enables foreign keys and WAL mode for reliable concurrency.
 */
function getDatabase(customPath) {
  if (dbInstance) {
    return dbInstance;
  }

  const targetPath = customPath || config.dbPath;
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  dbInstance = new sqlite3.Database(targetPath, (err) => {
    if (err) {
      console.error('[DB] Failed to connect to SQLite:', err.message);
    }
  });

  // Enable WAL mode & Foreign Keys
  dbInstance.serialize(() => {
    dbInstance.run('PRAGMA foreign_keys = ON;');
    dbInstance.run('PRAGMA journal_mode = WAL;');
    dbInstance.run('PRAGMA busy_timeout = 5000;');
  });

  return dbInstance;
}

/**
 * Executes a SQL query with run (INSERT, UPDATE, DELETE).
 * Returns { lastID, changes }
 */
function runAsync(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/**
 * Executes a SQL query returning a single row.
 */
function getAsync(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

/**
 * Executes a SQL query returning all matching rows.
 */
function allAsync(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows || []);
    });
  });
}

/**
 * Executes raw multi-statement SQL (e.g., schema creation).
 */
function execAsync(db, sql) {
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

/**
 * Executes a series of operations inside an atomic SQLite transaction.
 * Automatically rolls back on any error.
 */
async function transactionAsync(db, callback) {
  await runAsync(db, 'BEGIN IMMEDIATE TRANSACTION;');
  try {
    const result = await callback(db);
    await runAsync(db, 'COMMIT;');
    return result;
  } catch (error) {
    await runAsync(db, 'ROLLBACK;');
    throw error;
  }
}

/**
 * Initializes the database schema from schema.sql.
 */
async function initSchema(customPath) {
  const db = getDatabase(customPath);
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await execAsync(db, schemaSql);
  return db;
}

/**
 * Closes the active database connection. Useful for test teardowns.
 */
function closeDatabase() {
  return new Promise((resolve) => {
    if (!dbInstance) return resolve();
    dbInstance.close((err) => {
      if (err) console.error('[DB] Error closing database:', err.message);
      dbInstance = null;
      resolve();
    });
  });
}

module.exports = {
  getDatabase,
  runAsync,
  getAsync,
  allAsync,
  execAsync,
  transactionAsync,
  initSchema,
  closeDatabase
};
