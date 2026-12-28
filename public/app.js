import { piece } from './pieces.js'

const $=id=>document.getElementById(id)
const names={k:'король',q:'ферзь',b:'слон',n:'конь',r:'ладья',p:'пешка'}
const preview=[...'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR'].map(p=>p==='.'?'':p)
const files='abcdefgh'
const coord=i=>files[i%8]+(8-Math.floor(i/8))
const memory=new Map()
let game=null, session=null, selected=null, drag=null, connected=false, busy=false, notice
const errors={
  room:'Комната не найдена или срок её действия истёк.',full:'Оба места в комнате заняты.',
  rate:'Слишком много запросов. Подождите немного.',token:'Доступ к комнате потерян.',
  turn:'Сейчас ход соперника.',move:'Недопустимый ход.',pass:'Сначала сделайте ход.',
  stale:'Позиция уже изменилась.',finished:'Партия завершена.',waiting:'Ждём второго игрока.',
  capacity:'Сервер заполнен. Попробуйте позже.'
}
function toast(text) {
  clearTimeout(notice)
  $('toast').textContent=text
  $('toast').hidden=false
  notice=setTimeout(()=>$('toast').hidden=true,3400)
}
$('logo').innerHTML=piece('n',true)
$('rulesBtn').onclick=()=>$('rules').showModal()
$('copy').onclick=async()=>{
  try {await navigator.clipboard.writeText(game.code);toast('Код скопирован')}
  catch {
    const range=document.createRange()
    range.selectNodeContents($('roomCode'))
    const selection=getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    toast('Код выделен. Скопируйте его.')
  }
}
function tokenFor(code) {
  try {return sessionStorage.getItem('chess:'+code) || memory.get(code)} catch {return memory.get(code)}
}
function save(code,token) {
  memory.set(code,token)
  try {sessionStorage.setItem('chess:'+code,token)}
  catch {toast('Хранилище недоступно. Не обновляйте вкладку.')}
}

const cells=Array.from({length:64},(_,i)=>{
  const el=document.createElement('button')
  el.type='button'
  el.dataset.index=i
  el.onclick=e=>{
    if (e.detail && performance.now()<ignoreClickUntil) return
    choose(i)
  }
  el.onpointerdown=e=>beginDrag(e,i)
  return el
})
function orient(side) {
  $('board').replaceChildren(...(side==='b'?[...cells].reverse():cells))
  cells.forEach((el,i)=>{
    const pos=side==='b'?63-i:i
    delete el.dataset.rank
    delete el.dataset.file
    if (pos%8===0) el.dataset.rank=coord(i)[1]
    if (pos>=56) el.dataset.file=coord(i)[0]
  })
}
function canPlay() {
  return game?.ready && !game.result && game.side===game.turn && connected && !busy
}
function draw() {
  const active=canPlay(), board=game?.board || preview
  cells.forEach((el,i)=>{
    const p=board[i], dark=(i%8+Math.floor(i/8))%2
    const own=active && game.legal.some(m=>m.from===i)
    const target=active && game.legal.find(m=>m.from===selected && m.to===i)
    const check=game?.check && p===(game.turn==='w'?'K':'k')
    const last=game?.last && [game.last.from,game.last.to].includes(i)
    el.className=['cell',dark&&'dark',own&&'own',target&&'target',target&&(p||target.captureAt!=null)&&'capture',
      check&&'check',last&&'last',i===selected&&'chosen'].filter(Boolean).join(' ')
    el.disabled=!(own||target)
    const description=p?(p===p.toUpperCase()?'белые, ':'чёрные, ')+names[p.toLowerCase()]:'пусто'
    el.setAttribute('aria-label',coord(i)+', '+description+(target?', доступный ход':''))
    el.innerHTML=(p?piece(p):'')+(target?'<i></i>':'')
  })
}
function choose(i) {
  if (!canPlay()) return
  const move=game.legal.find(m=>m.from===selected && m.to===i)
  if (move) {
    if (move.promotion) return promote(move)
    return action('move',{from:selected,to:i})
  }
  selected=selected!==i && game.legal.some(m=>m.from===i)?i:null
  draw()
}
function promote({from,to}) {
  $('choices').replaceChildren()
  for (const promotion of 'qrbn') {
    const b=document.createElement('button')
    b.className='choice'
    b.setAttribute('aria-label',names[promotion])
    b.innerHTML=piece(game.side==='w'?promotion.toUpperCase():promotion)
    b.onclick=()=>{
      $('promote').close()
      action('move',{from,to,promotion})
    }
    $('choices').append(b)
  }
  $('promote').showModal()
}
let ignoreClickUntil=0
function beginDrag(e,i) {
  if (!canPlay() || e.button!==0 || !e.isPrimary || !cells[i].classList.contains('own')) return
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,i}
  cells[i].setPointerCapture(e.pointerId)
}
function endDrag() {
  if (!drag) return
  drag.ghost?.remove()
  cells[drag.i].classList.remove('dragging')
  drag=null
}
window.addEventListener('pointermove',e=>{
  if (e.pointerId!==drag?.id) return
  if (!drag.ghost) {
    if (Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6) return
    selected=drag.i
    draw()
    const source=cells[selected]
    source.classList.add('dragging')
    drag.ghost=source.querySelector('svg').cloneNode(true)
    drag.ghost.classList.add('ghost')
    drag.ghost.style.width=drag.ghost.style.height=source.offsetWidth+'px'
    document.body.append(drag.ghost)
  }
  drag.ghost.style.left=e.clientX+'px'
  drag.ghost.style.top=e.clientY+'px'
})
window.addEventListener('pointerup',e=>{
  if (e.pointerId!==drag?.id) return
  const moved=!!drag.ghost
  endDrag()
  if (!moved) return
  ignoreClickUntil=performance.now()+150
  const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.target')
  if (target) choose(Number(target.dataset.index))
})
window.addEventListener('pointercancel',endDrag)
document.addEventListener('keydown',e=>{
  if (e.key==='Escape' && !$('promote').open) {endDrag();selected=null;draw()}
})

function historyView() {
  const view=$('history')
  view.replaceChildren()
  if (!game.history.length) {
    const p=document.createElement('p')
    p.textContent='Здесь появятся ходы партии'
    view.append(p)
  }
  let series=null, group
  for (const entry of game.history) {
    if (series!==entry.series) {
      series=entry.series
      const row=document.createElement('div')
      row.className='historyRow'
      const n=document.createElement('small'), disc=document.createElement('i')
      n.textContent=series+'.'
      disc.className='disc'+(entry.side==='b'?' black':'')
      disc.title=entry.side==='b'?'Чёрные':'Белые'
      group=document.createElement('div')
      row.append(n,disc,group)
      view.append(row)
    }
    const label=document.createElement('span')
    label.textContent=entry.san
    group.append(label)
  }
  view.scrollTop=view.scrollHeight
}
function status() {
  if (!game) return
  const {ready,online,side,turn,limit,used,check,result}=game
  const mine=side===turn
  $('connection').textContent=!connected?'Переподключение':ready&&!online?'Друг не в сети':'На связи'
  $('connection').classList.toggle('bad',!connected || (ready&&!online))
  $('side').className=side==='b'?'black':''
  $('side').textContent='Вы играете '+(side==='w'?'белыми':'чёрными')
  $('roomCode').textContent=game.code
  $('mode').textContent=limit===1?'По 1 ходу':limit===5?'До 5 ходов':'∞ Без лимита'
  let title=mine?'Ваш ход':'Ход соперника'
  let detail=limit?'Ходов в серии — '+used+' из '+limit:'Ходов в серии — '+used
  if (!ready) {
    title='Ждём друга'
    detail='Отправьте другу код комнаты. Вы ходите первыми.'
  } else if (result) {
    title=result==='mate'?(mine?'Вы проиграли':'Вы победили'):'Ничья'
    detail=result==='mate'?'Мат. Партия завершена.':'Пат. Нет легальных ходов.'
  } else if (check) detail=mine?'Шах! Защитите короля.':'Шах! Соперник должен защитить короля.'
  else if (limit===1) detail=turn==='w'?'Ход белых':'Ход чёрных'
  else if (mine && !used) detail='Сделайте ход, чтобы начать серию.'
  $('status').textContent=title
  $('detail').textContent=detail
  $('pass').hidden=!ready || limit===1 || !!result
  $('pass').disabled=!canPlay() || !used
  $('historySection').hidden=!ready
}
function connection(ok) {
  if (ok===connected) return
  connected=ok
  if (!ok) {endDrag();selected=null;$('promote').close()}
  status()
  draw()
}
function accept(data) {
  if (!data || game && data.version<game.version) return
  if (game && data.version===game.version) {
    game.online=data.online
    status()
    return
  }
  const end=game?game.start+game.history.length:0
  if (game && data.start>=game.start && data.start<=end) {
    data.history=game.history.slice(0,data.start-game.start).concat(data.history)
    data.start=game.start
  }
  if (data.history.length>1000) {
    data.start+=data.history.length-1000
    data.history=data.history.slice(-1000)
  }
  if (!game) orient(data.side)
  game=data
  endDrag()
  selected=null
  $('promote').close()
  status()
  draw()
  historyView()
}
async function request(path,data,auth,signal) {
  const headers={'Content-Type':'application/json'}
  if (auth) headers.Authorization='Bearer '+auth
  const timeout=AbortSignal.timeout(path==='sync'?22000:10000)
  const res=await fetch('/api/'+path,{method:'POST',headers,body:JSON.stringify(data),
    signal:signal?AbortSignal.any([signal,timeout]):timeout})
  if (res.status===204) return null
  const obj=await res.json()
  if (!res.ok) throw new Error(obj.error)
  return obj
}
function offset() {return game?game.start+game.history.length:0}
async function poll(s) {
  let retry=500
  while (s===session) {
    try {
      s.controller=new AbortController()
      const data=await request('sync',{code:s.code,version:connected?game.version:-1,online:game.online,offset:offset()},s.token,s.controller.signal)
      if (s!==session) return
      connection(true)
      accept(data)
      retry=500
    } catch (e) {
      if (s!==session) return
      if (['token','room'].includes(e.message)) {
        lobby()
        toast(errors[e.message])
        return
      }
      connection(false)
      await new Promise(resolve=>setTimeout(resolve,retry))
      retry=Math.min(retry*2,6000)
    }
  }
}
async function action(path,params={}) {
  if (!canPlay()) return
  const s=session
  busy=true
  selected=null
  status()
  draw()
  try {
    const data=await request(path,{...params,code:s.code,version:game.version,offset:offset()},s.token)
    if (s===session) accept(data)
  } catch (e) {
    if (s!==session) return
    toast(errors[e.message] || 'Проверяем связь с сервером…')
    if (!errors[e.message]) {
      connection(false)
      s.controller?.abort()
    }
  } finally {
    if (s===session) {busy=false;status();draw()}
  }
}
function lobby() {
  session?.controller?.abort()
  session=game=selected=null
  connected=busy=false
  endDrag()
  $('promote').close()
  $('lobby').hidden=false
  $('game').hidden=$('connection').hidden=true
  history.replaceState(null,'','/')
  orient('w')
  draw()
}
function enter(data,token) {
  const code=data.code
  save(code,token)
  session={code,token}
  history.replaceState(null,'','/#'+code)
  $('lobby').hidden=true
  $('game').hidden=$('connection').hidden=false
  connected=true
  busy=false
  accept(data)
  poll(session)
}
async function openRoom(code) {
  if (busy || session) return
  busy=true
  $('create').disabled=$('join').querySelector('button').disabled=true
  try {
    const token=code && tokenFor(code)
    const limit=Number(document.querySelector('[name=limit]:checked').value)
    const data=await request(code?(token?'sync':'join'):'create',code?{code}:{limit},token)
    const {token:issued,...state}=data
    enter(state,token||issued)
  } catch (e) {
    toast(errors[e.message] || 'Не удалось подключиться к серверу.')
    if (e.message==='token' || e.message==='room') {
      memory.delete(code)
      try {sessionStorage.removeItem('chess:'+code)} catch {}
      history.replaceState(null,'','/')
    }
  } finally {
    busy=false
    $('create').disabled=$('join').querySelector('button').disabled=false
  }
}
$('create').onclick=()=>openRoom()
$('join').onsubmit=e=>{
  e.preventDefault()
  const code=$('code').value.toUpperCase().trim()
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return toast('Введите 6 символов кода латиницей и цифрами.')
  openRoom(code)
}
$('pass').onclick=()=>action('pass')
$('leave').onclick=()=>{
  if (game.result) return lobby()
  $('confirm').returnValue=''
  $('confirm').showModal()
}
$('confirm').onclose=()=>{if ($('confirm').returnValue==='yes') lobby()}
orient('w')
draw()
const hash=location.hash.slice(1).toUpperCase()
if (/^[A-HJ-NP-Z2-9]{6}$/.test(hash)) {
  $('code').value=hash
  if (tokenFor(hash)) openRoom(hash)
}
