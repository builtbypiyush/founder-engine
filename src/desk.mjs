// The approval page. Runs on 127.0.0.1 with a new random key each start. Only the owner can approve, mark sent or check a claim.
import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DEFAULTS, db } from './db.mjs'
import { Refuse, gate, get, log, move, no, now, set, tx } from './rules.mjs'
import { lastScore, verdict } from './scoring.mjs'
import { board, card } from './read.mjs'
import { TOOLS } from './tools.mjs'

export const OWNER = {
  approve: ({ id }) => {
    const f = get(id),
      s = lastScore(f.id)
    if (!set('scoring_approved')) no('Approve the scoring first.')
    if (!s || s.confidence < Number(set('min_confidence'))) no('Too little is known. Research first.')
    const g = gate(JSON.parse(f.data))
    if (g) return move(f, 'gated', 'owner', g)
    move(f, 'approved', 'owner')
  },
  reject: ({ id, why }) => move(get(id), 'parked', 'owner', why || 'owner said no'),
  sent: ({ id, body }) => {
    const m = db.prepare('SELECT * FROM messages WHERE id=?').get(id) || no('No such message.')
    if (m.status !== 'drafted') no('Already handled.')
    const f = get(m.founder)
    tx(() => {
      db.prepare("UPDATE messages SET status='sent',sent=?,final=? WHERE id=?").run(now(), body || m.body, id)
      if (m.step === 'first') move(f, 'sent', 'owner', id)
      log('owner', f.id, 'sent', id + (body && body !== m.body ? ' (edited)' : ''))
    })
  },
  discard: ({ id }) => {
    const m = db.prepare('SELECT * FROM messages WHERE id=?').get(id) || no('No such message.')
    tx(() => {
      db.prepare("UPDATE messages SET status='void' WHERE id=? AND status='drafted'").run(id)
      const f = get(m.founder)
      if (m.step === 'first' && f.stage === 'drafted') move(f, 'parked', 'owner', 'draft dropped')
    })
  },
  verify: ({ id }) => {
    const x = db.prepare('SELECT * FROM callfacts WHERE id=?').get(Number(id)) || no('No such fact.')
    db.prepare("UPDATE callfacts SET status='verified' WHERE id=?").run(x.id)
    log('owner', x.founder, 'verified', x.fact)
    if (get(x.founder).stage === 'hold') {
      try {
        verdict(x.call, 'owner')
      } catch (e) {
        if (!(e instanceof Refuse)) throw e
      }
    }
  },
  scoring: () => db.prepare("UPDATE settings SET value=? WHERE key='scoring_approved'").run(now()),
  setting: ({ key, value }) => {
    if (!(key in DEFAULTS) || key === 'scoring_approved') no('Unknown setting.')
    db.prepare('UPDATE settings SET value=? WHERE key=?').run(String(value).slice(0, 500), key)
    log('owner', '', 'setting', `${key} = ${value}`)
  },
  block: ({ value }) => {
    if (!value?.trim()) no('Nothing to block.')
    db.prepare('INSERT OR IGNORE INTO lists VALUES(?,?)').run('blocklist', value.trim())
  },
}
export function desk() {
  const token = randomBytes(18).toString('hex'),
    port = Number(process.env.LEDGER_PORT || 4870),
    page = readFileSync(new URL('./desk.html', import.meta.url), 'utf8')
  const ok = (t) => typeof t === 'string' && t.length === token.length && timingSafeEqual(Buffer.from(t), Buffer.from(token))
  createServer((q, r) => {
    const u = new URL(q.url, 'http://x'),
      out = (c, b, t = 'application/json') => {
        r.writeHead(c, {
          'content-type': t + '; charset=utf-8',
          'cache-control': 'no-store',
          'x-frame-options': 'DENY',
          'referrer-policy': 'no-referrer',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'",
        })
        r.end(b)
      }
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(q.headers.host)) return out(403, '{}')
    if (u.pathname === '/') return out(200, page, 'text/html')
    if (!ok(q.headers['x-desk-key'])) return out(401, JSON.stringify({ error: 'Open the link printed in the terminal.' }))
    if (u.pathname === '/data')
      return out(
        200,
        JSON.stringify({
          board: board(),
          settings: TOOLS.settings.f(),
          founders: db.prepare('SELECT * FROM founders ORDER BY id DESC').all().map(card),
          log: db.prepare('SELECT * FROM log ORDER BY id DESC LIMIT 60').all(),
        }),
      )
    if (q.method === 'POST' && u.pathname.startsWith('/do/')) {
      let b = ''
      q.on('data', (c) => {
        b += c
        if (b.length > 1e5) q.destroy()
      }).on('end', () => {
        try {
          const fn = OWNER[u.pathname.slice(4)]
          if (!Object.hasOwn(OWNER, u.pathname.slice(4))) no('Unknown action.')
          fn(JSON.parse(b || '{}'))
          out(200, '{"ok":true}')
        } catch (e) {
          out(e instanceof Refuse ? 409 : 500, JSON.stringify({ error: e.message }))
        }
      })
      return
    }
    out(404, '{}')
  }).listen(port, '127.0.0.1', () =>
    console.log(
      `\nYour approval page:\n  http://127.0.0.1:${port}/#${token}\n\nThis link is your key. Don't paste it into a bot chat. Press Ctrl+C to stop.\n`,
    ),
  )
}
