// 对「目录里的条目」做排序：覆盖率是 check-engines 的全量，不是 npm 搜索的样本。
//
// 现有 audit.mjs / report.mjs 走的是 npm search 的 2,519 个包，只覆盖目录的 19%；
// 那些数字用来做趋势可以，用来回答「谁的插件最多人用却装不上」就漏了大半。
import fs from 'node:fs'
import { evaluate, rowsOf } from './scripts/check-engines.mjs'

const TARGET = process.env.TARGET_DSH ?? '0.3.0-rc.3'
let doc
if (process.argv[2]) doc = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
else {
  const meta = await (await fetch('https://registry.npmjs.org/dsh-plugin-catalog/latest')).json()
  const res = await fetch(`https://cdn.jsdelivr.net/npm/dsh-plugin-catalog@${meta.version}/index.json`)
  doc = await res.json()
}

const { summary, refused } = evaluate(rowsOf(doc), TARGET)
const plain = refused.filter((r) => !r.name.startsWith('@')).map((r) => r.name)
const scoped = refused.filter((r) => r.name.startsWith('@')).map((r) => r.name)
const dl = {}
for (let i = 0; i < plain.length; i += 120) {
  const batch = plain.slice(i, i + 120)
  for (let a = 0; a < 3; a += 1) {
    try {
      const res = await fetch(`https://api.npmjs.org/downloads/point/last-week/${batch.join(',')}`, { signal: AbortSignal.timeout(25_000) })
      const j = await res.json()
      if (j.error) { await new Promise((s) => setTimeout(s, 2000)); continue }
      for (const [k, v] of Object.entries(j)) dl[k] = v.downloads ?? 0
      break
    } catch { await new Promise((s) => setTimeout(s, 2000)) }
  }
  await new Promise((s) => setTimeout(s, 700))
}
for (const n of scoped) {
  try {
    const res = await fetch(`https://api.npmjs.org/downloads/point/last-week/${n}`, { signal: AbortSignal.timeout(15_000) })
    const j = await res.json()
    if (!j.error) dl[n] = j.downloads ?? 0
  } catch {}
  await new Promise((s) => setTimeout(s, 130))
}

const ranked = refused.map((r) => ({ ...r, weekly: dl[r.name] ?? null })).sort((a, b) => (b.weekly ?? -1) - (a.weekly ?? -1))
fs.writeFileSync('data/catalog-rejected-ranked.json', JSON.stringify({ at: new Date().toISOString(), target: TARGET, summary, count: ranked.length, rows: ranked }, null, 1))
console.log(JSON.stringify({
  target: TARGET,
  refused: summary.refused,
  ofDeclared: summary.declareRange,
  withDownloads: ranked.filter((r) => r.weekly !== null).length,
  totalWeekly: ranked.reduce((n, r) => n + (r.weekly ?? 0), 0),
  top5: ranked.slice(0, 5).map((r) => `${r.name} ${r.weekly ?? '?'}/wk`),
}))
