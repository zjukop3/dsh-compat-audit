import { readdirSync, readFileSync } from 'node:fs'
import semver from 'semver'
const DIR = 'data/npm'
const hosts = ['0.3.0-rc.3', '0.3.0-rc.4', '0.3.0', '0.2.2-rc.5', '0.2.1-rc.2']
let ranges = 0, mismatches = 0
const samples = []
for (const f of readdirSync(DIR)) {
  const doc = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'))
  if (doc.__missing) continue
  const latest = doc['dist-tags']?.latest
  const range = latest ? doc.versions?.[latest]?.engines?.dsh : undefined
  if (typeof range !== 'string' || !range.includes('||')) continue
  if (semver.validRange(range) === null) continue
  ranges++
  const branches = range.split('||').map(b => b.trim()).filter(Boolean)
  for (const host of hosts) {
    const whole = semver.satisfies(host, range, { includePrerelease: true })
    const perBranch = branches.some(b => semver.satisfies(host, b, { includePrerelease: true }))
    if (whole !== perBranch) {
      mismatches++
      if (samples.length < 6) samples.push(`${doc.name} @ ${host}: whole=${whole} branches=${perBranch}  ${range.slice(0, 60)}`)
    }
  }
}
console.log(`multi-branch ranges: ${ranges} × ${hosts.length} hosts = ${ranges * hosts.length} comparisons`)
console.log(`satisfies(a||b) vs satisfies(a)||satisfies(b) mismatches: ${mismatches}`)
for (const s of samples) console.log('  ', s)
