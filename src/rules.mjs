// What may happen to a founder, and who may make it happen.
import { db } from './db.mjs'

export class Refuse extends Error {}
export const no = (m) => {
  throw new Refuse(m)
}
export const now = () => process.env.LEDGER_NOW || new Date().toISOString()
export const set = (k) => db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value ?? ''
export const get = (id) => db.prepare('SELECT * FROM founders WHERE id=?').get(String(id || '').toUpperCase()) || no(`No founder ${id}.`)
export const log = (who, f, e, d = '') =>
  db.prepare('INSERT INTO log(at,who,founder,event,detail) VALUES(?,?,?,?,?)').run(now(), who, f || '', e, String(d).slice(0, 2000))
export const nextId = (table, prefix) => {
  const r = db.prepare(`SELECT max(CAST(substr(id,?) AS INTEGER)) n FROM ${table}`).get(prefix.length + 1)
  return prefix + String((r?.n || 0) + 1).padStart(4, '0')
}
export const link = (u, what = 'link') => {
  try {
    const x = new URL(u)
    if (x.protocol === 'https:' || x.protocol === 'http:') return x.href
  } catch {}
  no(`Needs a real ${what} (https://...).`)
}
export const listed = (kind) =>
  db
    .prepare('SELECT value FROM lists WHERE kind=?')
    .all(kind)
    .map((r) => r.value.toLowerCase())
export const words = (t) => t.trim().split(/\s+/).filter(Boolean).length
export const has = (text, name) =>
  new RegExp(`(^|[^a-z0-9])${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(text.toLowerCase())
export const named = (text, name) => new RegExp(`(^|[^A-Za-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9])`).test(text) // case matters: "Different" the company, not the word
export const addHours = (h) => new Date(Date.parse(now()) + h * 36e5).toISOString()
export const tx = (fn) => {
  db.exec('BEGIN IMMEDIATE')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

// ---------- stages: the only allowed moves
export const MOVES = {
  judged: ['research', 'shortlisted', 'parked', 'gated'],
  research: ['shortlisted', 'parked', 'gated'],
  shortlisted: ['approved', 'parked', 'gated'],
  parked: ['judged', 'research', 'approved', 'gated'],
  approved: ['drafted', 'parked', 'gated'],
  drafted: ['sent', 'parked', 'gated'],
  sent: ['replied', 'booked', 'later', 'closed'],
  replied: ['booked', 'later', 'closed'],
  booked: ['rescheduling', 'met', 'closed'],
  rescheduling: ['booked', 'later', 'closed'],
  met: ['advanced', 'hold', 'closed'],
  hold: ['advanced', 'closed'],
  advanced: ['closed'],
  later: ['shortlisted', 'closed'],
  gated: [],
  closed: [],
}
export const OWNER_ONLY = new Set(['approved', 'sent'])
export const HOURS = {
  judged: 24,
  research: 2,
  shortlisted: 72,
  approved: 4,
  drafted: 24,
  sent: 96,
  replied: 4,
  rescheduling: 24,
  met: 24,
  advanced: 72,
  hold: 336,
  later: 720,
}
export function move(f, to, who, why = '', due) {
  if (f.stage === to) return
  if (!(MOVES[f.stage] || []).includes(to))
    no(`${f.id} is at "${f.stage}". It can't go to "${to}". Allowed next: ${(MOVES[f.stage] || []).join(', ') || 'nothing'}.`)
  if (OWNER_ONLY.has(to) && who !== 'owner') no(`Only the owner can move a founder to "${to}", on the approval page.`)
  db.prepare('UPDATE founders SET stage=?,since=?,due=? WHERE id=?').run(to, now(), due ?? (HOURS[to] ? addHours(HOURS[to]) : null), f.id)
  log(who, f.id, 'stage', `${f.stage} > ${to}${why ? ': ' + why : ''}`)
  f.stage = to
}

// ---------- gates: people we never contact
export function gate(d) {
  const text = [d.name, d.past_roles, d.building, d.cofounder].filter(Boolean).join(' | ')
  if (listed('do_not_contact').some((v) => v === (d.linkedin || '').toLowerCase() || has(d.name || '', v))) return 'On the do-not-contact list'
  const b = listed('blocklist').find((v) => has(text, v))
  if (b) return `Blocklist: ${b}`
  const t = listed('team_contacts').find((v) => has(text, v))
  if (t) return `Someone on the team already knows them: ${t}`
  return ''
}
