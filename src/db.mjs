// The ledger: one SQLite file on this computer. No packages.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const HOME = process.env.FOUNDER_ENGINE_HOME || join(homedir(), 'founder-engine-data')
mkdirSync(HOME, { recursive: true, mode: 0o700 })
export const db = new DatabaseSync(join(HOME, 'ledger.db'))
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS founders(id TEXT PRIMARY KEY, name TEXT, linkedin TEXT UNIQUE, data TEXT, stage TEXT, since TEXT, due TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS facts(id INTEGER PRIMARY KEY, founder TEXT, kind TEXT, fact TEXT, url TEXT, by TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS scores(id INTEGER PRIMARY KEY, founder TEXT, kind TEXT, call TEXT, preset TEXT, items TEXT, score REAL, confidence REAL, priority REAL, reasons TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, founder TEXT, step TEXT, channel TEXT, subject TEXT, body TEXT, claims TEXT, note TEXT, status TEXT, created TEXT, sent TEXT, final TEXT);
CREATE TABLE IF NOT EXISTS meetings(id TEXT PRIMARY KEY, founder TEXT, status TEXT, start TEXT, link TEXT, moves INTEGER DEFAULT 0, noshows INTEGER DEFAULT 0, words TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, founder TEXT, meeting TEXT, held TEXT, consent TEXT, summary TEXT, next TEXT, verdict TEXT, why TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS callfacts(id INTEGER PRIMARY KEY, call TEXT, founder TEXT, topic TEXT, fact TEXT, quote TEXT, status TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS portfolio(company TEXT PRIMARY KEY, sector TEXT, proof TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS lists(kind TEXT, value TEXT, UNIQUE(kind,value));
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY, at TEXT, who TEXT, founder TEXT, event TEXT, detail TEXT);`)
export const DEFAULTS = {
  run_mode: 'pilot',
  scoring_approved: '',
  paused: 'no',
  min_confidence: '0.4',
  min_priority: '50',
  max_new_per_day: '3',
  max_first_messages_per_week: '10',
  sender_line: '',
  sender_reason: '',
  demo_inbox: '',
  gmail_account: '',
  booking_link: '',
  fund_facts: '',
  fund_name: '',
}
for (const [k, v] of Object.entries(DEFAULTS)) db.prepare('INSERT OR IGNORE INTO settings VALUES(?,?)').run(k, v)
