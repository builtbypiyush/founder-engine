#!/usr/bin/env node
// The whole loop on invented founders, with no accounts and nothing sent. Every step goes through the same tools and rules as a real run.
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CLI, call } from './bot.mjs'

const env = { ...process.env, FOUNDER_ENGINE_HOME: mkdtempSync(join(tmpdir(), 'founder-demo-')) }
delete env.LEDGER_NOW
const bot = (role, tool, args) => call(role, tool, args, env)
const say = (who, what) => console.log(who.padEnd(10) + what)
const must = (r) => {
  if (r.error) throw new Error(r.error)
  return r
}
const day = (n, hour = 17) => {
  const d = new Date(Date.now() + n * 864e5)
  d.setHours(hour, 0, 0, 0)
  return d.toISOString()
}

execFileSync(process.execPath, ['--no-warnings', CLI, 'seed', fileURLToPath(new URL('../sample/seed.json', import.meta.url))], { env })
const desk = spawn(process.execPath, ['--no-warnings', CLI, 'desk'], { env })
desk.stderr.on('data', (d) => process.stderr.write(d))
const link = await new Promise((ok, fail) => {
  desk.stdout.on('data', (d) => {
    const m = String(d).match(/http:\/\/127\.0\.0\.1:\d+\/#\w+/)
    if (m) ok(m[0])
  })
  desk.on('exit', () => fail(new Error('The approval page did not start. Is port 4870 in use?')))
})
const [base, key] = link.split('/#')
const you = async (action, body = {}) => {
  const r = await fetch(`${base}/do/${action}`, { method: 'POST', headers: { 'x-desk-key': key }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error((await r.json()).error)
}

console.log('\nSample data. No real founder, no account, nothing sent.\n')
const start = must(bot('control', 'board'))
say('Control', `${start.counts.shortlisted} on the shortlist, ${start.counts.judged} to research`)

must(bot('scout', 'start_research', { id: 'F-0005' }))
say('Scout', 'tries to save a fact with no link')
say('  ledger', 'REFUSED. ' + bot('scout', 'add_fact', { id: 'F-0005', kind: 'live', fact: 'Has 10 customers', url: 'trust me' }).error)
must(bot('scout', 'add_fact', { id: 'F-0005', kind: 'live', fact: 'A waitlist page is live', url: 'https://example.com/tara/live' }))
say('Scout', 'saves the fact with its link')

const scored = must(
  bot('judge', 'score_founder', {
    id: 'F-0005',
    items: {
      industry_years: 1,
      role_near_problem: 1,
      ran_team_or_pnl: 1,
      stealth_recency: 1,
      signs_of_life: 0.33,
      launched_product: 0.3,
      has_cofounder: null,
    },
    evidence: {
      industry_years: 'own profile',
      role_near_problem: 'own profile',
      ran_team_or_pnl: 'own profile',
      stealth_recency: 'own profile',
      signs_of_life: 'https://example.com/tara/live',
      launched_product: 'https://example.com/tara/live',
    },
    strongest: 'ran the shifts she now wants to plan.',
    doubt: 'only a waitlist so far.',
  }),
)
say('Judge', `priority ${scored.priority}, ${Math.round(scored.confidence * 100)}% known, now ${scored.stage}`)

const first = {
  step: 'first',
  channel: 'email',
  subject: 'What do store managers open on day 1?',
  body: "Hi Ria,\n\nI'm Sam, I run operations at Example Co. You ran 40 stores and now you're building for the people who run them. Nobody on my floor opened a new app unless someone stood next to them, so I'd like to know what yours actually use on day 1.\n\nCould we speak next week? 20 mins is enough.\n\nThanks,\nSam",
  claims: [{ claim: 'Ran 40 stores', url: 'https://example.com/ria/past' }],
}
say('Writer', 'tries to write before you say yes')
say('  ledger', 'REFUSED. ' + bot('writer', 'save_draft', { id: 'F-0001', ...first }).error)
await you('scoring')
for (const id of ['F-0001', 'F-0002', 'F-0003']) await you('approve', { id })
say('You', 'approve the scoring and three founders')
say('Writer', 'tries a line that sounds like a brochure')
say('  ledger', 'REFUSED. ' + bot('writer', 'save_draft', { id: 'F-0001', ...first, body: first.body + ' Excited to unlock value!' }).error)
must(bot('writer', 'save_draft', { id: 'F-0001', ...first }))
say('Writer', 'saves a draft for Ria. It waits for you')

const send = async (id, name) => {
  const m = must(
    bot('writer', 'save_draft', {
      id,
      ...first,
      subject: 'A question about your first customer',
      body: `Hi ${name},\n\nI'm Sam, I run operations at Example Co. I read about what you're building, and I keep wondering who signs first.\n\nCould we speak next week?\n\nThanks,\nSam`,
      claims: [{ claim: 'What they build', url: 'https://example.com/note' }],
    }),
  )
  await you('sent', { id: m.id })
}
await send('F-0002', 'Arjun')
await send('F-0003', 'Meera')
say('You', 'send two messages yourself and mark them sent')

must(bot('followup', 'record_reply', { id: 'F-0002', label: 'interested', words: 'Happy to talk. Tuesday?' }))
must(bot('followup', 'set_meeting', { id: 'F-0002', event: 'booked', start: day(3), link: 'https://calendly.com/reschedulings/sample' }))
must(bot('followup', 'record_reply', { id: 'F-0002', label: 'question', words: 'Can we push to Thursday, 5ish?' }))
must(bot('followup', 'set_meeting', { id: 'F-0002', event: 'move_asked', words: 'Can we push to Thursday, 5ish?' }))
const moved = must(
  bot('followup', 'set_meeting', { id: 'F-0002', event: 'booked', start: day(5), link: 'https://calendly.com/reschedulings/sample' }),
)
say('Follow-up', `Arjun moved the call. Still one meeting, moved ${moved.meeting.moves} time`)

must(bot('followup', 'record_reply', { id: 'F-0003', label: 'interested', words: 'Yes, call me today' }))
must(bot('followup', 'set_meeting', { id: 'F-0003', event: 'booked', start: day(0) }))
must(bot('followup', 'set_meeting', { id: 'F-0003', event: 'held' }))
const after = must(
  bot('judge', 'record_call', {
    id: 'F-0003',
    consent: 'yes',
    summary: 'She says 300 nurses use it weekly. Nobody pays yet. Co-founder teaches full time.',
    facts: [
      { topic: 'customers', fact: '300 nurses use it every week', quote: 'About 300 use it every week' },
      { topic: 'revenue', fact: 'Nobody pays yet', quote: 'No one pays yet' },
    ],
    changes: [
      { item: 'launched_product', value: 1, quote: 'About 300 use it every week', own_word_only: true },
      { item: 'build_and_sell', value: 0.4, quote: 'I build, nobody sells yet', own_word_only: false },
    ],
    next_step: 'Meera shares the usage screen by Friday',
  }),
)
say('Judge', `after the call: ${after.before} before, ${after.proven} on proof. Verdict: ${after.verdict}. ${after.why}`)

console.log(`\nOpen your approval page:\n  ${link}\n\nPress Ctrl+C to stop. The sample ledger is in a temporary folder.\n`)
if (process.argv.includes('--once')) desk.kill()
