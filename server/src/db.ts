import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config, nowIso, ROOT_DIR } from './config.ts';

export type Db = DatabaseSync;

let db: Db | null = null;

const MIGRATIONS_DIR = path.join(ROOT_DIR, 'server', 'migrations');

function applyMigrations(database: Db): void {
  database.exec(
    `CREATE TABLE IF NOT EXISTS _migrations (
       name TEXT PRIMARY KEY,
       applied_at TEXT NOT NULL
     );`,
  );
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const applied = new Set(
    (database.prepare('SELECT name FROM _migrations').all() as { name: string }[]).map((r) => r.name),
  );
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    database.exec('BEGIN');
    try {
      database.exec(sql);
      database.prepare('INSERT INTO _migrations (name, applied_at) VALUES (?, ?)').run(file, nowIso());
      database.exec('COMMIT');
      console.log(`[opencall] applied migration ${file}`);
    } catch (err) {
      database.exec('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
    }
  }
}

/** Open (once) the application database, applying pending migrations. */
export function getDb(): Db {
  if (db) return db;
  const dir = path.dirname(config.databasePath);
  if (dir !== ':memory:') fs.mkdirSync(dir, { recursive: true });
  const database = new DatabaseSync(config.databasePath);
  database.exec('PRAGMA journal_mode = WAL;');
  database.exec('PRAGMA foreign_keys = ON;');
  database.exec('PRAGMA busy_timeout = 5000;');
  applyMigrations(database);
  db = database;
  return database;
}

/** Create an isolated in-memory database for tests. */
export function createTestDb(): Db {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON;');
  applyMigrations(database);
  return database;
}

export function closeDb(): void {
  if (!db) return;
  db.close();
  db = null;
}

/** Run a function inside a write transaction. */
export function transaction<T>(database: Db, fn: () => T): T {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    database.exec('COMMIT');
    return result;
  } catch (err) {
    database.exec('ROLLBACK');
    throw err;
  }
}

/** SQLite stores booleans as integers; normalise on read. */
export const toBool = (v: unknown): boolean => v === 1 || v === true;

/** Parse a JSON column defensively. */
export function jsonArray(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
