import { readdirSync, readFileSync } from 'node:fs'
import semver from 'semver'
const DIR = 'data/npm'
const HOST = process.env.HOST ?? '0.3.0-rc.3'
// A fallback release only counts if it looks like a real release: not the
// 0.0.0-* placeholders authors publish while wiring up CI, and not ancient.
const PLACEHOLDER = /^0\.0\.0/
const SINCE = Date.parse('2026-09-01T00:00:00Z') / 1000
let total = 0, okLatest = 0, rescued = 0, blockedAll = 0
const samples = []
const rescuedNames = []
for (const f of readdirSync(DIR)) {
  const doc = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'))
  if (doc.__missing) continue
  const versions = Object.entries(doc.versions ?? {})
    .filter(([v, m]) => semver.valid(v) && !v.includes('+') && !m.deprecated && !PLACEHOLDER.test(v))
    .map(([v, m]) => ({
      v,
      at: Math.floor((Date.parse(doc.time?.[v] ?? '') || 0) / 1000),
      range: typeof m.engines?.dsh === 'string' ? m.engines.dsh : undefined,
    }))
    .sort((a, b) => semver.rcompare(a.v, b.v))
  if (versions.length === 0) continue
  total++
  const fits = x => x.range === undefined || semver.satisfies(HOST, x.range, { includePrerelease: true })
  const latest = versions[0]
  if (fits(latest)) { okLatest++; continue }
  const usable = versions.filter(x => fits(x) && x.at >= SINCE)
  if (usable.length === 0) { blockedAll++; continue }
  rescued++
  rescuedNames.push({ name: doc.name, latest: latest.v, latestRange: latest.range, fallback: usable[0].v, fallbackAt: usable[0].at })
  if (samples.length < 8) samples.push(`${doc.name}  latest ${latest.v} → ${usable[0].v} (${new Date(usable[0].at*1000).toISOString().slice(0,10)})`)
}
console.log({ host: HOST, total, okLatest, rescued, blockedAll })
console.log('samples:'); for (const s of samples) console.log('  ', s)
