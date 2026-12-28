import test from 'node:test'
import assert from 'node:assert/strict'
import {initial, legal, play, pass, square, inCheck} from '../chess.js'

const idx = s => (8-Number(s[1]))*8+'abcdefgh'.indexOf(s[0])
const input = s => ({from:idx(s),to:idx(s.slice(2)),promotion:s[4]})
const move = (s, str) => play(s,input(str)).state
function position(pieces,props={}) {
  const board=Array(64).fill('')
  for (const [at,p] of Object.entries(pieces)) board[idx(at)]=p
  return {...initial(),rights:'',board,...props}
}
function perft(s,d) {
  const moves=legal(s)
  if (d===1) return moves.length
  return moves.reduce((n,m)=>n+perft(play(s,m).state,d-1),0)
}

test('Classic move counts, starting position and Kiwipete',()=>{
  const s=initial(1)
  assert.equal(perft(s,1),20)
  assert.equal(perft(s,2),400)
  assert.equal(perft(s,3),8902)
  const board=[...'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R'.replaceAll('/','').replace(/\d/g,d=>'.'.repeat(Number(d)))].map(c=>c==='.'?'':c)
  const kiwipete={...s,board}
  assert.equal(perft(kiwipete,1),48)
  assert.equal(perft(kiwipete,2),2039)
  assert.equal(perft(kiwipete,3),97862)
})

test('Checks force handoff and a legal reply even without a limit',()=>{
  let s=position({a1:'K',e8:'k',h2:'R',a7:'p'})
  s=move(s,'h2e2')
  assert.equal(s.turn,'b')
  assert.equal(s.check,true)
  assert.equal(s.used,0)
  assert.throws(()=>pass(s),/pass/)
  assert.throws(()=>move(s,'a7a6'),/move/)
  s=move(s,'e8f8')
  assert.equal(s.check,false)
  assert.equal(s.turn,'b')
  assert.equal(s.used,1)
})

test('No self-check, king captures, adjacent kings or spoofed special moves',()=>{
  const s=position({a1:'K',a2:'R',a8:'r',h8:'k'})
  assert.throws(()=>move(s,'a2b2'),/move/)
  assert.throws(()=>move(position({e1:'K',e3:'k'}),'e1e2'),/move/)
  assert.throws(()=>move(position({e1:'K',d1:'R',d8:'k'}),'d1d8'),/move/)
  const forged=play(initial(),{...input('e2e4'),rook:0,captureAt:4}).state
  assert.equal(forged.board[0],'r')
  assert.equal(forged.board[4],'k')
})

test('Castling, attacked transit squares, lost rights',()=>{
  const s=position({e1:'K',a1:'R',h1:'R',e8:'k'},{rights:'KQ'})
  const castle=play(s,input('e1g1'))
  assert.equal(castle.entry.san,'O-O')
  assert.equal(castle.state.board[idx('f1')],'R')
  assert.equal(castle.state.rights,'')
  assert.equal(move(s,'e1c1').board[idx('d1')],'R')
  assert.throws(()=>move(move(move(s,'h1h2'),'h2h1'),'e1g1'),/move/)
  for (const sq of ['e6','f6','g6']) {
    const b=s.board.slice()
    b[idx(sq)]='r'
    assert.throws(()=>move({...s,board:b},'e1g1'),/move/)
  }
  const captured=move(position({e1:'K',h1:'R',h8:'r',e8:'k'},{turn:'b',rights:'Kk'}),'h8h1')
  assert.equal(captured.rights,'')
})

test('Promotion is mandatory with four choices for either side',()=>{
  const s=position({a1:'K',h8:'k',b7:'P'})
  assert.throws(()=>move(s,'b7b8'),/move/)
  assert.throws(()=>move(s,'b7b8k'),/move/)
  for (const p of 'qrbn') assert.equal(move(s,'b7b8'+p).board[idx('b8')],p.toUpperCase())
  const b=position({a1:'K',h8:'k',b2:'p'},{turn:'b'})
  assert.equal(play(b,input('b2b1q')).entry.san,'b1=Q+')
})

test('En passant requires last double push and first reply, including manual pass',()=>{
  const s=position({e1:'K',h8:'k',e2:'P',d4:'p'})
  const advanced=move(s,'e2e4')
  assert.equal(advanced.ep,null)
  const b=pass(advanced)
  assert.equal(square(b.ep),'e3')
  const capture=play(b,input('d4e3'))
  assert.equal(capture.entry.san,'dxe3')
  assert.equal(capture.state.board[idx('e4')],'')
  assert.throws(()=>move(move(b,'h8g8'),'d4e3'),/move/)
  assert.throws(()=>move(pass(move(advanced,'e1d1')),'d4e3'),/move/)
  const classic=move({...s,limit:1},'e2e4')
  assert.equal(move(classic,'d4e3').board[idx('e3')],'p')
  const pinned=position({a4:'k',d4:'p',e4:'P',h4:'R',h1:'K'},{turn:'b',ep:idx('e3')})
  assert.throws(()=>move(pinned,'d4e3'),/move/)
})

test('Stalemate assessed on handoff, automatic or manual',()=>{
  const s=position({c6:'K',a8:'k',b5:'Q'})
  const mid=move(s,'b5b6')
  assert.equal(mid.result,null)
  assert.equal(pass(mid).result,'stalemate')
  const end=move({...s,limit:1},'b5b6')
  assert.equal(end.result,'stalemate')
  assert.equal(inCheck(end.board,'b'),false)
  assert.deepEqual(legal(end),[])
})

test('Checkmate interrupts the series immediately',()=>{
  const s=position({c6:'K',a8:'k',b5:'Q'})
  const {state,entry}=play(s,input('b5b7'))
  assert.equal(state.result,'mate')
  assert.equal(entry.san,'Qb7#')
  assert.throws(()=>pass(state),/pass/)
  assert.deepEqual(legal(state),[])
})

test('Five moves, automatic and early manual transfer',()=>{
  let s=initial(5)
  for(const file of 'abcde') s=move(s,file+'2'+file+'3')
  assert.equal(s.turn,'b')
  assert.equal(s.series,2)
  s=pass(move(s,'e7e5'))
  assert.equal(s.turn,'w')
  assert.equal(s.series,3)
  assert.equal(s.used,0)
})
