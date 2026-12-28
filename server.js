import http from 'node:http'
import { isIP } from 'node:net'
import { readFileSync } from 'node:fs'
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { initial, legal, play, pass, other } from './chess.js'

const assets = new Map([
  ['/', 'index.html', 'text/html'],
  ['/app.js', 'app.js', 'text/javascript'],
  ['/pieces.js', 'pieces.js', 'text/javascript'],
  ['/style.css', 'style.css', 'text/css']
].map(([path,name,type])=>[path,{type,data:readFileSync(new URL('./public/'+name,import.meta.url))}]))
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode=()=>Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('')
const player=()=>({token:randomBytes(32).toString('hex'),seen:Date.now(),polls:new Set()})
const routes=new Set(['/api/create','/api/join','/api/sync','/api/move','/api/pass'])
const MAX_BODY=1024, HISTORY=1000
const reject=(status,error)=>{ throw Object.assign(new Error(error),{status}) }

function reply(res,status,data) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
  res.end(data === undefined ? undefined : JSON.stringify(data))
}

async function parse(req,res) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') reject(415,'json')
  if (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site'])) reject(403,'origin')
  if (req.headers.origin) {
    let source
    try { source=new URL(req.headers.origin) } catch { reject(403,'origin') }
    if (source.host !== req.headers.host || !['https:','http:'].includes(source.protocol)) reject(403,'origin')
  }
  const tooBig=()=>{res.setHeader('Connection','close');reject(413,'size')}
  if (Number(req.headers['content-length'])>MAX_BODY) tooBig()
  let size=0, chunks=[]
  for await (const chunk of req) {
    size+=chunk.length
    if (size>MAX_BODY) tooBig()
    chunks.push(chunk)
  }
  try {
    const obj=JSON.parse(Buffer.concat(chunks).toString())
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
  } catch {}
  reject(400,'json')
}

function identity(req,room) {
  const match=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')
  if (match) {
    for (const side of ['w','b']) {
      if (room[side] && timingSafeEqual(Buffer.from(match[1]),Buffer.from(room[side].token))) return side
    }
  }
  reject(401,'token')
}

const online=(room,side)=>Date.now()-room[other(side)]?.seen<35000
function snapshot(room,side,offset=0) {
  const s=room.state
  const start=Number.isSafeInteger(offset) && offset>=room.base && offset<=room.base+room.history.length ? offset : room.base
  return {code:room.code,side,version:room.version,ready:!!room.b,online:online(room,side),
    board:s.board,turn:s.turn,series:s.series,used:s.used,limit:s.limit,check:s.check,result:s.result,last:s.last,
    legal:room.b && side===s.turn ? legal(s) : [],start,history:room.history.slice(start-room.base)}
}
function changed(room) {
  room.version++
  for (const p of [room.w,room.b]) for (const wake of p.polls) wake()
}
function hold(room,side,body,res) {
  const polls=room[side].polls
  if (polls.size>=3) reject(429,'rate')
  const timer=setTimeout(wake,12000)
  function remove() {
    clearTimeout(timer)
    polls.delete(wake)
  }
  function wake() {
    remove()
    if (body.version===room.version && body.online===online(room,side)) reply(res,204)
    else reply(res,200,snapshot(room,side,body.offset))
  }
  res.once('close',remove)
  polls.add(wake)
}

export function clientIP(req,trustProxy) {
  const peer=req.socket.remoteAddress
  const forwarded=req.headers['x-real-ip']
  if (trustProxy && (peer==='127.0.0.1' || peer==='::1' || peer==='::ffff:127.0.0.1') &&
      typeof forwarded==='string' && !forwarded.includes('%') && isIP(forwarded)) {
    return isIP(forwarded)===6 ? new URL('http://['+forwarded+']/').hostname : forwarded
  }
  return peer
}

export function createServer({trustProxy=process.env.TRUST_PROXY==='1'}={}) {
  const rooms=new Map(), buckets=new Map()
  function allow(ip,category,max,period) {
    const key=ip+'|'+category, now=Date.now()
    const bucket=buckets.get(key) || {at:now,left:max}
    bucket.left=Math.min(max,bucket.left+(now-bucket.at)*max/period)
    bucket.at=now
    if (bucket.left<1 || (!buckets.has(key) && buckets.size>=20000)) reject(429,'rate')
    bucket.left--
    buckets.set(key,bucket)
  }
  const cleanup=setInterval(()=>{
    const now=Date.now()
    for (const [code,r] of rooms) {
      if (now-Math.max(r.w.seen,r.b?.seen||0)>(r.b ? 24 : 1)*3600000) rooms.delete(code)
    }
    for (const [key,b] of buckets) if (now-b.at>120000) buckets.delete(key)
  },60000).unref()

  async function handle(req,res) {
    const path=req.url, ip=clientIP(req,trustProxy)
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:")
    allow(ip,'all',180,10000)
    if (req.method==='GET' && path==='/health') return reply(res,200,{ok:true})
    if (req.method==='GET' && assets.has(path)) {
      const file=assets.get(path)
      res.writeHead(200,{'Content-Type':file.type+'; charset=utf-8'})
      return res.end(file.data)
    }
    if (req.method!=='POST' || !routes.has(path)) reject(404,'route')
    if (path==='/api/create') allow(ip,'create',12,60000)
    if (path==='/api/join') allow(ip,'join',25,60000)
    const body=await parse(req,res)
    if (path==='/api/create') {
      if (![0,1,5].includes(body.limit)) reject(400,'limit')
      if (rooms.size>=1000) reject(503,'capacity')
      let code
      do {code=newCode()} while (rooms.has(code))
      const r={code,version:0,w:player(),b:null,history:[],base:0,state:initial(body.limit)}
      rooms.set(code,r)
      return reply(res,201,{...snapshot(r,'w'),token:r.w.token})
    }
    const room=rooms.get(body.code)
    if (!room) reject(404,'room')
    if (path==='/api/join') {
      if (room.b) reject(409,'full')
      room.b=player()
      changed(room)
      return reply(res,200,{...snapshot(room,'b'),token:room.b.token})
    }
    const side=identity(req,room)
    room[side].seen=Date.now()
    if (path==='/api/sync') {
      if (room.version===body.version && body.online===online(room,side)) return hold(room,side,body,res)
      return reply(res,200,snapshot(room,side,body.offset))
    }
    const s=room.state
    if (!room.b) reject(409,'waiting')
    if (s.result) reject(409,'finished')
    if (side!==s.turn) reject(403,'turn')
    if (body.version!==room.version) reject(409,'stale')
    try {
      if (path==='/api/pass') room.state=pass(s)
      else {
        const {state,entry}=play(s,body)
        room.state=state
        room.history.push(entry)
        if (room.history.length>HISTORY) {room.history.shift();room.base++}
      }
    } catch (e) {
      if (['pass','move'].includes(e.message)) reject(422,e.message)
      throw e
    }
    changed(room)
    reply(res,200,snapshot(room,side,body.offset))
  }
  const server=http.createServer({maxHeaderSize:8192,requestTimeout:15000,headersTimeout:10000},(req,res)=>{
    handle(req,res).catch(e=>{
      if (!e.status) console.error('Internal error',e.message)
      if (!res.headersSent) reply(res,e.status || 500,{error:e.status ? e.message : 'internal'})
    })
  })
  server.on('close',()=>clearInterval(cleanup))
  server.maxConnections=2048
  server.setTimeout(25000)
  return server
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT ?? 3000)
  const server=createServer()
  server.listen(port,'127.0.0.1',()=>console.log('CHESS  http://127.0.0.1:'+server.address().port))
}
