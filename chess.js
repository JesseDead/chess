// Squares run a8..h1. Uppercase pieces are white. Only the server runs this module.
export const other = side => side === 'w' ? 'b' : 'w'
export const color = p => !p ? null : p === p.toUpperCase() ? 'w' : 'b'
const pieceFor = (p, side) => side === 'w' ? p.toUpperCase() : p
const row = i => Math.floor(i / 8)
const file = i => i % 8
export const square = i => 'abcdefgh'[file(i)] + (8 - row(i))
const inside = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8
const orthogonal = [[1,0],[-1,0],[0,1],[0,-1]]
const diagonal = [[1,1],[1,-1],[-1,1],[-1,-1]]
const directions = [...orthogonal, ...diagonal]
const jumps = [[2,1],[2,-1],[-2,1],[-2,-1],[1,2],[-1,2],[1,-2],[-1,-2]]

export function initial(limit = 0) {
  if (![0,1,5].includes(limit)) throw new Error('limit')
  return {
    board: [...'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR'].map(c => c === '.' ? '' : c),
    turn: 'w', rights: 'KQkq', ep: null, limit, used: 0, series: 1,
    last: null, check: false, result: null
  }
}

function attacked(board, target, by) {
  const x = file(target), y = row(target)
  for (const [dx,dy] of jumps) {
    if (inside(x+dx,y+dy) && board[(y+dy)*8+x+dx] === pieceFor('n',by)) return true
  }
  for (const [dx,dy] of directions) {
    for (let d=1; ; d++) {
      const a=x+d*dx, b=y+d*dy
      if (!inside(a,b)) break
      const p=board[b*8+a]
      if (!p) continue
      if (color(p) !== by) break
      const kind=p.toLowerCase()
      if (kind === 'q' || kind === (dx && dy ? 'b' : 'r')) return true
      if (d === 1 && (kind === 'k' || (kind === 'p' && dx && dy === (by === 'w' ? 1 : -1)))) return true
      break
    }
  }
  return false
}

export function inCheck(board, side) {
  return attacked(board, board.indexOf(pieceFor('k', side)), other(side))
}

function candidates({board,turn,ep,rights}, from) {
  const x=file(from), y=row(from), kind=board[from].toLowerCase(), moves=[]
  const enemy=other(turn)
  function add(to, props={}) {
    const target=board[to]
    if (color(target) === turn || target?.toLowerCase() === 'k') return
    if (kind === 'p' && (row(to) === 0 || row(to) === 7)) {
      for (const promotion of 'qrbn') moves.push({from,to,promotion})
    } else moves.push({from,to,...props})
  }
  if (kind === 'p') {
    const dy=turn === 'w' ? -1 : 1, one=from+8*dy
    if (!board[one]) {
      add(one)
      if (y === (turn === 'w' ? 6 : 1) && !board[one+8*dy]) add(one+8*dy)
    }
    for (const dx of [-1,1]) {
      if (!inside(x+dx,y+dy)) continue
      if (board[one+dx]) add(one+dx)
      else if (one+dx === ep && board[from+dx] === pieceFor('p',enemy)) add(ep,{captureAt:from+dx})
    }
    return moves
  }
  const rays={n:jumps,b:diagonal,r:orthogonal,q:directions,k:directions}[kind]
  for (const [dx,dy] of rays) {
    for (let d=1; ; d++) {
      const a=x+d*dx, b=y+d*dy, to=b*8+a
      if (!inside(a,b)) break
      add(to)
      if (board[to] || kind === 'k' || kind === 'n') break
    }
  }
  if (kind === 'k' && from === (turn === 'w' ? 60 : 4) && !inCheck(board,turn)) {
    for (const dir of [1,-1]) {
      const rook=from+(dir === 1 ? 3 : -4)
      if (!rights.includes(pieceFor(dir === 1 ? 'k':'q',turn)) || board[rook] !== pieceFor('r',turn)) continue
      if (board[from+dir] || board[from+2*dir] || (dir === -1 && board[from-3])) continue
      if (!attacked(board,from+dir,enemy)) add(from+dir*2,{rook})
    }
  }
  return moves
}

function moved(board, m) {
  const b=board.slice()
  b[m.to]=m.promotion ? pieceFor(m.promotion,color(b[m.from])) : b[m.from]
  b[m.from]=''
  if (m.captureAt != null) b[m.captureAt]=''
  if (m.rook != null) {
    b[(m.from+m.to)/2]=b[m.rook]
    b[m.rook]=''
  }
  return b
}

export function legal(s) {
  const list=[]
  if (s.result) return list
  for (let i=0;i<64;i++) {
    if (color(s.board[i]) !== s.turn) continue
    for (const m of candidates(s,i)) {
      if (!inCheck(moved(s.board,m),s.turn)) list.push(m)
    }
  }
  return list
}

function notation(s,m,options) {
  if (m.rook != null) return m.to > m.from ? 'O-O' : 'O-O-O'
  const p=s.board[m.from].toUpperCase(), src=square(m.from)
  const capture=s.board[m.to] || m.captureAt != null
  let text=p === 'P' ? (capture ? src[0] : '') : p
  if (p !== 'P') {
    const others=options.filter(a=>a.to === m.to && a.from !== m.from && s.board[a.from] === s.board[m.from])
    if (others.length) {
      text+=others.every(a=>file(a.from)!==file(m.from)) ? src[0]
        : others.every(a=>row(a.from)!==row(m.from)) ? src[1] : src
    }
  }
  return text+(capture ? 'x' : '')+square(m.to)+(m.promotion ? '='+m.promotion.toUpperCase() : '')
}

// ep is pending until handoff. A second move by the same side erases it.
function handoff(s) {
  const next={...s,turn:other(s.turn),used:0,series:s.series+1,ep:s.pending ?? null,pending:null}
  next.check=inCheck(next.board,next.turn)
  if (!legal(next).length) next.result=next.check ? 'mate' : 'stalemate'
  return next
}

export function pass(s) {
  if (s.result || !s.used) throw new Error('pass')
  return handoff(s)
}

export function play(s, input) {
  const options=legal(s)
  const m=options.find(a=>a.from===input.from && a.to===input.to && a.promotion===input.promotion)
  if (!m) throw new Error('move')
  const piece=s.board[m.from].toLowerCase()
  let rights=s.rights
  if (piece === 'k') rights=rights.replace(s.turn === 'w' ? /[KQ]/g : /[kq]/g,'')
  for (const [corner,right] of [[0,'q'],[7,'k'],[56,'Q'],[63,'K']]) {
    if (m.from === corner || m.to === corner) rights=rights.replace(right,'')
  }
  let next={...s,board:moved(s.board,m),rights,used:s.used+1,ep:null,check:false,
    pending:piece==='p' && Math.abs(m.to-m.from)===16 ? (m.to+m.from)/2 : null,
    last:{from:m.from,to:m.to}}
  const check=inCheck(next.board,other(s.turn))
  if (check || next.limit === next.used || !legal(next).length) next=handoff(next)
  const san=notation(s,m,options)+(next.result==='mate' ? '#' : check ? '+' : '')
  return {state:next,entry:{series:s.series,side:s.turn,san}}
}
