// What bots and the approval page can read.
import { db } from './db.mjs'
import { now, set } from './rules.mjs'
import { lastScore } from './scoring.mjs'

export function card(f) {
  const d = JSON.parse(f.data),
    s = lastScore(f.id)
  return {
    id: f.id,
    ...d,
    stage: f.stage,
    since: f.since,
    due: f.due,
    score: s && { priority: s.priority, score: s.score, confidence: s.confidence, items: JSON.parse(s.items), reasons: s.reasons },
    facts: db.prepare('SELECT kind,fact,url,at FROM facts WHERE founder=? ORDER BY id').all(f.id),
    messages: db.prepare('SELECT id,step,channel,subject,body,status,sent FROM messages WHERE founder=? ORDER BY created').all(f.id),
    meeting: db.prepare('SELECT * FROM meetings WHERE founder=? ORDER BY id DESC LIMIT 1').get(f.id),
    calls: db
      .prepare('SELECT * FROM calls WHERE founder=?')
      .all(f.id)
      .map((c) => ({
        ...c,
        scores: Object.fromEntries(
          db
            .prepare('SELECT kind,priority FROM scores WHERE call=?')
            .all(c.id)
            .map((x) => [x.kind, x.priority]),
        ),
        facts: db.prepare('SELECT id,topic,fact,quote,status FROM callfacts WHERE call=?').all(c.id),
      })),
  }
}
export const brief = (f) => {
  const d = JSON.parse(f.data),
    s = lastScore(f.id)
  return {
    id: f.id,
    name: f.name,
    stage: f.stage,
    building: d.building || '',
    sector: d.sector || '',
    priority: s?.priority ?? null,
    confidence: s?.confidence ?? null,
    reasons: s?.reasons || '',
    due: f.due,
  }
}
export function board() {
  const all = db
    .prepare('SELECT * FROM founders')
    .all()
    .map((f) => ({ ...brief(f), overdue: !!f.due && f.due < now() }))
  const by = (s) => all.filter((x) => x.stage === s).sort((a, b) => (b.priority ?? -1) - (a.priority ?? -1))
  const today = now().slice(0, 10),
    added = db.prepare('SELECT count(*) n FROM founders WHERE substr(created,1,10)=?').get(today).n
  return {
    now: now(),
    paused: set('paused'),
    run_mode: set('run_mode'),
    scoring_approved: set('scoring_approved') || 'no: outreach is off',
    new_founders_left_today: Math.max(0, Number(set('max_new_per_day')) - added),
    counts: all.reduce((o, x) => ((o[x.stage] = (o[x.stage] || 0) + 1), o), {}),
    to_research: by('judged').slice(0, 10),
    waiting_for_owner: { approve: by('shortlisted'), send: db.prepare("SELECT id,founder,step,subject FROM messages WHERE status='drafted'").all() },
    to_write: by('approved'),
    needs_notes: by('met'),
    overdue: all.filter((x) => x.overdue && !['parked', 'gated', 'closed'].includes(x.stage)),
  }
}
