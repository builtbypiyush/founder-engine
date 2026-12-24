// Every tool a bot can call. `roles` says which bot gets it. A tool either does the whole thing or refuses with a reason.
import { db } from './db.mjs'
import { MOVES, addHours, gate, get, has, link, log, move, named, nextId, no, now, set, tx, words } from './rules.mjs'
import { CAP, W, lastScore, maths, saveScore, verdict } from './scoring.mjs'
import { board, brief, card } from './read.mjs'

export const S = (description) => ({ type: 'string', description }),
  N = (description) => ({ type: 'number', description }),
  O = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
export const fid = S('Founder id, like F-0001')
export const BANNED = [
  'leverage',
  'utilize',
  'synergy',
  'streamline',
  'robust',
  'delve',
  'circle back',
  'hope this finds you',
  'following up',
  'landscape',
  'compelling',
  'game-changer',
  'unlock',
]

export const TOOLS = {
  board: {
    roles: '*',
    d: 'What needs doing now: counts by stage, who to research, what waits for the owner, what is overdue. Start every run here.',
    s: O({}),
    f: () => board(),
  },
  get_founder: { roles: '*', d: 'Everything known about one founder.', s: O({ id: fid }, ['id']), f: ({ id }) => card(get(id)) },
  find_founders: {
    roles: '*',
    d: 'Search founders by words in their name, product, sector or past roles, and by stage.',
    s: O({ text: S('Words to look for'), stage: S('Only this stage') }),
    f: ({ text = '', stage }) =>
      db
        .prepare('SELECT * FROM founders')
        .all()
        .filter(
          (f) =>
            (!stage || f.stage === stage) &&
            text
              .toLowerCase()
              .split(/\s+/)
              .every((w) => (f.data + f.id).toLowerCase().includes(w)),
        )
        .slice(0, 25)
        .map(brief),
  },
  known_links: {
    roles: ['scout'],
    d: 'LinkedIn links already in the ledger. Leave these out of searches so credits are not spent twice.',
    s: O({}),
    f: () =>
      db
        .prepare('SELECT linkedin FROM founders')
        .all()
        .map((r) => r.linkedin),
  },
  add_founder: {
    roles: ['scout'],
    d: 'Add one real stealth founder. Duplicates and blocked people are refused or gated by code.',
    s: O(
      {
        name: S('Full name'),
        linkedin: S('LinkedIn profile link'),
        city: S('City'),
        stealth_since: S('Month and year'),
        building: S('What they are building, in plain words. Empty if unknown'),
        sector: S('Sector tag'),
        founder_type: S('repeat, operator, technical or first-timer'),
        past_roles: S('Past jobs with years'),
        role_notes: S('Their own words about the new company, copied exactly'),
        education: S('Education'),
        cofounder: S('Co-founder, if known'),
        still_studying: { type: 'boolean', description: 'True if still studying full time' },
        crustdata_id: S('Crustdata person id'),
      },
      ['name', 'linkedin', 'past_roles'],
    ),
    f: (a, who) => {
      if (set('paused') === 'yes') no('The engine is paused.')
      if (board().new_founders_left_today < 1) no(`Today's limit of ${set('max_new_per_day')} new founders is reached.`)
      a.linkedin = link(a.linkedin, 'LinkedIn link').split('?')[0].replace(/\/+$/, '').replace('://in.linkedin', '://www.linkedin')
      if (!/linkedin\.com\/in\//.test(a.linkedin)) no('That is not a LinkedIn profile link.')
      const dup = db.prepare('SELECT id FROM founders WHERE linkedin=?').get(a.linkedin)
      if (dup) no(`Already in the ledger as ${dup.id}.`)
      const id = nextId('founders', 'F-'),
        g = a.still_studying ? 'Still studying full time' : gate(a)
      db.prepare('INSERT INTO founders VALUES(?,?,?,?,?,?,?,?)').run(
        id,
        a.name,
        a.linkedin,
        JSON.stringify(a),
        g ? 'gated' : 'judged',
        now(),
        g ? null : addHours(24),
        now(),
      )
      log(who, id, g ? 'gated' : 'added', g || a.building || '')
      return { id, stage: g ? 'gated' : 'judged', gate: g || 'pass' }
    },
  },
  start_research: {
    roles: ['scout', 'control'],
    d: 'Mark a founder as being researched.',
    s: O({ id: fid }, ['id']),
    f: ({ id }, who) => {
      const f = get(id)
      move(f, 'research', who)
      return { id: f.id, stage: f.stage }
    },
  },
  add_fact: {
    roles: ['scout'],
    d: 'Save one public fact, with the page it came from. Call once per fact.',
    s: O(
      {
        id: fid,
        kind: S('building, company, hiring, live, cofounder, past, sign_of_life or conflict'),
        fact: S('One fact, plain words'),
        url: S('The page you read it on'),
      },
      ['id', 'kind', 'fact', 'url'],
    ),
    f: ({ id, kind, fact, url }, who) => {
      const f = get(id)
      db.prepare('INSERT INTO facts(founder,kind,fact,url,by,at) VALUES(?,?,?,?,?,?)').run(f.id, kind, fact, link(url), who, now())
      return { saved: true }
    },
  },
  update_profile: {
    roles: ['scout'],
    d: 'Fill or correct profile fields after research. The link must show it.',
    s: O({ id: fid, building: S('What they are building'), sector: S('Sector'), cofounder: S('Co-founder'), url: S('Page that shows it') }, [
      'id',
      'url',
    ]),
    f: ({ id, url, ...rest }, who) => {
      const f = get(id)
      link(url)
      const d = { ...JSON.parse(f.data), ...rest }
      const g = gate(d)
      db.prepare('UPDATE founders SET data=? WHERE id=?').run(JSON.stringify(d), f.id)
      log(who, f.id, 'profile', JSON.stringify(rest) + ' ' + url)
      if (g && (MOVES[f.stage] || []).includes('gated')) move(f, 'gated', who, g)
      return { id: f.id, stage: f.stage }
    },
  },
  gate_founder: {
    roles: ['judge'],
    d: 'Block a founder: no longer building, raised Series A or later, still studying, or known to the team.',
    s: O({ id: fid, reason: S('Why, one line') }, ['id', 'reason']),
    f: ({ id, reason }, who) => {
      const f = get(id)
      move(f, 'gated', who, reason)
      return { id: f.id, stage: f.stage }
    },
  },
  score_founder: {
    roles: ['judge'],
    d: 'Score 14 items from 0 to 1. null means unknown, 0 means checked and absent. The code does the maths and picks shortlisted or parked. Every number above 0 needs its evidence.',
    s: O(
      {
        id: fid,
        preset: { type: 'string', enum: ['standard', 'deep_tech'] },
        items: { type: 'object', description: Object.keys(W).join(', '), additionalProperties: { type: ['number', 'null'] } },
        evidence: {
          type: 'object',
          description: 'For each item above 0: a link, or the words "own profile"',
          additionalProperties: { type: 'string' },
        },
        strongest: S('Strongest point, one line'),
        doubt: S('Biggest doubt, one line'),
      },
      ['id', 'items', 'evidence', 'strongest', 'doubt'],
    ),
    f: ({ id, preset = 'standard', items, evidence, strongest, doubt }, who) => {
      const f = get(id)
      if (!['judged', 'research', 'shortlisted', 'parked'].includes(f.stage))
        no(`${f.id} is at "${f.stage}". Scores before a call are fixed from "approved" on.`)
      const m = maths(items, preset)
      const bare = Object.entries(items)
        .filter(([k, v]) => v > 0 && !String(evidence?.[k] || '').trim())
        .map(([k]) => k)
      if (bare.length) no(`No evidence given for: ${bare.join(', ')}. Add it or use null.`)
      saveScore(f.id, 'public', null, preset, items, m, `Strongest: ${strongest} Doubt: ${doubt}`)
      const researched = db.prepare('SELECT count(*) n FROM facts WHERE founder=?').get(f.id).n > 0,
        to = m.priority !== null && m.priority >= Number(set('min_priority')) ? 'shortlisted' : 'parked'
      if (f.stage === 'research' || (f.stage !== 'judged' && researched && f.stage !== to)) {
        if (f.stage === 'parked' && to === 'shortlisted') {
          move(f, 'judged', who, 'rescored')
        }
        move(f, to, who, `priority ${m.priority ?? 'blank'}`)
      }
      log(who, f.id, 'scored', JSON.stringify(m))
      return { id: f.id, ...m, stage: f.stage, note: f.stage === 'judged' ? 'First score saved. Research comes next.' : undefined }
    },
  },
  portfolio: {
    roles: ['writer', 'judge'],
    d: 'What the fund has backed near this sector or product. "say" lines are checked and may be used. Rows marked conflict_only may be named only to disclose a clash. Rows marked never must not be named.',
    s: O({ text: S('Sector or product words') }, ['text']),
    f: ({ text }) => {
      const w = text
        .toLowerCase()
        .split(/[\s,]+/)
        .filter((x) => x.length > 2)
      return db
        .prepare('SELECT * FROM portfolio')
        .all()
        .map((r) => ({ r, d: JSON.parse(r.data) }))
        .filter(({ d }) => w.some((x) => [d.company, d.sector, d.what_it_does].join(' ').toLowerCase().includes(x)))
        .slice(0, 30)
        .map(({ r, d }) => ({
          company: r.company,
          sector: r.sector,
          does: d.what_it_does,
          early: d.early,
          use: r.proof === 'A' ? 'say' : r.proof === 'B' ? 'conflict_only' : 'never',
          line: r.proof === 'A' ? d.say_override : '',
          never_say: d.never_say,
          source: d.source,
        }))
    },
  },
  save_draft: {
    roles: ['writer', 'followup'],
    d: 'Save a message for the owner to send. Nothing is ever sent from here. Refused if the founder is not approved, it is too long, uses a banned word, or names a portfolio company it may not name.',
    s: O(
      {
        id: fid,
        step: { type: 'string', enum: ['first', 'nudge', 'reply', 'reschedule', 'no_show', 'follow_up'] },
        channel: { type: 'string', enum: ['email', 'linkedin'] },
        subject: S('Subject, for email'),
        body: S('The whole message'),
        claims: { type: 'array', items: O({ claim: S('What is claimed'), url: S('Where it is shown') }, ['claim', 'url']) },
        note_to_owner: S('Any conflict or doubt the owner should see first'),
      },
      ['id', 'step', 'channel', 'body', 'claims'],
    ),
    f: ({ id, step, channel, subject = '', body, claims, note_to_owner = '' }, who) => {
      const f = get(id),
        bad = [],
        max = channel === 'linkedin' ? 60 : step === 'nudge' ? 120 : step === 'first' ? 110 : 80
      const at = {
        first: ['approved', 'drafted'],
        nudge: ['sent'],
        reply: ['replied'],
        reschedule: ['rescheduling', 'booked'],
        no_show: ['rescheduling'],
        follow_up: ['met', 'advanced', 'hold'],
      }[step]
      if (!at.includes(f.stage)) no(`${f.id} is at "${f.stage}". A ${step} message needs: ${at.join(' or ')}.`)
      if (step === 'first') {
        if (!set('scoring_approved')) no('Outreach is off: the owner has not approved the scoring yet.')
        const wk = db
          .prepare("SELECT count(DISTINCT founder) n FROM messages WHERE step='first' AND status IN ('drafted','sent') AND founder<>? AND created>?")
          .get(f.id, addHours(-168)).n
        if (wk >= Number(set('max_first_messages_per_week'))) no("This week's limit of first messages is reached.")
        const g = gate(JSON.parse(f.data))
        if (g) {
          move(f, 'gated', who, g)
          return { refused: g, stage: 'gated' }
        }
      }
      if (step === 'nudge' && Date.parse(now()) - Date.parse(f.since) < 96 * 36e5) bad.push('a nudge waits 4 days after the first message')
      if (step === 'nudge' && db.prepare("SELECT 1 x FROM messages WHERE founder=? AND step='nudge' AND status<>'void'").get(f.id))
        bad.push('one nudge only')
      if (words(body) > max) bad.push(`${words(body)} words, the limit is ${max}`)
      if (/[\u2014\u2013!]|\p{Extended_Pictographic}/u.test(subject + body)) bad.push('no em dashes, exclamation marks or emoji')
      const b = BANNED.filter((w) => has(subject + ' ' + body, w))
      if (b.length) bad.push('the owner would not say: ' + b.join(', '))
      if (step === 'first' && !claims.length) bad.push('a first message needs at least one sourced claim')
      if (step === 'first' && channel === 'email' && !subject.trim()) bad.push('needs a subject')
      const own = set('run_mode') !== 'pilot'
      for (const r of db.prepare('SELECT * FROM portfolio').all())
        if (r.company.length > 2 && named(subject + ' ' + body, r.company.replace(/ \(.*/, ''))) {
          if (own) bad.push(`names ${r.company}: only the fund's own people may, and this is the live mode`)
          else if (r.proof === 'C') bad.push(`must not name ${r.company}`)
          else if (r.proof === 'B' && !/also|invest|back/i.test(body)) bad.push(`${r.company} may be named only to disclose a clash`)
        }
      if (own && set('fund_name') && has(subject + ' ' + body, set('fund_name'))) bad.push(`live messages must not mention ${set('fund_name')}`)
      for (const c of claims) {
        try {
          link(c.url)
        } catch {
          bad.push(`claim "${c.claim}" has no real link`)
        }
      }
      if (bad.length) no('Not saved. Fix: ' + bad.join('; ') + '.')
      const mid = nextId('messages', 'M-')
      return tx(() => {
        if (step === 'first') db.prepare("UPDATE messages SET status='void' WHERE founder=? AND step='first' AND status='drafted'").run(f.id)
        db.prepare('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(
          mid,
          f.id,
          step,
          channel,
          subject,
          body,
          JSON.stringify(claims),
          note_to_owner,
          'drafted',
          now(),
          null,
          null,
        )
        if (step === 'first') move(f, 'drafted', who)
        log(who, f.id, 'draft', mid + ' ' + step)
        return { id: mid, stage: f.stage, next: 'The owner reads and sends it from the approval page.' }
      })
    },
  },
  record_reply: {
    roles: ['followup'],
    d: 'Log what a founder replied. Any reply cancels the waiting nudge.',
    s: O(
      {
        id: fid,
        label: { type: 'string', enum: ['interested', 'question', 'later', 'not_interested', 'automatic'] },
        words: S('Their words, short'),
        later_date: S('For later: the date, YYYY-MM-DD'),
      },
      ['id', 'label', 'words'],
    ),
    f: ({ id, label, words: w, later_date }, who) => {
      const f = get(id)
      log(who, f.id, 'reply', `${label}: ${w}`)
      if (label === 'automatic') return { stage: f.stage }
      db.prepare("UPDATE messages SET status='void' WHERE founder=? AND step='nudge' AND status='drafted'").run(f.id)
      if (label === 'not_interested') {
        db.prepare("UPDATE messages SET status='void' WHERE founder=? AND status='drafted'").run(f.id)
        db.prepare('INSERT OR IGNORE INTO lists VALUES(?,?)').run('do_not_contact', f.linkedin.toLowerCase())
        move(f, 'closed', who, 'said no')
      } else if (label === 'later') move(f, 'later', who, w, later_date ? new Date(later_date + 'T04:00:00Z').toISOString() : undefined)
      else if (f.stage === 'sent') move(f, 'replied', who, label)
      return { id: f.id, stage: f.stage }
    },
  },
  set_meeting: {
    roles: ['followup'],
    d: 'Record what the calendar shows. booked: a real event exists. move_asked: they asked for a new time. no_show: the owner said they did not come. held: the call happened.',
    s: O(
      {
        id: fid,
        event: { type: 'string', enum: ['booked', 'move_asked', 'no_show', 'held'] },
        start: S('Start time, ISO with offset, like 2026-12-31T17:00:00+05:30'),
        link: S('Move link from the invite'),
        words: S('Their words'),
      },
      ['id', 'event'],
    ),
    f: ({ id, event, start, link: l, words: w = '' }, who) => {
      const f = get(id)
      let m = db.prepare('SELECT * FROM meetings WHERE founder=? ORDER BY id DESC LIMIT 1').get(f.id)
      if (event === 'booked') {
        if (!start || isNaN(Date.parse(start))) no('Needs the start time from the calendar.')
        if (l && !/^https:\/\/calendly\.com\//.test(l)) no('Move links must be on calendly.com.')
        if (!['sent', 'replied', 'rescheduling', 'booked'].includes(f.stage)) no(`${f.id} is at "${f.stage}".`)
        if (!m || m.status === 'held') {
          const mid = nextId('meetings', 'MT-')
          db.prepare('INSERT INTO meetings(id,founder,status,start,link,at) VALUES(?,?,?,?,?,?)').run(mid, f.id, 'booked', start, l || '', now())
        } else
          db.prepare("UPDATE meetings SET status='booked',start=?,link=?,moves=moves+?,at=? WHERE id=?").run(
            start,
            l || m.link,
            m.start && m.start !== start && m.status !== 'no_show' ? 1 : 0,
            now(),
            m.id,
          )
        db.prepare("UPDATE messages SET status='void' WHERE founder=? AND step IN ('reschedule','no_show') AND status='drafted'").run(f.id)
        if (f.stage !== 'booked') move(f, 'booked', who, start, new Date(start).toISOString())
        else db.prepare('UPDATE founders SET due=? WHERE id=?').run(new Date(start).toISOString(), f.id)
      } else {
        if (!m) no('No meeting on record.')
        if (event === 'move_asked') {
          if (m.moves >= 2) {
            move(f.stage === 'booked' ? (move(f, 'rescheduling', who, w), f) : f, 'later', who, 'third move')
            return { stage: f.stage, say: 'No more slots. Draft: shout when things settle.' }
          }
          db.prepare("UPDATE meetings SET status='move_asked',words=? WHERE id=?").run(w, m.id)
          move(f, 'rescheduling', who, w)
        }
        if (event === 'no_show') {
          db.prepare("UPDATE meetings SET status='no_show',noshows=noshows+1 WHERE id=?").run(m.id)
          move(f, m.noshows >= 1 ? 'closed' : 'rescheduling', who, 'no-show')
        }
        if (event === 'held') {
          db.prepare("UPDATE meetings SET status='held' WHERE id=?").run(m.id)
          move(f, 'met', who)
        }
      }
      return { id: f.id, stage: f.stage, meeting: db.prepare('SELECT * FROM meetings WHERE founder=? ORDER BY id DESC LIMIT 1').get(f.id) }
    },
  },
  record_call: {
    roles: ['judge'],
    d: 'After a call: save what the founder said as separate facts, then rescore. The code works out the verdict. A claim nobody has checked can never produce "advance".',
    s: O(
      {
        id: fid,
        consent: { type: 'string', enum: ['yes', 'no'], description: 'Did they agree to notes? Ask the owner if it is not stated' },
        held: S('When, ISO'),
        summary: S('Three short lines'),
        facts: {
          type: 'array',
          items: O(
            {
              topic: S('customers, revenue, team, product, round, market, competition, risk, ask or history'),
              fact: S('Plain words'),
              quote: S('Their words, under 20'),
              conflict: { type: 'boolean', description: 'True if it clashes with the record' },
            },
            ['topic', 'fact'],
          ),
        },
        changes: {
          type: 'array',
          description: 'Score items the call changes',
          items: O(
            {
              item: S('Score item'),
              value: N('0 to 1'),
              quote: S('The words that support it'),
              own_word_only: { type: 'boolean', description: 'True unless outside proof was shown' },
            },
            ['item', 'value', 'quote', 'own_word_only'],
          ),
        },
        next_step: S('Who does what, with a date'),
      },
      ['id', 'consent', 'summary', 'facts', 'changes'],
    ),
    f: ({ id, consent, held = now(), summary, facts, changes, next_step = '' }, who) =>
      tx(() => {
        const f = get(id)
        if (f.stage !== 'met') no(`${f.id} is at "${f.stage}". Record the call as held first.`)
        if (consent === 'no' && facts.some((x) => x.quote)) no("No consent, so no quotes. Use only the owner's own notes.")
        const base = lastScore(f.id, ['proven']) || lastScore(f.id) || no('No score before the call.'),
          before = JSON.parse(base.items),
          after = { ...before },
          proven = { ...before }
        for (const c of changes) {
          if (!(c.item in W)) no(`Unknown item ${c.item}.`)
          if (!c.quote.trim()) no(`${c.item} needs the words that support it.`)
          const old = before[c.item] ?? null
          let v = c.value
          if (c.own_word_only) {
            if (c.item === 'signs_of_life' && v > (old ?? 0)) no('signs_of_life moves only on something you can open.')
            if (c.item in CAP) v = Math.min(v, Math.max(CAP[c.item], old ?? 0))
          }
          after[c.item] = v
          if (!c.own_word_only || (old !== null && v < old) || (old === null && v === 0)) proven[c.item] = v
        }
        const cid = nextId('calls', 'C-'),
          a = maths(after, base.preset),
          p = maths(proven, base.preset)
        saveScore(f.id, 'after', cid, base.preset, after, a, '')
        saveScore(f.id, 'proven', cid, base.preset, proven, p, '')
        for (const x of facts)
          db.prepare('INSERT INTO callfacts(call,founder,topic,fact,quote,status,at) VALUES(?,?,?,?,?,?,?)').run(
            cid,
            f.id,
            x.topic,
            x.fact,
            x.quote || '',
            x.conflict ? 'conflict' : 'claim',
            now(),
          )
        const m = db.prepare('SELECT id FROM meetings WHERE founder=? ORDER BY id DESC LIMIT 1').get(f.id)
        db.prepare('INSERT INTO calls VALUES(?,?,?,?,?,?,?,?,?,?)').run(cid, f.id, m?.id || '', held, consent, summary, next_step, '', '', now())
        const v = verdict(cid, who)
        return { call: cid, before: base.priority, after: a.priority, proven: p.priority, ...v, stage: get(f.id).stage }
      }),
  },
  add_lesson: {
    roles: '*',
    d: 'Save one lesson about how to do the job better.',
    s: O({ lesson: S('One line') }, ['lesson']),
    f: ({ lesson }, who) => {
      log(who, '', 'lesson', lesson)
      return { saved: true }
    },
  },
  lessons: {
    roles: '*',
    d: 'Lessons so far, newest first.',
    s: O({}),
    f: () => db.prepare("SELECT at,who,detail FROM log WHERE event='lesson' ORDER BY id DESC LIMIT 30").all(),
  },
  settings: {
    roles: '*',
    d: 'Limits, mode and facts about the sender. Only the owner can change them.',
    s: O({}),
    f: () =>
      Object.fromEntries(
        db
          .prepare('SELECT * FROM settings')
          .all()
          .map((r) => [r.key, r.value]),
      ),
  },
}
