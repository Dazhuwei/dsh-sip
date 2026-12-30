import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { apply, createPhone } from '../index.js'

const account = { op: 'register', server: '127.0.0.1:5060', user: '101', password: 'sample-only', transport: 'udp' }
function fixture(t) {
  const sent = []
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() })
  child.stdin.on('data', chunk => sent.push(JSON.parse(chunk)))
  const phone = createPhone((path, args) => { assert.deepEqual(args, []); return child })
  t.after(() => { phone.dispose(); child.emit('close') })
  return { sent, cmd: phone.command, emit: e => child.stdout.write(JSON.stringify(e) + '\n') }
}

test('missing engine blocks registration and status picks up a manual build', () => {
  let ready = false
  const phone = createPhone(() => assert.fail('unexpected launch'), () => ready)
  assert.equal(phone.command({op:'status'}).engineReady, false)
  const result = phone.command(account)
  assert.equal(result.error, 'engine_missing')
  assert.equal(JSON.stringify(result).includes(account.password), false)
  ready = true
  assert.equal(phone.command({op:'status'}).engineReady, true)
  phone.dispose()
})

test('reject malformed accounts before launch, never echo credentials', t => {
  const {cmd, sent, emit} = fixture(t)
  for (const proxy of ['host:65536', 'sip:host', 'one two', 'host;hide', 'host\r\n'])
    assert.equal(cmd({...account, proxy}).error, 'invalid_proxy')
  for (const server of ['a:65536', 'a;b', 'sip:pbx', 'bad\r\n', '1..2'])
    assert.equal(cmd({...account, server}).error, 'invalid_account')
  assert.equal(sent.length, 0)
  assert.equal(cmd(account).registration, 'registering')
  assert.equal(cmd(account).error, 'busy')
  emit({registration:'failed',code:403,password:account.password})
  const status = cmd({op:'status'})
  assert.equal(status.code, 403)
  assert.ok(!JSON.stringify(status).includes(account.password))
})

test('AA is opt-in, bounded and disarmed on sign out; DND takes priority', t => {
  const {cmd, emit, sent} = fixture(t)
  const status = () => cmd({op:'status'})
  const policy = {op:'policy', autoAnswer:true, delaySeconds:3, dnd:false}
  assert.equal(status().autoAnswer,false)
  assert.equal(status().dnd,false)
  assert.equal(status().delaySeconds,3)
  for (const delaySeconds of [-1,61,0.5,'5',null])
    assert.equal(cmd({...policy,delaySeconds}).error,'invalid_policy')
  assert.equal(cmd({...policy,autoAnswer:1}).error,'invalid_policy')
  assert.equal(cmd({...policy,delaySeconds:0}).delaySeconds,0)
  assert.equal(cmd({...policy,delaySeconds:60}).delaySeconds,60)
  cmd(policy)
  cmd(account)
  assert.equal(sent[0].autoAnswer,true)
  emit({registration:'online'})
  const before = Date.now()
  emit({call:'incoming'})
  assert.ok(status().autoAnswerAt>=before+3000)
  assert.ok(status().autoAnswerAt<=Date.now()+3000)
  cmd({...policy,autoAnswer:false})
  assert.equal(status().autoAnswerAt,null)
  assert.equal(status().call,'incoming')
  cmd({...policy,dnd:true})
  assert.equal(status().autoAnswer,false)
  assert.equal(status().dnd,true)
  assert.deepEqual(sent.at(-1),{...policy,autoAnswer:false,dnd:true})
  emit({stage:'dnd_rejected',code:486})
  emit({call:'idle',code:486})
  assert.equal(status().callFailure,undefined)
  cmd(policy)
  emit({call:'incoming'})
  emit({stage:'mic_denied'})
  assert.equal(status().autoAnswerAt,null)
  assert.equal(status().call,'incoming')
  assert.equal(cmd({op:'unregister'}).autoAnswer,false)
})

test('hold follows the media acknowledgement, preserves mute and resets at hangup', t => {
  const {cmd, emit, sent} = fixture(t)
  const status = () => cmd({op:'status'})
  const hold = {op:'hold',held:true}
  cmd(account)
  emit({registration:'online'})
  emit({call:'incoming'})
  assert.equal(cmd(hold).error,'invalid_action')
  emit({call:'active'})
  assert.equal(cmd({...hold,held:'yes'}).error,'invalid_action')
  cmd({op:'mute',muted:true})
  emit({muted:true})
  assert.equal(cmd(hold).held,false)
  assert.deepEqual(sent.at(-1),hold)
  emit({held:true,muted:true})
  assert.equal(status().held,true)
  assert.equal(cmd({op:'mute',muted:false}).error,'invalid_action')
  assert.equal(cmd({op:'dtmf',digit:'7'}).error,'invalid_action')
  cmd({op:'hold',held:false})
  emit({held:false,muted:true})
  assert.equal(status().muted,true)
  assert.equal(status().held,false)
  emit({held:true,muted:true})
  cmd({op:'hangup'})
  emit({call:'idle'})
  emit({held:true,muted:true})
  assert.equal(status().held,false)
  assert.equal(status().muted,false)
})

test('outbound state guards, DTMF and mute', t => {
  const {cmd, emit, sent} = fixture(t)
  cmd(account)
  const dial = {op:'call', number:'+123'}
  assert.equal(cmd(dial).error, 'unavailable')
  emit({registration:'online'})
  assert.equal(cmd({...dial,number:'101@foreign'}).error,'invalid_number')
  assert.equal(cmd(dial).call,'dialing')
  assert.equal(cmd(dial).error,'busy')
  emit({call:'active'})
  cmd({op:'mute',muted:true})
  emit({muted:true})
  assert.equal(cmd({op:'dtmf',digit:'#'}).muted,true)
  assert.equal(cmd({op:'dtmf',digit:'12'}).error,'invalid_action')
  cmd({op:'hangup'})
  emit({call:'idle'})
  assert.equal(cmd({op:'status'}).muted,false)
  assert.deepEqual(sent.map(x=>x.op),['register','call','mute','dtmf','hangup'])
})

test('a failed outbound call preserves registration, redacts details and supports clearing', t => {
  const {cmd,emit} = fixture(t)
  cmd({...account,proxy:'private.example.org'})
  emit({registration:'online',code:200})
  const number = '12345678901'
  cmd({op:'call',number})
  emit({stage:'invite_started',peer:number})
  emit({stage:'progress',code:180})
  emit({stage:'untrusted '+number})
  emit({call:'idle',code:403})
  const s = cmd({op:'status'})
  assert.equal(s.registration,'online')
  assert.equal(s.code,200)
  assert.equal(s.callFailure,403)
  assert.deepEqual(s.logs.slice(-3).map(x=>x.event),['invite_started','progress','outbound_failed'])
  for (const detail of [account.password,account.server,'private.example.org',number])
    assert.ok(!JSON.stringify(s.logs).includes(detail))
  assert.equal(cmd({op:'call',number}).callFailure,undefined)
  cmd({op:'hangup'})
  emit({call:'idle',localEnd:true,code:487})
  assert.equal(cmd({op:'status'}).callFailure,undefined)
  for(let i=0;i<105;i++) emit({stage:'progress',code:183})
  assert.equal(cmd({op:'status'}).logs.length,100)
  assert.deepEqual(cmd({op:'clearLogs'}).logs,[])
})

test('ring preference reaches native process before registration and during incoming call', t => {
  const {cmd,emit,sent} = fixture(t)
  assert.equal(cmd({op:'status'}).ringEnabled,true)
  cmd({op:'ring',enabled:false})
  cmd(account)
  assert.equal(sent[0].ringEnabled,false)
  emit({registration:'online'})
  emit({call:'incoming',peer:'test-only'})
  assert.equal(cmd({op:'ring',enabled:true}).call,'incoming')
  assert.deepEqual(sent.at(-1),{op:'ring',enabled:true})
  assert.ok(!JSON.stringify(cmd({op:'status'}).logs).includes('test-only'))
})

test('incoming calls require manual answer; ignore late events after sign out', t => {
  const {cmd, emit, sent} = fixture(t)
  cmd(account)
  emit({registration:'online'})
  emit({call:'incoming',peer:'202'})
  assert.equal(sent.length,1)
  assert.equal(cmd({op:'answer'}).peer,'202')
  cmd({op:'unregister'})
  emit({call:'active'})
  assert.equal(cmd({op:'status'}).call,'idle')
})

test('desktop POST route validates RPC envelope and rejects remote hosts', async t => {
  let route, origin = 'http://127.0.0.1:12345'
  const connection = { allowsRemoteAuthorities:false, fetch:{register(r) { route = r }}}
  apply({effect: fn => t.after(fn()), webServer:{getOrigin:()=>origin}, connection})
  assert.equal(route.path,'/api/dsh-sip.command')
  assert.deepEqual(route.methods,['POST'])
  const envelope = {type:'client-request',rpcId:'unit',method:'dsh-sip.command',payload:{op:'status'}}
  const request = (body=JSON.stringify(envelope), type='application/json') => route.fetch(new Request(origin+route.path,
    {method:'POST',headers:{'content-type':type},body}))
  const response = await request()
  assert.equal(response.headers.get('cache-control'),'no-store')
  const reply = await response.json()
  assert.equal(reply.rpcId,'unit')
  assert.equal(reply.type,'server-response')
  assert.equal(reply.result.value.registration,'offline')
  assert.equal((await request(JSON.stringify({...envelope,method:'other'}))).status,400)
  assert.equal((await request('{')).status,400)
  assert.equal((await request('{}','text/plain')).status,415)
  assert.equal((await request('x'.repeat(4097))).status,413)
  connection.allowsRemoteAuthorities = true
  assert.equal((await request()).status,403)
  connection.allowsRemoteAuthorities = false
  origin = 'https://example.org'
  assert.equal((await request()).status,403)
})
