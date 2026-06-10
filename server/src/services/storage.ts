import Database from 'better-sqlite3';
import path from 'path';

let db: Database.Database;

const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'monitor.db');

export function initStorage(): void {
  db = new Database(DB_PATH);

  // Enable WAL mode for better concurrent performance
  db.pragma('journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      app_id TEXT NOT NULL,
      type TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      url TEXT,
      user_agent TEXT,
      session_id TEXT,
      user_id TEXT,
      data TEXT NOT NULL,
      resolved_stack TEXT,
      created_at INTEGER DEFAULT (strftime('%s', 'now'))
    );

    CREATE INDEX IF NOT EXISTS idx_events_app_type ON events(app_id, type);
    CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events(timestamp);
    CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);

    CREATE TABLE IF NOT EXISTS sourcemaps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_id TEXT NOT NULL,
      release TEXT NOT NULL,
      filename TEXT NOT NULL,
      filepath TEXT NOT NULL,
      uploaded_at INTEGER DEFAULT (strftime('%s', 'now')),
      UNIQUE(app_id, release, filename)
    );
  `);
}

export function getDb(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized. Call initStorage() first.');
  }
  return db;
}

export interface StoredEvent {
  id: string;
  app_id: string;
  type: string;
  timestamp: number;
  url: string | null;
  user_agent: string | null;
  session_id: string | null;
  user_id: string | null;
  data: string;
  resolved_stack: string | null;
  created_at: number;
}

export function insertEvent(event: {
  id: string;
  appId: string;
  type: string;
  timestamp: number;
  url?: string;
  userAgent?: string;
  sessionId?: string;
  userId?: string;
  data: unknown;
  resolvedStack?: unknown;
}): void {
  const stmt = getDb().prepare(`
    INSERT OR IGNORE INTO events (id, app_id, type, timestamp, url, user_agent, session_id, user_id, data, resolved_stack)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    event.id,
    event.appId,
    event.type,
    event.timestamp,
    event.url || null,
    event.userAgent || null,
    event.sessionId || null,
    event.userId || null,
    JSON.stringify(event.data),
    event.resolvedStack ? JSON.stringify(event.resolvedStack) : null,
  );
}

export function queryEvents(params: {
  appId?: string;
  type?: string;
  from?: number;
  to?: number;
  limit?: number;
  offset?: number;
}): StoredEvent[] {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (params.appId) {
    conditions.push('app_id = ?');
    values.push(params.appId);
  }
  if (params.type) {
    conditions.push('type = ?');
    values.push(params.type);
  }
  if (params.from) {
    conditions.push('timestamp >= ?');
    values.push(params.from);
  }
  if (params.to) {
    conditions.push('timestamp <= ?');
    values.push(params.to);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = Math.min(params.limit || 50, 200);
  const offset = params.offset || 0;

  const stmt = getDb().prepare(`
    SELECT * FROM events ${where}
    ORDER BY timestamp DESC
    LIMIT ? OFFSET ?
  `);

  return stmt.all(...values, limit, offset) as StoredEvent[];
}

export function insertSourcemap(entry: {
  appId: string;
  release: string;
  filename: string;
  filepath: string;
}): void {
  const stmt = getDb().prepare(`
    INSERT OR REPLACE INTO sourcemaps (app_id, release, filename, filepath)
    VALUES (?, ?, ?, ?)
  `);

  stmt.run(entry.appId, entry.release, entry.filename, entry.filepath);
}

export function getSourcemapPath(appId: string, release: string, filename: string): string | null {
  const stmt = getDb().prepare(`
    SELECT filepath FROM sourcemaps
    WHERE app_id = ? AND release = ? AND filename = ?
  `);

  const row = stmt.get(appId, release, filename) as { filepath: string } | undefined;
  return row?.filepath || null;
}
