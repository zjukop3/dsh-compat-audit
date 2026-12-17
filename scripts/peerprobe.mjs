import { readdirSync, readFileSync } from 'node:fs'
import semver from 'semver'
const DIR = 'data/npm'
const files = readdirSync(DIR)
let total = 0, noEngine = 0, noEngineHasPeer = 0, multiPeer = 0, multiConflict = 0
const hosts = ['0.3.0-rc.2', '0.3.0-rc.3', '0.3.0']
const diff = Object.fromEntries(hosts.map(h => [h, { same: 0, firstSaysOkAllNo: 0, firstSaysNoAllOk: 0 }]))
for (const f of files) {
  const doc = JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8'))
  if (doc.__missing) continue
  const latestTag = doc['dist-tags']?.latest
  const m = doc.versions?.[latestTag]
  if (!m) continue
  total++
  const e = m.engines?.dsh
  if (typeof e === 'string' && semver.validRange(e) !== null) continue
  noEngine++
  const peers = Object.entries(m.peerDependencies ?? {}).filter(([n, r]) =>
    /^@deepseek-ai\/dsh(?:-|$)/.test(n) && typeof r === 'string' && !r.startsWith('workspace:') && semver.validRange(r) !== null)
  if (peers.length === 0) continue
  noEngineHasPeer++
  if (peers.length > 1) {
    multiPeer++
    const ranges = new Set(peers.map(([, r]) => r))
    if (ranges.size > 1) multiConflict++
  }
  const pick = (name) => peers.find(([n]) => n === name)?.[1]
  const first = pick('@deepseek-ai/dsh') ?? pick('@deepseek-ai/dsh-settings') ?? pick('@deepseek-ai/dsh-web') ?? peers[0][1]
  for (const h of hosts) {
    const a = peers.every(([, r]) => semver.satisfies(h, r, { includePrerelease: true }))
    const b = semver.satisfies(h, first, { includePrerelease: true })
    if (a === b) diff[h].same++
    else if (b && !a) diff[h].firstSaysOkAllNo++
    else diff[h].firstSaysNoAllOk++
  }
}
console.log({ total, noEngine, noEngineHasPeer, multiPeer, multiConflict })
console.log(diff)
