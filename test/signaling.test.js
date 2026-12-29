import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const native = fileURLToPath(new URL('../native/', import.meta.url))
const available = process.platform === 'darwin' && existsSync(join(native, '.build/tls/pj-ready'))
  && existsSync(join(native, '.build/tls/pjproject-2.18/build.mak'))
  && existsSync(join(native, '.build/openssl-openssl-3.5.6/lib/libssl.a'))
  && existsSync('/usr/bin/make') && existsSync('/usr/bin/clang') && existsSync('/usr/bin/xcrun')

function compile(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-sip-test-'))
  const binary = join(dir, 'phone-test')
  t.after(() => {
    assert.equal(dirname(dir), dirname(join(tmpdir(), 'dsh-sip-test-')))
    assert.ok(dir.startsWith(join(tmpdir(), 'dsh-sip-test-')))
    rmSync(dir, {recursive:true, force:true})
  })
  const SDKROOT = execFileSync('xcrun',['--show-sdk-path'],{encoding:'utf8', timeout:5000}).trim()
  execFileSync('/usr/bin/arch', ['-arm64','/usr/bin/make','-f','phone.mk','loopback-test',`TEST_BIN=${binary}`], {
    cwd:native, timeout:30000, stdio:'pipe',
    env:{...process.env, SDKROOT, CPLUS_INCLUDE_PATH:join(SDKROOT,'usr/include/c++/v1')},
  })
  return binary
}

// The SIP socket and the JSON pipe have independent delivery order. Keep early events.
function inbox() {
  const items = []
  let wake
  function push(value) { items.push(value); wake?.() }
  async function take(name, match) {
    const deadline = Date.now() + 4000
    while (true) {
      const index = items.findIndex(match)
      if (index !== -1) return items.splice(index, 1)[0]
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Missing ${name}; pending: ${JSON.stringify(items).slice(0,700)}`)), deadline-Date.now())
        wake = () => { clearTimeout(timeout); wake = undefined; resolve() }
      })
    }
  }
  return {push,take,has:match=>items.some(match)}
}

function packet(text) {
  const lines = text.split('\r\n')
  const header = key => lines.find(line => line.startsWith(`${key}:`))
  return { start:lines[0], header }
}

function respond(req, status, extra=[]) {
  const {header} = req
  return [`SIP/2.0 ${status}`, header('Via'), header('From'), `${header('To')};tag=proxy`,
    header('Call-ID'), header('CSeq'), ...extra, 'Content-Length: 0', '', ''].join('\r\n')
}

const options = {
  skip: available ? false : 'requires local macOS native build dependencies', timeout:60000,
}

async function setup(t, policy = {}) {
  const binary = compile(t)
  const udp = createSocket('udp4')
  udp.bind(0,'127.0.0.1')
  await once(udp,'listening')
  const proxy = `127.0.0.1:${udp.address().port}`
  const child = spawn(binary, [], {stdio:['pipe','pipe','ignore']})
  const closed = once(child,'close')
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL')
    udp.close()
    await closed
  })
  const events = inbox(), packets = inbox()
  const command = msg => child.stdin.write(`${JSON.stringify(msg)}\n`)
  const event = (key,value) => events.take(`${key}=${value}`, item => item[key] === value)
  const recv = prefix => packets.take(prefix, p => p.start.startsWith(prefix))
  let targetPort
  const send = msg => udp.send(msg, targetPort, '127.0.0.1')
  createInterface({input:child.stdout}).on('line', line => events.push(JSON.parse(line)))
  udp.on('message', (data, sender) => {
    const req = packet(data.toString())
    if (!req.start.startsWith('REGISTER ')) return packets.push(req)
    targetPort = sender.port
    const expires = /expires\s*[:=]\s*0\b/i.test(data.toString()) ? 0 : 300
    const contact = req.header('Contact').replace(/;expires=\d+/i,'')
    send(respond(req, '200 OK', [`${contact};expires=${expires}`,`Expires: ${expires}`]))
  })
  const domain = 'branch.example.invalid'
  command({op:'register',server:'127.0.0.1:5061',proxy,domain,user:'1001',password:'test-only',transport:'udp',...policy})
  await event('registration','online')
  const close = async () => {
    child.stdin.end('{"op":"unregister"}\n')
    const deadline = setTimeout(() => child.kill('SIGKILL'),5000)
    deadline.unref()
    assert.deepEqual(await closed,[0,null])
    clearTimeout(deadline)
  }
  return {proxy,domain,command,event,events,packets,recv,send,targetPort,close}
}

test('loopback: dial through proxy, then cancel incoming ring', options, async t => {
  const {proxy,domain,command,event,recv,send,targetPort,close} = await setup(t)

  command({op:'call',number:'1002'})
  const invite = await recv('INVITE ')
  assert.ok(invite.start.startsWith(`INVITE sip:1002@${domain}`), invite.start)
  assert.ok(invite.header('Route')?.includes(proxy))
  send(respond(invite,'180 Ringing',[`Contact: <sip:1002@${proxy}>`]))
  assert.equal((await event('stage','progress')).code,180)
  send(respond(invite,'486 Busy Here'))
  await recv('ACK ')
  const busy = await event('call','idle')
  assert.equal(busy.code,486)
  assert.equal(busy.localEnd,false)

  const request = (method, to=`To: <sip:1001@${domain}>`) => [
    `${method} sip:1001@127.0.0.1:${targetPort} SIP/2.0`,
    `Via: SIP/2.0/UDP ${proxy};branch=z9hG4bK-incoming`, 'Max-Forwards: 70',
    `From: <sip:1002@${domain}>;tag=caller`, to, 'Call-ID: loopback@localhost',
    `CSeq: 2 ${method}`, `Contact: <sip:1002@${proxy}>`, 'Content-Length: 0','','',
  ].join('\r\n')
  send(request('INVITE'))
  await recv('SIP/2.0 180 ')
  await event('call','incoming')
  await event('stage','ring_start')
  send(request('CANCEL'))
  const cancelled = await recv('SIP/2.0 487 ')
  send(request('ACK',cancelled.header('To')))
  await event('stage','ring_stop')
  await event('call','idle')
  await close()
})

// Decode G.711 μ-law and measure individual tones per packet so silence and
// different starting phases cannot cancel out a leaked microphone signal.
function analyze(data) {
  const samples = Array.from(data, byte => {
    const u = ~byte & 255
    const sample = (((u & 15) * 8 + 132) << ((u >> 4) & 7)) - 132
    return u & 128 ? -sample : sample
  })
  function amplitude(hz) {
    let re = 0, im = 0
    for (let i = 0; i < samples.length; i++) {
      const phase = 2 * Math.PI * i * hz / 8000
      re += samples[i] * Math.cos(phase)
      im += samples[i] * Math.sin(phase)
    }
    return 2 * Math.hypot(re, im) / samples.length
  }
  return { peak:Math.max(...samples.map(Math.abs)), mic:amplitude(1000), music:Math.max(...[440,550,660].map(amplitude)) }
}

test('loopback: DND, cancelled AA, delayed answer, muted and held audio over PCMU', options, async t => {
  const {proxy,domain,command,event,events,packets,send,targetPort,close} = await setup(t, {autoAnswer:true,delaySeconds:1,dnd:true})
  const rtp = createSocket('udp4')
  rtp.bind(0,'127.0.0.1')
  await once(rtp,'listening')
  t.after(() => rtp.close())
  const frames = []
  rtp.on('message', data => {
    if (data.length > 12 && data[0] === 128 && (data[1] & 127) === 0) frames.push(analyze(data.subarray(12)))
  })
  async function measure(expect) {
    await delay(180) // Let queued conference frames drain.
    frames.length = 0
    await delay(450)
    const max = key => Math.max(0,...frames.map(f=>f[key]))
    const details = `${expect}: ${frames.length} frames, mic=${max('mic').toFixed()}, music=${max('music').toFixed()}, peak=${max('peak')}`
    t.diagnostic(details)
    if (expect === 'silence') assert.ok(max('peak') < 64, details)
    if (expect === 'microphone') assert.ok(frames.filter(f=>f.mic>300).length >= 4, details)
    if (expect === 'music') {
      assert.ok(frames.filter(f=>f.music>300).length >= 4, details)
      assert.ok(max('mic') < max('music') * .1, details)
    }
  }
  const sdp = ['v=0','o=- 1 1 IN IP4 127.0.0.1','s=loopback','c=IN IP4 127.0.0.1','t=0 0',
    `m=audio ${rtp.address().port} RTP/AVP 0`, 'a=rtpmap:0 PCMU/8000','a=sendrecv',''].join('\r\n')
  function dialog(id) {
    const callId = `Call-ID: ${id}@localhost`
    const request = (method, to=`To: <sip:1001@${domain}>`) => {
      const body = method === 'INVITE' ? sdp : ''
      const branch = method === 'BYE' ? `${id}-bye` : id
      send([`${method} sip:1001@127.0.0.1:${targetPort} SIP/2.0`,
        `Via: SIP/2.0/UDP ${proxy};branch=z9hG4bK-${branch}`, 'Max-Forwards: 70',
        `From: <sip:1002@${domain}>;tag=caller-${id}`, to, callId,
        `CSeq: ${method === 'BYE' ? 3 : 2} ${method}`, `Contact: <sip:1002@${proxy}>`,
        ...(body ? ['Content-Type: application/sdp'] : []), `Content-Length: ${body.length}`,'',body].join('\r\n'))
    }
    const is = (code, method='INVITE') => p => p.start.startsWith(`SIP/2.0 ${code} `) &&
      p.header('Call-ID') === callId && p.header('CSeq')?.endsWith(` ${method}`)
    const recv = (code, method) => packets.take(`${id} ${code}`,is(code,method))
    return { request, recv, is }
  }

  const blocked = dialog('blocked')
  blocked.request('INVITE')
  blocked.request('ACK',(await blocked.recv(486)).header('To'))
  assert.ok(!packets.has(blocked.is(180)))
  assert.ok(!events.has(e=>e.call === 'incoming' || e.stage === 'ring_start'))

  command({op:'policy',autoAnswer:true,delaySeconds:1,dnd:false})
  await event('stage','policy_applied')
  const cancelled = dialog('cancelled')
  cancelled.request('INVITE')
  await cancelled.recv(180)
  await event('call','incoming')
  await event('stage','ring_start')
  cancelled.request('CANCEL')
  cancelled.request('ACK',(await cancelled.recv(487)).header('To'))
  await event('stage','ring_stop')
  await event('call','idle')
  await delay(1100)
  assert.ok(!packets.has(cancelled.is(200)) && !events.has(e=>e.call==='active' || e.stage==='mic_ready'))

  const call = dialog('answered')
  const start = performance.now()
  call.request('INVITE')
  await call.recv(180)
  const to = (await call.recv(200)).header('To')
  const elapsed = performance.now() - start
  t.diagnostic(`AA delay: ${Math.round(elapsed)}ms`)
  assert.ok(elapsed >= 950 && elapsed < 3000)
  call.request('ACK',to)
  await event('stage','ring_stop')
  await event('call','active')
  await measure('microphone')
  async function control(op, value, muted, held, expected) {
    command({op,[op==='hold'?'held':'muted']:value})
    await events.take(`${op} ${value}`, e=>e.muted===muted && e.held===held)
    await measure(expected)
  }
  await control('mute',true,true,false,'silence')
  await control('hold',true,true,true,'music')
  await control('hold',false,true,false,'silence')
  await control('mute',false,false,false,'microphone')
  await control('hold',true,false,true,'music')
  call.request('BYE',to)
  await call.recv(200,'BYE')
  const idle = await event('call','idle')
  assert.equal(idle.muted,false)
  assert.equal(idle.held,false)
  await close()
})
