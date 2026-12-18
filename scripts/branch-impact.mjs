import { readdirSync, readFileSync } from 'node:fs'
import semver from 'semver'
const DIR = 'data/npm'
const HOST = process.env.HOST ?? '0.3.0-rc.3'
// What the hub's ceilingVerdict does today: any `||` → no upper-bound judgement.
const oldJudge = (range) => {
  if (typeof range !== 'string' || semver.validRange(range) === null) return null
  if (range.includes('||')) return null                      // ← skipped
  return semver.satisfies(HOST, range, { includePrerelease: true }) ? null : 'excluded'
}
// Per-branch: excluded only when every branch excludes the host.
const newJudge = (range) => {
  if (typeof range !== 'string' || semver.validRange(range) === null) return null
  const branches = range.split('||').map(b => b.trim()).filter(Boolean)
  if (branches.length <= 1) return semver.satisfies(HOST, range, { includePrerelease: true }) ? null : 'excluded'
  const accepts = branches.some(b => semver.satisfies(HOST, b, { includePrerelease: true }))
  return accepts ? null : 'excluded'
}
let multi = 0, newly = 0
const samples = []
for (const f of readdirSync(DIR)) {
  const doc = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'))
  if (doc.__missing) continue
  const latest = doc['dist-tags']?.latest
  const m = latest ? doc.versions?.[latest] : undefined
  const range = m?.engines?.dsh
  if (typeof range !== 'string') continue
  if (!range.includes('||')) continue
  multi++
  const before = oldJudge(range)
  const after = newJudge(range)
  if (before === null && after === 'excluded') {
    newly++
    if (samples.length < 8) samples.push(`${doc.name}  ${range.slice(0, 70)}`)
  }
}
console.log(`host ${HOST}`)
console.log(`plugins with a multi-branch engines.dsh: ${multi}`)
console.log(`now reported where they used to be silent: ${newly}`)
for (const s of samples) console.log('  ', s)
