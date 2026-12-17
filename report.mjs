// 把审计结果变成两样东西：
//   1. 按周下载量排序的「今天装不上」清单（先处理头部，收益最高）
//   2. 每个包一条可直接发的 issue 正文
import fs from 'node:fs'
import path from 'node:path'

const DATA = path.join(import.meta.dirname, 'data')
const TARGET = process.env.TARGET_DSH ?? '0.3.0-rc.3'
const day = new Date().toISOString().slice(0, 10)
const auditFile = path.join(DATA, `audit-${TARGET}-${day}.json`)
if (!fs.existsSync(auditFile)) {
  console.error(`没有 ${auditFile}，先跑 audit.mjs`)
  process.exit(1)
}
const audit = JSON.parse(fs.readFileSync(auditFile, 'utf8'))
const rejected = audit.rows.filter((r) => r.installable === false)

// 批量取周下载量（scoped 包不支持批量，单独取）
const plain = rejected.filter((r) => !r.name.startsWith('@')).map((r) => r.name)
const scoped = rejected.filter((r) => r.name.startsWith('@')).map((r) => r.name)
const dl = {}
for (let i = 0; i < plain.length; i += 120) {
  const batch = plain.slice(i, i + 120)
  try {
    const r = await fetch(`https://api.npmjs.org/downloads/point/last-week/${batch.join(',')}`, {
      signal: AbortSignal.timeout(25_000),
    })
    const j = await r.json()
    if (!j.error) for (const [k, v] of Object.entries(j)) dl[k] = v.downloads ?? 0
  } catch {}
  await new Promise((r) => setTimeout(r, 400))
}
for (const n of scoped) {
  try {
    const r = await fetch(`https://api.npmjs.org/downloads/point/last-week/${n}`, { signal: AbortSignal.timeout(15_000) })
    const j = await r.json()
    if (!j.error) dl[n] = j.downloads ?? 0
  } catch {}
  await new Promise((r) => setTimeout(r, 120))
}

const ranked = rejected
  .map((r) => ({ ...r, weekly: dl[r.name] ?? null }))
  .sort((a, b) => (b.weekly ?? -1) - (a.weekly ?? -1))

fs.writeFileSync(
  path.join(DATA, 'rejected-ranked.json'),
  JSON.stringify({ target: TARGET, at: new Date().toISOString(), count: ranked.length, rows: ranked }, null, 1),
)

const lines = ranked.slice(0, 40).map(
  (r) => `${String(r.weekly ?? '?').padStart(7)}/wk  ${r.name}@${r.version}  ${r.fragile ? '[枚举 rc]' : ''} ${r.range}`,
)
fs.writeFileSync(path.join(DATA, 'rejected-top.txt'), lines.join('\n') + '\n')
console.log(
  JSON.stringify({
    target: TARGET,
    rejected: ranked.length,
    withDownloads: ranked.filter((r) => r.weekly !== null).length,
    rcEnumerated: ranked.filter((r) => r.fragile).length,
    top: ranked.slice(0, 5).map((r) => `${r.name} ${r.weekly ?? '?'}/wk`),
  }),
)
