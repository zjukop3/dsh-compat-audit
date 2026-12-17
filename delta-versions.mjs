// rc.N → rc.N+1 之间，哪些条目掉了、哪些回来了，以及掉线里有几个是「枚举 rc」造成的。
import fs from 'node:fs'
import { rowsOf, evaluate } from './scripts/check-engines.mjs'

const doc = JSON.parse(fs.readFileSync(process.argv[2] ?? '/tmp/cat-index.json', 'utf8'))
const rows = rowsOf(doc)
const pairs = [
  ['0.3.0-rc.1', '0.3.0-rc.2'],
  ['0.3.0-rc.2', '0.3.0-rc.3'],
]
const out = []
for (const [a, b] of pairs) {
  const A = new Map(evaluate(rows, a).refused.map((r) => [r.name, r]))
  const B = new Map(evaluate(rows, b).refused.map((r) => [r.name, r]))
  const dropped = [...B.values()].filter((r) => !A.has(r.name))
  const returned = [...A.values()].filter((r) => !B.has(r.name))
  out.push({
    from: a,
    to: b,
    refusedFrom: A.size,
    refusedTo: B.size,
    dropped: dropped.length,
    droppedByRcPins: dropped.filter((r) => r.rcPinned).length,
    returned: returned.length,
    droppedSample: dropped.slice(0, 8).map((r) => ({ name: r.name, range: r.range })),
  })
}
fs.writeFileSync('data/version-delta.json', JSON.stringify({ at: new Date().toISOString(), pairs: out }, null, 1))
for (const p of out) {
  console.log(`${p.from} → ${p.to}: 被拒 ${p.refusedFrom} → ${p.refusedTo} | 新掉线 ${p.dropped}（其中枚举 rc ${p.droppedByRcPins}）| 恢复 ${p.returned}`)
}
