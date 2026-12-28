// Original CHESS drawings on an 80 × 80 grid.
const foot='<path d="M19 58Q19 54 24 54H56Q61 54 61 58V61Q67 64 67 70H13Q13 64 19 61Z"/>'
const baseLine='<path d="M20 61H60"/>'
const stem='<path d="M23 56Q32 47 30 33H50Q48 47 57 56Z"/>'
const collar='<rect x="25" y="32" width="30" height="6" rx="3"/>'
const drawings={
  p:[
    '<path d="M18 69Q18 59 25 56Q31 51 31 43C22 39 22 32 29 28A12 12 0 1 1 51 28C58 32 58 39 49 43Q49 51 55 56Q62 59 62 69Z"/>',
    '<path d="M26 57H54"/>'
  ],
  r:[
    '<path d="M21 57L26 51V32L19 25V11H28V19H35V11H45V19H52V11H61V25L54 32V51L59 57Z"/>'+foot,
    '<path d="M21 26H59M27 32H53M26 50H54M22 55H58"/>'+baseLine
  ],
  n:[
    '<path d="M19 57C19 46 36 42 36 30L23 40Q17 44 12 34L22 20L30 15L29 6L39 12L45 7L47 14C61 20 65 38 60 57Z"/>'+foot,
    '<path d="M38 31Q39 39 33 44M45 19Q57 28 54 49M24 25L27 23M18 34L19 33M21 55H59"/>'+baseLine
  ],
  b:[
    stem+'<path d="M31 39C16 26 33 20 40 10C47 20 64 26 49 39Z"/><circle cx="40" cy="10" r="4"/><rect x="24" y="37" width="32" height="6" rx="3"/>'+foot,
    '<path d="M47 19L38 30M29 37H51M29 43H51M23 55H57"/>'+baseLine
  ],
  q:[
    stem+'<path d="M24 35L12 17L29 28L25 12L36 26L40 9L44 26L55 12L51 28L68 17L56 35Z"/>'+collar+foot+
    [[12,17],[25,12],[40,9],[55,12],[68,17]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3.7"/>').join(''),
    '<path d="M27 33H53M28 38H52M30 46H50M22 55H58"/>'+baseLine
  ],
  k:[
    '<path d="M40 5V21M33 11H47" fill="none" stroke-width="4.5"/>'+stem+
    '<path d="M26 39C6 27 17 11 34 24Q40 11 46 24C63 11 74 27 54 39Z"/><rect x="23" y="37" width="34" height="6" rx="3"/>'+foot,
    '<path d="M33 24Q40 30 40 36Q40 30 47 24M26 37H54M27 43H53M22 55H58"/>'+baseLine
  ]
}
export function piece(p,logo=false) {
  const white=p===p.toUpperCase(), ink=logo?'currentColor':'#20231f'
  const [shape,lines]=drawings[p.toLowerCase()]
  return '<svg aria-hidden="true" viewBox="0 0 80 80" stroke-linejoin="round" stroke-linecap="round" stroke="'+ink+'" stroke-width="2.8" fill="'+(white?'#fffef7':ink)+'">'+shape+
    '<g fill="none" stroke-width="2.4" stroke="'+(white?ink:'#fffdf0')+'">'+lines+'</g></svg>'
}
