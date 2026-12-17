import { readFileSync } from 'node:fs'
const cat = JSON.parse(readFileSync('data/awesome-plugins.json', 'utf8'))
const list = Array.isArray(cat) ? cat : cat.plugins
const num = v => (typeof v === 'number' ? v : Number(v) || 0)
const byCat = new Map()
for (const p of list) {
  const c = p.category ?? '(none)'
  const e = byCat.get(c) ?? { plugins: 0, npm: 0, dl: 0, stars: 0, withDl: 0 }
  e.plugins++
  const dl = num(p.downloads)
  if (dl > 0) { e.npm++; e.dl += dl; e.withDl++ }
  e.stars += num(p.stars)
  byCat.set(c, e)
}
const rows = [...byCat].map(([c, e]) => ({ c, ...e, perPlugin: e.withDl ? Math.round(e.dl / e.withDl) : 0 }))
  .sort((a, b) => b.dl - a.dl)
const total = rows.reduce((s, r) => s + r.dl, 0)
console.log('total weekly downloads', total.toLocaleString())
console.log('cat                 plugins  withDl        dl        share   dl/plugin   stars')
for (const r of rows) {
  console.log(`${r.c.padEnd(18)} ${String(r.plugins).padStart(6)} ${String(r.withDl).padStart(6)} ${String(r.dl).padStart(9)} ${(100*r.dl/total).toFixed(1).padStart(6)}% ${String(r.perPlugin).padStart(9)} ${String(r.stars).padStart(7)}`)
}
