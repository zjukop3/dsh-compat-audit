// 837 个被拒条目按作者聚合：一个人维护多个包时，一条消息能覆盖全部。
import fs from 'node:fs'
import { rowsOf, evaluate } from './scripts/check-engines.mjs'

const doc = JSON.parse(fs.readFileSync(process.argv[2] ?? '/tmp/cat-index.json', 'utf8'))
const rows = rowsOf(doc)
const byName = new Map(doc.plugins.map((p) => [p.name, p]))
const { refused } = evaluate(rows, process.env.DSH_TARGET ?? '0.3.0-rc.3')

const ownerOf = (row) => {
  const url = byName.get(row.name)?.repository?.url ?? ''
  const m = String(url).match(/github\.com[/:]([^/]+)\//i)
  if (m) return m[1].toLowerCase()
  const scoped = row.name.match(/^@([^/]+)\//)
  return scoped ? `npm:${scoped[1].toLowerCase()}` : '__unowned'
}
const groups = new Map()
for (const row of refused) {
  const owner = ownerOf(row)
  if (!groups.has(owner)) groups.set(owner, [])
  groups.get(owner).push(row)
}
const authors = [...groups.entries()]
  .map(([owner, list]) => ({ owner, count: list.length, packages: list.map((r) => `${r.name}@${r.version ?? '?'}`).slice(0, 12), allRcPinned: list.every((r) => r.rcPinned) }))
  .sort((a, b) => b.count - a.count)

fs.writeFileSync('data/refused-by-author.json', JSON.stringify({ at: new Date().toISOString(), refused: refused.length, authors: authors.length, top: authors.slice(0, 60) }, null, 1))
const multi = authors.filter((a) => a.count > 1)
console.log(JSON.stringify({
  refused: refused.length,
  authors: authors.length,
  authorsWithMoreThanOne: multi.length,
  packagesCoveredByThose: multi.reduce((n, a) => n + a.count, 0),
  top5: authors.slice(0, 5).map((a) => `${a.owner}: ${a.count}`),
}))
