import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer,clientIP} from '../server.js'

async function api(t,trustProxy=false) {
  const server=createServer({trustProxy})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  const url='http://127.0.0.1:'+server.address().port
  async function post(path,body,token,status=200,headers={}) {
    const res=await fetch(url+'/api/'+path,{
      method:'POST',headers:{'Content-Type':'application/json',Origin:url,
        ...(token?{Authorization:'Bearer '+token}:{}),...headers},
      body:JSON.stringify(body),signal:AbortSignal.timeout(4000)})
    const data=await res.json()
    assert.equal(res.status,status,path+' '+(data.error||''))
    return data
  }
  return {url,post}
}
async function pair(t,limit) {
  const {post}=await api(t)
  const {code,token:w}=await post('create',{limit},null,201)
  const {token:b}=await post('join',{code})
  return {post,code,w,b}
}
const pos=s=>(8-Number(s[1]))*8+'abcdefgh'.indexOf(s[0])
const action=(code,version,m)=>({code,version,from:pos(m),to:pos(m.slice(2))})

test('Two sessions, long polling, authentication, third player and refresh',async t=>{
  const {post,url}=await api(t)
  assert.deepEqual(await (await fetch(url+'/health')).json(),{ok:true})
  assert.equal((await fetch(url+'/api/rooms')).status,404)
  const {code,token:w}=await post('create',{limit:5},null,201)
  assert.match(code,/^[A-HJ-NP-Z2-9]{6}$/)
  assert.match(w,/^[a-f0-9]{64}$/)
  await post('move',action(code,0,'a2a3'),w,409)
  const watching=post('sync',{code,version:0,online:false},w)
  const {token:b}=await post('join',{code})
  assert.notEqual(w,b)
  const joined=await watching
  assert.equal(joined.ready,true)
  assert.equal(joined.legal.length,20)
  assert.equal(joined.token,undefined)
  await post('join',{code},null,409)
  await post('sync',{code},'0'.repeat(64),401)
  await post('move',action(code,1,'e2e4'),b,403)
  await post('move',action(code,1,'e2e6'),w,422)
  await post('pass',{code,version:1},w,422)
  const update=post('sync',{code,version:1,online:true},b)
  let state=await post('move',action(code,1,'a2a3'),w)
  const received=await update
  assert.deepEqual(received.board,state.board)
  assert.deepEqual(received.legal,[])
  assert.equal(received.history[0].san,'a3')
  await post('move',action(code,1,'b2b3'),w,409)
  for(const f of 'bcde') state=await post('move',action(code,state.version,f+'2'+f+'3'),w)
  assert.equal(state.turn,'b')
  assert.equal(state.used,0)
  assert.equal(state.history.length,5)
  await post('move',action(code,state.version,'a7a5'),w,403)
  const refresh=await post('sync',{code},b)
  assert.deepEqual(refresh.board,state.board)
  assert.deepEqual(refresh.history,state.history)
  assert.equal(refresh.legal.length,20)
  const reply=await post('move',{...action(code,state.version,'a7a5'),offset:5},b)
  assert.deepEqual(reply.history,[{series:2,side:'b',san:'a5'}])
})

test('Unlimited series and manual handoff apply symmetrically',async t=>{
  const {code,w,b,post}=await pair(t,0)
  let version=1
  for (const [token,side,list] of [[w,'w',['a2a3','b2b3','c2c3','d2d3','e2e3','f2f3']],
                                  [b,'b',['a7a6','b7b6','c7c6','d7d6','e7e6','f7f6']]]) {
    let count=0
    for (const move of list) {
      const s=await post('move',action(code,version++,move),token)
      assert.equal(s.turn,side)
      assert.equal(s.used,++count)
    }
    await post('pass',{code,version},side==='w'?b:w,403)
    const s=await post('pass',{code,version:version++},token)
    assert.notEqual(s.turn,side)
    assert.equal(s.used,0)
  }
})

test('Mate delivered in the middle of an unlimited series locks both clients',async t=>{
  const {code,w,b,post}=await pair(t,0)
  await post('move',action(code,1,'f2f3'),w)
  await post('move',action(code,2,'g2g4'),w)
  await post('pass',{code,version:3},w)
  await post('move',action(code,4,'e7e5'),b)
  const s=await post('move',action(code,5,'d8h4'),b)
  assert.equal(s.result,'mate')
  assert.equal(s.history.at(-1).san,'Qh4#')
  const white=await post('sync',{code},w)
  assert.equal(white.result,'mate')
  assert.deepEqual(white.legal,[])
  await post('move',action(code,6,'e2e4'),w,409)
  await post('pass',{code,version:6},b,409)
})

test('Two simultaneous join requests cannot claim the same seat',async t=>{
  const {url,post}=await api(t)
  const {code}=await post('create',{limit:1},null,201)
  const join=()=>fetch(url+'/api/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})})
  const results=await Promise.all([join(),join()])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
})

test('Request limits, Origin checks and optional loopback proxy trust',async t=>{
  const {post,url}=await api(t,true)
  await post('create',{limit:7},null,400)
  await post('create',{limit:1,x:'x'.repeat(1024)},null,413)
  await post('join',{},null,403,{Origin:'https://other.invalid'})
  await post('join',{},null,403,{Origin:'null'})
  await post('join',{},null,404,{Origin:url.replace('http:','https:')})
  const via=ip=>({'X-Real-IP':ip})
  for (let i=0;i<25;i++) await post('join',{},null,404,via('192.0.2.1'))
  await post('join',{},null,429,via('192.0.2.1'))
  await post('join',{},null,404,via('192.0.2.2'))
  const raw=await api(t,false)
  for (let i=0;i<25;i++) await raw.post('join',{},null,404,via('192.0.2.'+i))
  await raw.post('join',{},null,429,via('192.0.2.100'))
  const ip=(remoteAddress,value)=>clientIP({socket:{remoteAddress},headers:{'x-real-ip':value}},true)
  assert.equal(ip('192.0.2.1','192.0.2.2'),'192.0.2.1')
  assert.equal(ip('127.0.0.1','192.0.2.1, 192.0.2.2'),'127.0.0.1')
  assert.equal(ip('::1','192.0.2.2'),'192.0.2.2')
})
