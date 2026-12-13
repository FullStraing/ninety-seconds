import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { z } from 'zod'
import { composeAgents } from './compose.ts'
import type { Ask } from './compose.ts'
import type { Agents } from './types.ts'

const TIMEOUT_MS = 120_000
/** Claude Code needs these to find its own sign-in. Keys from .env stay out. */
const PASSED_ON = ['HOME', 'PATH', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TMPDIR', 'CLAUDE_CONFIG_DIR', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY']

export type RunClaude = (args: readonly string[], input: string) => Promise<string>

const ResultSchema = z.object({
  type: z.literal('result'),
  is_error: z.boolean(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
})

export function childEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => PASSED_ON.includes(name)))
}

const runClaude: RunClaude = (args, input) =>
  new Promise((resolve, reject) => {
    const child = spawn('claude', args, { cwd: tmpdir(), env: childEnv(process.env), stdio: ['pipe', 'pipe', 'pipe'], timeout: TIMEOUT_MS })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk))
    child.on('error', (error) => reject(new Error(`Could not start Claude Code. Is it installed? ${error.message}`)))
    child.on('close', (_code, signal) => {
      const output = Buffer.concat(out).toString()
      if (signal) reject(new Error('Claude Code took too long to answer'))
      else if (output.trim()) resolve(output) // failures carry their reason in the output
      else reject(new Error(`Claude Code failed: ${Buffer.concat(err).toString().trim().slice(-400)}`))
    })
    child.stdin.on('error', () => undefined) // an early exit is reported by 'close'
    child.stdin.end(input)
  })

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line)
  } catch {
    return null
  }
}

function answerIn(output: string): unknown {
  const result = output.split('\n').map((line) => ResultSchema.safeParse(parseLine(line))).find(({ success }) => success)?.data
  if (!result) throw new Error('Claude Code gave no answer')
  if (result.is_error) throw new Error(`Claude Code: ${result.result ?? 'unknown error'}`)
  return result.structured_output
}

const argsFor = (model: string, system: string, schema: z.ZodType, effort: string): readonly string[] => [
  '-p',
  '--input-format', 'stream-json',
  '--output-format', 'stream-json',
  '--verbose',
  '--json-schema', JSON.stringify(z.toJSONSchema(schema, { target: 'draft-7' })),
  '--model', model,
  '--effort', effort,
  '--system-prompt', system,
  // A plain question and answer: no tools, settings, servers, skills or saved sessions.
  '--tools', '',
  '--restricted',
  '--strict-mcp-config',
  '--disable-slash-commands',
  '--no-session-persistence',
]

/** Runs the agents through the Claude Code sign-in on this machine, within the plan's limits. */
export function createSubscriptionAgents(model: string, run: RunClaude = runClaude): Agents {
  const ask: Ask = async (schema, system, content, effort) => {
    const message = JSON.stringify({ type: 'user', message: { role: 'user', content } })
    const answer = schema.safeParse(answerIn(await run(argsFor(model, system, schema, effort), `${message}\n`)))
    if (!answer.success) throw new Error('Claude Code returned an unusable answer')
    return answer.data
  }
  return composeAgents(model, ask)
}
