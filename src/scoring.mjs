// Score, confidence, priority and the verdict after a call. Bots supply evidence, this file does the maths.
import { db } from './db.mjs'
import { no, now, set, get, move } from './rules.mjs'

export const W = {
  industry_years: 12,
  role_near_problem: 10,
  shipped_in_domain: 8,
  launched_product: 10,
  founder_or_early: 8,
  ran_team_or_pnl: 7,
  stealth_recency: 8,
  signs_of_life: 12,
  has_cofounder: 5,
  build_and_sell: 5,
  employer: 5,
  academics: 3,
  mutual_contact: 4,
  owner_useful: 3,
}
export const DEEP = { ...W, launched_product: 15, signs_of_life: 7 }
export function maths(items, preset = 'standard') {
  const w = preset === 'deep_tech' ? DEEP : W
  let pts = 0,
    known = 0
  for (const [k, v] of Object.entries(items)) {
    if (!(k in w)) no(`Unknown score item "${k}". Use: ${Object.keys(w).join(', ')}.`)
    if (v === null || v === '') continue
    if (typeof v !== 'number' || v < 0 || v > 1) no(`${k} must be a number from 0 to 1, or null when unknown.`)
    pts += v * w[k]
    known += w[k]
  }
  const confidence = known / 100,
    score = known ? Math.round((pts / known) * 1000) / 10 : null
  return {
    score,
    confidence,
    priority: score === null || confidence < Number(set('min_confidence')) ? null : Math.round(score * (0.6 + 0.4 * confidence) * 10) / 10,
  }
}
export const lastScore = (id, kinds = ['public']) =>
  db.prepare(`SELECT * FROM scores WHERE founder=? AND kind IN (${kinds.map(() => '?').join(',')}) ORDER BY id DESC LIMIT 1`).get(id, ...kinds)
export const saveScore = (id, kind, call, preset, items, m, reasons) =>
  db
    .prepare('INSERT INTO scores(founder,kind,call,preset,items,score,confidence,priority,reasons,at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(id, kind, call, preset, JSON.stringify(items), m.score, m.confidence, m.priority, reasons, now())

// The most a founder's own word can raise an item when nothing outside backs it up
export const CAP = { shipped_in_domain: 0.5, launched_product: 0.6, founder_or_early: 0.5 }

export function verdict(cid, who) {
  const c = db.prepare('SELECT * FROM calls WHERE id=?').get(cid),
    f = get(c.founder),
    a = db.prepare("SELECT * FROM scores WHERE call=? AND kind='after'").get(cid),
    p = db.prepare("SELECT * FROM scores WHERE call=? AND kind='proven'").get(cid),
    min = Number(set('min_priority')),
    minc = Number(set('min_confidence'))
  const checked = db.prepare("SELECT count(*) n FROM callfacts WHERE call=? AND status='verified'").get(cid).n
  let v = 'advance',
    why = 'Clears the bar on proof, and you have checked at least one claim.'
  if (a.confidence >= minc && (a.priority ?? 0) < min) [v, why] = ['pass', 'Below the bar even with everything they said.']
  else if ((p.priority ?? 0) < min) [v, why] = ['hold', 'Below the bar without their unproven claims.']
  else if (!checked) [v, why] = ['hold', 'Nothing they claimed has been checked yet.']
  else if (!c.next) [v, why] = ['hold', 'No dated next step.']
  db.prepare('UPDATE calls SET verdict=?,why=? WHERE id=?').run(v, why, cid)
  move(f, { pass: 'closed', hold: 'hold', advance: 'advanced' }[v], who, why)
  return { verdict: v, why }
}
