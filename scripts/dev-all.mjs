#!/usr/bin/env node
/**
 * R36: Executor concorrente zero-dependência para `npm run dev:all`
 * (substitui `npx concurrently` sem dependência não declarada no package.json).
 * Suporta Windows (`npm.cmd` via ComSpec sem EINVAL no Node 22+) e POSIX (`npm`),
 * logs prefixados legíveis por serviço e encerramento limpo da árvore de processos.
 */
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..')
const IS_WIN = process.platform === 'win32'
const USE_COLOR = Boolean(process.stdout.isTTY && !process.env.NO_COLOR)

const SERVICES = [
  { name: 'api', script: 'dev:api', color: '\x1b[35m' },
  { name: 'web', script: 'dev', color: '\x1b[36m' },
]

function formatPrefix(name, color) {
  const tag = `[${name}]`
  return USE_COLOR ? `${color}${tag}\x1b[0m ` : `${tag} `
}

function attachPrefixedStream(stream, target, prefix) {
  if (!stream) return { flush() {} }
  let remainder = ''
  const writeLines = (chunk) => {
    const text = remainder + chunk.toString('utf8')
    const lines = text.split(/\r?\n/)
    remainder = lines.pop() ?? ''
    for (const line of lines) {
      target.write(`${prefix}${line}\n`)
    }
  }
  const flush = () => {
    if (remainder.length > 0) {
      target.write(`${prefix}${remainder}\n`)
      remainder = ''
    }
  }
  stream.on('data', writeLines)
  stream.on('end', flush)
  return { flush }
}

function spawnNpmScript(scriptName) {
  const env = {
    ...process.env,
    ...(USE_COLOR && !process.env.FORCE_COLOR ? { FORCE_COLOR: '1' } : {}),
  }

  if (IS_WIN) {
    const comspec = process.env.ComSpec || 'cmd.exe'
    return spawn(comspec, ['/d', '/s', '/c', 'npm.cmd', 'run', scriptName], {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
  }

  return spawn('npm', ['run', scriptName], {
    cwd: ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
}

function terminateChildTree(child, signal) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  if (IS_WIN) {
    if (child.pid) {
      try {
        spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true,
        })
        return
      } catch {
        // fallback abaixo
      }
    }
    try {
      child.kill()
    } catch {
      // processo já encerrado
    }
    return
  }

  if (child.pid) {
    try {
      process.kill(-child.pid, signal)
      return
    } catch {
      // fallback abaixo se não for líder de grupo
    }
  }
  try {
    child.kill(signal)
  } catch {
    // processo já encerrado
  }
}

function run() {
  const entries = SERVICES.map((svc) => {
    const child = spawnNpmScript(svc.script)
    const prefix = formatPrefix(svc.name, svc.color)
    const out = attachPrefixedStream(child.stdout, process.stdout, prefix)
    const err = attachPrefixedStream(child.stderr, process.stderr, prefix)
    return { ...svc, child, out, err, closed: false }
  })

  let shuttingDown = false
  let exitCode = 0
  let forceTimer = null

  const maybeFinish = () => {
    if (entries.every((e) => e.closed)) {
      if (forceTimer) clearTimeout(forceTimer)
      process.exit(exitCode)
    }
  }

  const shutdown = (signal, code) => {
    if (shuttingDown) return
    shuttingDown = true
    exitCode = code

    for (const entry of entries) {
      entry.out.flush()
      entry.err.flush()
      terminateChildTree(entry.child, signal)
    }

    forceTimer = setTimeout(() => {
      for (const entry of entries) {
        if (!entry.closed) terminateChildTree(entry.child, 'SIGKILL')
      }
      process.exit(exitCode)
    }, 3000)
    forceTimer.unref()
    maybeFinish()
  }

  process.on('SIGINT', () => {
    process.stdout.write('\n[dev:all] Recebido SIGINT — encerrando serviços...\n')
    shutdown('SIGINT', 0)
  })
  process.on('SIGTERM', () => {
    process.stdout.write('\n[dev:all] Recebido SIGTERM — encerrando serviços...\n')
    shutdown('SIGTERM', 0)
  })
  if (IS_WIN) {
    process.on('SIGBREAK', () => {
      process.stdout.write('\n[dev:all] Recebido SIGBREAK — encerrando serviços...\n')
      shutdown('SIGINT', 0)
    })
  }

  for (const entry of entries) {
    entry.child.on('error', (error) => {
      entry.closed = true
      process.stderr.write(`[dev:all] Falha ao iniciar "${entry.name}": ${error.message}\n`)
      shutdown('SIGTERM', 1)
    })

    entry.child.on('close', (code, signal) => {
      entry.closed = true
      entry.out.flush()
      entry.err.flush()
      if (!shuttingDown) {
        const reason = signal ? `sinal ${signal}` : `código ${code ?? 0}`
        process.stderr.write(`[dev:all] Serviço "${entry.name}" encerrou (${reason}) — parando demais serviços.\n`)
        shutdown('SIGTERM', code ?? 1)
      } else {
        maybeFinish()
      }
    })
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
const selfPath = path.resolve(__filename)
const isMain =
  Boolean(invokedPath) &&
  (IS_WIN ? invokedPath.toLowerCase() === selfPath.toLowerCase() : invokedPath === selfPath)

if (isMain) {
  run()
}
