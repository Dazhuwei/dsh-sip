import test from 'node:test'
import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { createPhone } from '../index.js'

for (const viaProxy of [false, true]) test(`native SIP REGISTER and de-registration: ${viaProxy ? 'proxy' : 'direct'}`, {timeout:15000}, async t => {
  const socket = createSocket('udp4')
  const phone = createPhone()
  t.after(() => { phone.dispose(); socket.close() })
  socket.bind(0, '127.0.0.1')
  await once(socket,'listening')
  const destination = `127.0.0.1:${socket.address().port}`
  const server = viaProxy ? '127.0.0.1:5061' : destination
  const proxy = viaProxy ? destination : ''
  const domain = 'branch.example.invalid'
  let registered = false, removed = false
  socket.on('message', (packet, sender) => {
    const lines = packet.toString().split('\r\n')
    if (!lines[0].startsWith('REGISTER ')) return
    const header = name => lines.find(line => line.toLowerCase().startsWith(name.toLowerCase()+':'))
    assert.ok(lines[0].startsWith(`REGISTER sip:${server}`), lines[0])
    assert.ok(header('To').includes(`1001@${domain}`))
    if (viaProxy) assert.ok(header('Route')?.includes(proxy))
    else assert.equal(header('Route'), undefined)
    const contact = header('Contact')
    const expires = /expires\s*[:=]\s*0\b/i.test(packet.toString()) ? 0 : 300
    if (expires) registered = true
    else removed = true
    const response = ['SIP/2.0 200 OK',header('Via'),header('From'),header('To')+';tag=local',
      header('Call-ID'),header('CSeq'),contact.replace(/;expires=\d+/i,'')+';expires='+expires,
      'Expires: '+expires,'Content-Length: 0','',''].join('\r\n')
    socket.send(response,sender.port,sender.address)
  })
  phone.command({op:'register',server,proxy,domain,user:'1001',password:'test-only',transport:'udp'})
  for (let i=0;i<160 && phone.command({op:'status'}).registration==='registering';i++) await delay(50)
  const status = phone.command({op:'status'})
  assert.equal(status.registration,'online', JSON.stringify(status))
  assert.ok(registered)
  phone.command({op:'unregister'})
  for (let i=0;i<80 && !removed;i++) await delay(50)
  assert.ok(removed,'missing REGISTER with expiry zero')
})
