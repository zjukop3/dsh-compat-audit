import { readdirSync, readFileSync } from 'node:fs'
import semver from 'semver'
const DIR = 'data/npm'
const LOCK = /^@deepseek-ai\/dsh(?:-|$)/
const usable = r => (typeof r === "string" && !r.startsWith("workspace:") && semver.validRange(r) !== null ? r : null)
let total = 0, withEngine = 0, gained = 0, stillNothing = 0, ambiguous = 0
const gainedRejected = { '0.3.0-rc.3': 0, '0.3.0': 0 }
const gainedNames = []
for (const f of readdirSync(DIR)) {
  const doc = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'))
  if (doc.__missing) continue
  const m = doc.versions?.[doc['dist-tags']?.latest]
  if (!m) continue
  total++
  const e = m.engines?.dsh
  if (usable(e)) { withEngine++; continue }
  const ranges = Object.entries(m.peerDependencies ?? {}).filter(([n]) => LOCK.test(n)).map(([, r]) => usable(r)).filter(Boolean)
  const uniq = new Set(ranges)
  if (uniq.size === 0) { stillNothing++; continue }
  if (uniq.size > 1) { ambiguous++; stillNothing++; continue }
  gained++
  const range = [...uniq][0]
  for (const h of Object.keys(gainedRejected)) if (!semver.satisfies(h, range, { includePrerelease: true })) gainedRejected[h]++
  if (gainedNames.length < 8) gainedNames.push(`${doc.name}  ${range}`)
}
console.log({ total, withEngine, gained, ambiguous, stillNothing, gainedRejected })
console.log('sample gained:'); for (const n of gainedNames) console.log('  ', n)
