// 把「正式版会掉线」的条目按作者聚合：要提醒的话，是发给 600 个作者还是 200 个？
import fs from 'node:fs'

const forecast = JSON.parse(fs.readFileSync('data/forecast.json', 'utf8'))
const doc = JSON.parse(fs.readFileSync(process.argv[2] ?? '/tmp/cat-index.json', 'utf8'))
const byName = new Map(doc.plugins.map((p) => [p.name, p]))

const ownerOf = (name) => {
  const url = byName.get(name)?.repository?.url ?? ''
  const m = String(url).match(/github\.com[/:]([^/]+)\//i)
  if (m) return m[1].toLowerCase()
  const scoped = String(name).match(/^@([^/]+)\//)
  return scoped ? `npm:${scoped[1].toLowerCase()}` : '__unowned'
}

const groups = new Map()
for (const row of forecast.rows) {
  const owner = ownerOf(row.name)
  if (!groups.has(owner)) groups.set(owner, [])
  groups.get(owner).push(row)
}
const authors = [...groups.entries()]
  .map(([owner, list]) => ({ owner, count: list.length, packages: list.map((r) => r.name).slice(0, 10) }))
  .sort((a, b) => b.count - a.count)

const multi = authors.filter((a) => a.count > 1)
const out = {
  at: new Date().toISOString(),
  willBreak: forecast.rows.length,
  authors: authors.length,
  authorsWithMultiple: multi.length,
  packagesHeldByMulti: multi.reduce((n, a) => n + a.count, 0),
  top: authors.slice(0, 25),
}
fs.writeFileSync('data/forecast-authors.json', JSON.stringify(out, null, 1))
console.log(JSON.stringify({ willBreak: out.willBreak, authors: out.authors, multi: out.authorsWithMultiple, coveredByMulti: out.packagesHeldByMulti, top3: authors.slice(0, 3).map((a) => `${a.owner}:${a.count}`) }))
