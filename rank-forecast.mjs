// 把预测名单按 npm 周下载量排序：正式版发布时，最可能被用户撞到的是前几名。
import fs from 'node:fs'

const f = JSON.parse(fs.readFileSync('data/forecast.json', 'utf8'))
const rows = f.rows
const plain = rows.filter((r) => !r.name.startsWith('@')).map((r) => r.name)
const scoped = rows.filter((r) => r.name.startsWith('@')).map((r) => r.name)
const dl = {}
for (let i = 0; i < plain.length; i += 120) {
  const batch = plain.slice(i, i + 120)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(`https://api.npmjs.org/downloads/point/last-week/${batch.join(',')}`, { signal: AbortSignal.timeout(25_000) })
      const j = await res.json()
      if (j.error) { await new Promise((s) => setTimeout(s, 2000)); continue }
      for (const [k, v] of Object.entries(j)) dl[k] = v.downloads ?? 0
      break
    } catch { await new Promise((s) => setTimeout(s, 2000)) }
  }
  await new Promise((s) => setTimeout(s, 800))
}
for (const n of scoped) {
  try {
    const res = await fetch(`https://api.npmjs.org/downloads/point/last-week/${n}`, { signal: AbortSignal.timeout(15_000) })
    const j = await res.json()
    if (!j.error) dl[n] = j.downloads ?? 0
  } catch {}
  await new Promise((s) => setTimeout(s, 150))
}
const ranked = rows.map((r) => ({ ...r, weekly: dl[r.name] ?? null })).sort((a, b) => (b.weekly ?? -1) - (a.weekly ?? -1))
fs.writeFileSync('data/forecast-ranked.json', JSON.stringify({ at: new Date().toISOString(), current: f.current, next: f.next, count: ranked.length, rows: ranked }, null, 1))
const withDl = ranked.filter((r) => r.weekly !== null)
console.log(JSON.stringify({ count: ranked.length, withDownloads: withDl.length, top5: ranked.slice(0, 5).map((r) => `${r.name} ${r.weekly ?? '?'}/wk`) }))
