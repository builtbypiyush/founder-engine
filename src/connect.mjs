#!/usr/bin/env node
// Connects the founder team to OpenMausBot running on this computer. Safe to run twice.
import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
const here = dirname(fileURLToPath(import.meta.url)),
  app = process.env.OMB_URL || 'http://127.0.0.1:8799',
  HOME = process.env.FOUNDER_ENGINE_HOME || join(homedir(), 'founder-engine-data'),
  seedFile = process.argv[2]
const api = async (method, path, body) => {
  let r
  try {
    r = await fetch(app + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
  } catch {
    console.error(`OpenMausBot isn't answering at ${app}. Start it first, then run this again.`)
    process.exit(1)
  }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${method} ${path}: ${j.error || r.status}`)
  return j
}
const say = (t) => console.log('  ' + t)
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('This needs Node 24 or newer. Get it from nodejs.org, then run this again.')
  process.exit(1)
}
console.log('\nFounder team setup\n')
await api('GET', '/api/bots')
if (existsSync(join(HOME, 'ledger.db'))) say('Ledger already exists. Left as it is.')
else if (!seedFile) say('Starting with an empty ledger. Scout fills it.')
else
  say(
    execFileSync(process.execPath, ['--no-warnings', join(here, 'cli.mjs'), 'seed', seedFile])
      .toString()
      .trim(),
  )
const team = async () => (await api('GET', '/api/bots')).bots.filter((b) => b.installedPackage?.id === 'founder-scouts' && !b.hidden)
let bots = await team()
if (!bots.length) {
  await api('POST', '/api/share/import', { path: join(here, '..', 'team') })
  bots = await team()
  say(`${bots.length} bots added`)
} else say(`${bots.length} bots already there`)
const have = (await api('GET', '/api/mcp/servers')).servers.map((s) => s.name)
for (const role of ['control', 'scout', 'judge', 'writer', 'followup']) {
  const name = 'ledger-' + role,
    server = {
      command: process.execPath,
      args: ['--no-warnings', join(here, 'cli.mjs'), 'mcp', '--role', role],
      env: { FOUNDER_ENGINE_HOME: HOME },
    }
  if (!have.includes(name)) await api('POST', '/api/mcp/servers/import', { json: JSON.stringify({ mcpServers: { [name]: server } }) })
  await api('PATCH', '/api/mcp/servers/' + name, { enabled: true })
  const bot = bots.find((b) => b.installedPackage.agentKey === role)
  if (!bot) continue
  await api('PATCH', '/api/bots/' + bot.id, {
    approvalMode: process.env.LEVEL || 'ask',
    mcpServers: role === 'scout' ? [name, 'crustdata'] : [name],
    outbound: { policy: 'ask' },
    computer: 'off',
    applyToAllThreads: true,
  })
  for (const s of (await api('GET', `/api/bots/${bot.id}/skills`)).skills)
    if (!s.enabled && readFileSync(join(here, '..', 'team', 'skills', s.name, 'SKILL.md')))
      await api('PATCH', `/api/bots/${bot.id}/skills/${s.name}`, { enabled: true })
  say(`${bot.name}: own tools only, asks before anything else`)
}
// A bot with no list of its own can use every connected tool. Give the others a list without the ledger.
const all = (await api('GET', '/api/mcp/servers')).servers.map((s) => s.name).filter((n) => !n.startsWith('ledger-'))
for (const b of (await api('GET', '/api/bots')).bots)
  if (!bots.some((x) => x.id === b.id) && !b.mcpServers) {
    await api('PATCH', '/api/bots/' + b.id, { mcpServers: all })
    say(`${b.name}: kept out of the ledger`)
  }
console.log(`\nDone. Left for you:
  1. In OpenMausBot, turn on Advanced mode at the bottom of Settings. Then Apps, MCP servers: switch crustdata on and sign in.
  2. Open your approval page with npm run desk, and fill in Settings: who you are, and a test inbox.
  3. Tell Control: do the morning run.
  4. When that works, switch on the two routines under Automations.\n`)
