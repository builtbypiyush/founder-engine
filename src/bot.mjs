// Calls one ledger tool the way a bot does: a real MCP process holding only that bot's tools. Used by the demo and the tests.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const CLI = fileURLToPath(new URL('./cli.mjs', import.meta.url))

export function call(role, name, args = {}, env = process.env) {
  const lines = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { id: 2, method: 'tools/call', params: { name, arguments: args } },
  ].map((m) => JSON.stringify({ jsonrpc: '2.0', ...m }))
  const out = execFileSync(process.execPath, ['--no-warnings', CLI, 'mcp', '--role', role], { input: lines.join('\n') + '\n', env })
  const { result } = out
    .toString()
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
    .find((x) => x.id === 2)
  const text = result.content[0].text
  return result.isError ? { error: text } : JSON.parse(text)
}
