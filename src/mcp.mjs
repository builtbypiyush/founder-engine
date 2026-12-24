// A small MCP server over stdio. One process per bot, holding only that bot's tools.
import { Refuse, log } from './rules.mjs'
import { TOOLS } from './tools.mjs'

export function mcp(role) {
  const mine = Object.entries(TOOLS).filter(([, t]) => t.roles === '*' || t.roles.includes(role))
  const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')
  let buf = ''
  process.stdin
    .setEncoding('utf8')
    .on('data', (c) => {
      buf += c
      let i
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (line) one(line)
      }
    })
    .on('end', () => process.exit(0))
  function one(line) {
    let q
    try {
      q = JSON.parse(line)
    } catch {
      return send({ id: null, error: { code: -32700, message: 'Bad JSON' } })
    }
    if (q.id === undefined) return
    if (q.method === 'initialize')
      return send({
        id: q.id,
        result: {
          protocolVersion: q.params?.protocolVersion || '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: `founder-ledger-${role}`, version: '1.0.0' },
        },
      })
    if (q.method === 'ping') return send({ id: q.id, result: {} })
    if (q.method === 'tools/list')
      return send({ id: q.id, result: { tools: mine.map(([name, t]) => ({ name, description: t.d, inputSchema: t.s })) } })
    if (q.method === 'tools/call') {
      const t = mine.find(([n]) => n === q.params?.name)?.[1],
        reply = (o, isError = false) =>
          send({ id: q.id, result: { content: [{ type: 'text', text: typeof o === 'string' ? o : JSON.stringify(o, null, 1) }], isError } })
      if (!t) return reply(`No tool "${q.params?.name}" for the ${role} role.`, true)
      const a = q.params.arguments || {},
        miss = (t.s.required || []).filter((k) => a[k] === undefined),
        extra = Object.keys(a).filter((k) => !(k in t.s.properties))
      if (miss.length || extra.length)
        return reply(`${miss.length ? 'Missing: ' + miss.join(', ') + '. ' : ''}${extra.length ? 'Unknown: ' + extra.join(', ') + '.' : ''}`, true)
      for (const [k, v] of Object.entries(a)) {
        const e = t.s.properties[k].enum,
          ty = t.s.properties[k].type
        if (e && !e.includes(v)) return reply(`${k} must be one of: ${e.join(', ')}.`, true)
        if (ty === 'string' && typeof v !== 'string') return reply(`${k} must be text.`, true)
        if (ty === 'array' && !Array.isArray(v)) return reply(`${k} must be a list.`, true)
      }
      try {
        return reply(t.f(a, role))
      } catch (e) {
        log(role, a.id, e instanceof Refuse ? 'refused' : 'error', `${q.params.name}: ${e.message}`)
        return reply(e instanceof Refuse ? e.message : 'The ledger hit an error: ' + e.message, true)
      }
    }
    send({ id: q.id, error: { code: -32601, message: 'Not supported' } })
  }
}
