#!/usr/bin/env node
import { join } from 'node:path'
import { HOME, db } from './db.mjs'
import { now } from './rules.mjs'
import { mcp } from './mcp.mjs'
import { desk } from './desk.mjs'
import { seed } from './seed.mjs'

const ROLES = ['control', 'scout', 'judge', 'writer', 'followup']
const [cmd, ...rest] = process.argv.slice(2)

if (cmd === 'mcp') {
  const role = rest[rest.indexOf('--role') + 1]
  if (!ROLES.includes(role)) {
    console.error('Pick a role: ' + ROLES.join(', '))
    process.exit(2)
  }
  mcp(role)
} else if (cmd === 'desk') desk()
else if (cmd === 'seed' && rest[0]) console.log(seed(rest[0]))
else if (cmd === 'backup') {
  const to = join(HOME, `backup-${now().slice(0, 10)}.db`)
  db.exec(`VACUUM INTO '${to.replace(/'/g, "''")}'`)
  console.log('Saved ' + to)
} else console.log('Use: desk | seed <file> | backup | mcp --role <role>')
