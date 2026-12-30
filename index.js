import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

export const inject = ['webServer', 'connection']
const executable = fileURLToPath(new URL('./native/phone', import.meta.url))
const initial = () => ({ registration: 'offline', call: 'idle', peer: '', muted: false, held: false, autoAnswerAt: null, error: '' })
const stages = new Set(['mic_denied', 'mic_pending', 'mic_ready', 'invite_started', 'ring_failed',
  'media_ready', 'media_failed', 'dial_failed', 'ring_start', 'ring_stop', 'progress',
  'auto_answer', 'auto_cancelled', 'dnd_rejected', 'hold_failed'])
const matches = (value, pattern) => typeof value === 'string' && pattern.test(value)
function address(value) {
  if (!matches(value, /^[a-z0-9.-]{1,253}(:[1-9]\d{0,4})?$/i)) return false
  const [host, port] = value.split(':')
  return (!port || +port <= 65535) && host.split('.').every(part => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
}

function engineReady() {
  try {
    accessSync(executable, constants.X_OK)
    return true
  } catch {
    return false
  }
}

export function createPhone(launch = spawn, ready = launch === spawn ? engineReady : () => true) {
  let state = initial(), engine, timer, disposed = false
  let ringEnabled = true
  let policy = { autoAnswer: false, delaySeconds: 3, dnd: false }
  const logs = []
  function record(event, code) {
    // Keep only known event names and numeric diagnostics, never command or packet contents.
    const entry = { at: Date.now(), event }
    if (Number.isInteger(code) && code > 0 && code < 1000000) entry.code = code
    logs.push(entry)
    if (logs.length > 100) logs.shift()
  }
  const snapshot = () => ({ ...state, ...policy, engineReady: !!engine || ready(), ringEnabled, logs: logs.slice() })
  function stop() {
    clearTimeout(timer)
    state.autoAnswerAt = null
    if (policy.autoAnswer) {
      policy.autoAnswer = false
      record('aa_off')
    }
    const child = engine
    engine = undefined
    if (!child) return
    child.stdin.end('{"op":"unregister"}\n')
    const deadline = setTimeout(() => child.kill('SIGKILL'), 4000)
    deadline.unref()
    child.once('close', () => clearTimeout(deadline))
  }
  function start() {
    const child = engine = launch(executable, [], { stdio: ['pipe', 'pipe', 'ignore'], env: { PATH: '/usr/bin:/bin' } })
    state = { ...initial(), registration: 'registering' }
    function fail() {
      if (engine !== child) return
      record('engine_failed')
      stop()
      state = { ...initial(), registration: 'failed', error: state.error || 'engine_failed', code: state.code }
    }
    timer = setTimeout(fail, 45000)
    timer.unref()
    child.once('error', fail)
    child.once('close', fail)
    child.stdin.on('error', fail)
    const lines = createInterface({ input: child.stdout })
    lines.on('error', fail)
    lines.on('line', line => {
      if (child !== engine) return
      let event
      try { event = JSON.parse(line) } catch { return }
      if (!event || typeof event !== 'object') return
      if (stages.has(event.stage)) record(event.stage, event.pjCode ?? event.code)
      if (['auto_answer', 'auto_cancelled', 'dnd_rejected', 'mic_denied', 'mic_pending'].includes(event.stage)) state.autoAnswerAt = null
      if (['online', 'failed', 'offline', 'registering'].includes(event.registration)) {
        state.registration = event.registration
        state.code = Number.isInteger(event.code) ? event.code : undefined
        if (event.registration !== 'registering') clearTimeout(timer)
        if (event.registration !== 'registering') record(event.registration, state.code)
        if (event.registration === 'online' && state.error === 'engine_failed') state.error = ''
      }
      if (['idle', 'incoming', 'dialing', 'active'].includes(event.call)) {
        state.autoAnswerAt = null
        if (event.call === 'incoming') {
          if (policy.autoAnswer && !policy.dnd) state.autoAnswerAt = Date.now() + policy.delaySeconds * 1000
          state.error = ''
          delete state.callFailure
        }
        if (event.call === 'idle') {
          const code = Number.isInteger(event.code) ? event.code : 0
          const failed = state.call === 'dialing' && !event.localEnd && code >= 300
          if (failed) state.callFailure = code
          record(failed ? 'outbound_failed' : 'ended', code)
        } else if (event.call !== 'dialing') record(event.call)
        state.call = event.call
        if (typeof event.peer === 'string') state.peer = event.peer.slice(0, 128)
        if (event.call === 'idle') Object.assign(state, { peer: '', muted: false, held: false })
      }
      if (state.call === 'active') {
        if (typeof event.held === 'boolean' && event.held !== state.held) {
          state.held = event.held
          record(event.held ? 'held' : 'resumed')
        }
        if (typeof event.muted === 'boolean' && event.muted !== state.muted) {
          state.muted = event.muted
          record(event.muted ? 'muted' : 'unmuted')
        }
      }
      if (typeof event.error === 'string') {
        state.error = event.error.slice(0, 120)
        if (!stages.has(event.stage)) record('local_error', event.pjCode)
      }
      if (['failed', 'offline'].includes(state.registration) && state.call === 'idle') stop()
    })
  }
  function command(input) {
    const reject = error => {
      record(error)
      return { ...snapshot(), error }
    }
    if (disposed) return reject('unavailable')
    const op = input?.op
    let payload = { op }
    switch (op) {
      case 'status': return snapshot()
      case 'clearLogs': logs.length = 0; return snapshot()
      case 'policy': {
        const { autoAnswer, delaySeconds, dnd } = input
        if (typeof autoAnswer !== 'boolean' || typeof dnd !== 'boolean' ||
            !Number.isInteger(delaySeconds) || delaySeconds < 0 || delaySeconds > 60) return reject('invalid_policy')
        const next = { autoAnswer: autoAnswer && !dnd, delaySeconds, dnd }
        if (next.autoAnswer !== policy.autoAnswer) record(next.autoAnswer ? 'aa_on' : 'aa_off')
        if (dnd !== policy.dnd) record(dnd ? 'dnd_on' : 'dnd_off')
        if (delaySeconds !== policy.delaySeconds) record('delay_changed')
        policy = next
        if (!policy.autoAnswer) state.autoAnswerAt = null
        if (engine) engine.stdin.write(JSON.stringify({ op, ...policy }) + '\n')
        return snapshot()
      }
      case 'ring':
        if (typeof input.enabled !== 'boolean') return reject('invalid_action')
        ringEnabled = input.enabled
        record(ringEnabled ? 'ring_on' : 'ring_off')
        if (engine) engine.stdin.write(JSON.stringify({ op, enabled: ringEnabled }) + '\n')
        return snapshot()
      case 'unregister':
        stop()
        state = initial()
        record('unregister')
        return snapshot()
      case 'register': {
        if (engine) return reject('busy')
        if (!ready()) return reject('engine_missing')
        const { server, proxy = '', user, password, transport } = input
        if (proxy !== '' && !address(proxy)) return reject('invalid_proxy')
        const auth = input.auth || user, domain = input.domain || server
        if (!address(server) || !address(domain) || !matches(user, /^[a-z0-9_.+*-]{1,96}$/i) ||
            !matches(auth, /^[a-z0-9_.+*@-]{1,128}$/i) || !matches(password, /^[^\x00-\x1f\x7f]{1,256}$/u) ||
            !['udp', 'tcp', 'tls'].includes(transport)) return reject('invalid_account')
        payload = { op, server, proxy, domain, user, auth, password, transport, ringEnabled, ...policy }
        record('registering')
        record(proxy ? 'proxy_route' : 'direct_route')
        record(transport)
        start()
        break
      }
      case 'call':
        if (!engine || state.registration !== 'online') return reject('unavailable')
        if (state.call !== 'idle') return reject('busy')
        if (!matches(input.number, /^\+?[0-9*#]{1,48}$/)) return reject('invalid_number')
        payload.number = input.number
        delete state.callFailure
        record('dialing')
        Object.assign(state, { call: 'dialing', peer: input.number })
        break
      case 'answer': if (state.call !== 'incoming') return reject('invalid_action'); break
      case 'hangup': if (state.call === 'idle') return reject('invalid_action'); break
      case 'mute':
        if (state.call !== 'active' || state.held || typeof input.muted !== 'boolean') return reject('invalid_action')
        payload.muted = input.muted
        break
      case 'hold':
        if (state.call !== 'active' || typeof input.held !== 'boolean') return reject('invalid_action')
        payload.held = input.held
        break
      case 'dtmf':
        if (state.call !== 'active' || state.held || !matches(input.digit, /^[0-9*#]$/)) return reject('invalid_action')
        payload.digit = input.digit
        break
      default: return reject('invalid_action')
    }
    if (op === 'answer' || op === 'hangup') {
      state.autoAnswerAt = null
      record(op)
    }
    state.error = ''
    engine.stdin.write(JSON.stringify(payload) + '\n')
    return snapshot()
  }
  return { command, dispose() { disposed = true; stop() } }
}

export function apply(ctx) {
  const phone = createPhone()
  ctx.effect(() => () => phone.dispose())
  // DSH dispatches exact /api routes only for authenticated owner peers.
  ctx.connection.fetch.register({
    path: '/api/dsh-sip.command', methods: ['POST'], requestBody: 'buffered',
    async fetch(request) {
      const origin = new URL(ctx.webServer.getOrigin())
      if (request.signal.aborted || ctx.connection.allowsRemoteAuthorities ||
          !['127.0.0.1', '[::1]'].includes(origin.hostname)) {
        return new Response(null, { status: 403 })
      }
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return new Response(null, { status: 415 })
      const text = await request.text()
      if (Buffer.byteLength(text) > 4096) return new Response(null, { status: 413 })
      let body
      try { body = JSON.parse(text) } catch { return new Response(null, { status: 400 }) }
      if (body?.type !== 'client-request' || body.method !== 'dsh-sip.command' ||
          typeof body.rpcId !== 'string' || !body.rpcId || typeof body.payload?.op !== 'string' || request.signal.aborted)
        return new Response(null, { status: 400 })
      return Response.json({ type: 'server-response', rpcId: body.rpcId,
        result: { ok: true, value: phone.command(body.payload) } }, { headers: { 'cache-control': 'no-store' } })
    }
  })
}
