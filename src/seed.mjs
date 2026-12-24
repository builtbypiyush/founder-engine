// Loads founders, portfolio, lists and settings from one JSON file.
import { readFileSync } from 'node:fs'
import { DEFAULTS, HOME, db } from './db.mjs'
import { HOURS, addHours, gate, log, now, tx } from './rules.mjs'
import { maths, saveScore } from './scoring.mjs'

export function seed(file) {
  const s = JSON.parse(readFileSync(file, 'utf8'))
  return tx(() => {
    let n = 0
    for (const f of s.founders || []) {
      const g = gate(f.data) || (f.stage === 'gated' ? 'Gated earlier' : ''),
        r = db
          .prepare('INSERT OR IGNORE INTO founders VALUES(?,?,?,?,?,?,?,?)')
          .run(
            f.id,
            f.data.name,
            f.data.linkedin,
            JSON.stringify(f.data),
            g ? 'gated' : f.stage,
            now(),
            HOURS[f.stage] && !g ? addHours(HOURS[f.stage]) : null,
            new Date(Date.parse(now()) - 864e5).toISOString(),
          )
      if (!r.changes) continue
      n++
      if (Object.keys(f.items || {}).length) saveScore(f.id, 'public', null, f.preset, f.items, maths(f.items, f.preset), f.reasons || '')
      for (const x of f.facts || [])
        db.prepare('INSERT INTO facts(founder,kind,fact,url,by,at) VALUES(?,?,?,?,?,?)').run(f.id, x.kind, x.fact, x.url, 'seed', now())
    }
    for (const p of s.portfolio || [])
      db.prepare('INSERT OR REPLACE INTO portfolio VALUES(?,?,?,?)').run(p.company, p.sector, p.proof, JSON.stringify(p))
    for (const [k, vs] of Object.entries(s.lists || {})) for (const v of vs) db.prepare('INSERT OR IGNORE INTO lists VALUES(?,?)').run(k, v)
    for (const [k, v] of Object.entries(s.settings || {}))
      if (k in DEFAULTS) db.prepare('UPDATE settings SET value=? WHERE key=? AND value=?').run(v, k, DEFAULTS[k])
    log('owner', '', 'seed', `${n} founders`)
    return `${n} founders and ${(s.portfolio || []).length} portfolio companies loaded into ${HOME}`
  })
}
