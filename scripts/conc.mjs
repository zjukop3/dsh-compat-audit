import { readFileSync } from 'node:fs'
const cat = JSON.parse(readFileSync('data/awesome-plugins.json', 'utf8'))
const list = Array.isArray(cat) ? cat : cat.plugins
const num = v => (typeof v === 'number' ? v : Number(v) || 0)
for (const target of ['remote', 'market', 'session', 'model', 'memory', 'browser', 'tools']) {
  const rows = list.filter(p => p.category === target && num(p.downloads) > 0)
    .map(p => ({ n: p.npm ?? p.name, d: num(p.downloads), s: num(p.stars) }))
    .sort((a, b) => b.d - a.d)
  const total = rows.reduce((s, r) => s + r.d, 0)
  const top5 = rows.slice(0, 5).reduce((s, r) => s + r.d, 0)
  const median = rows.length ? rows[Math.floor(rows.length / 2)].d : 0
  console.log(`\n== ${target}: ${rows.length} with downloads, total ${total.toLocaleString()}, top5 ${(100*top5/total).toFixed(1)}%, median ${median}`)
  for (const r of rows.slice(0, 5)) console.log(`   ${String(r.d).padStart(8)}  ★${String(r.s).padStart(5)}  ${r.n}`)
}
