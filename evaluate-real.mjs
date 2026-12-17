// 按 DSH 真实的判定逻辑求值：有 engines.dsh 就只看它；没有才看 @deepseek-ai/dsh-* peerDependencies。
//
// 之前我的求值器漏了第二种：把「没有 engines.dsh」一律当成可装。而 dsh-market#1400 里 fkysly
// 指出 dshmarket@1.69.0 正是被 peerDependencies["@deepseek-ai/dsh-settings"] 的 0.2.x 区间拒载的
// —— 它没有 engines.dsh。
import fs from 'node:fs'
import semver from 'semver'

const TARGET = process.env.TARGET_DSH ?? '0.3.0-rc.3'
const cache = JSON.parse(fs.readFileSync('data/registry-cache.json', 'utf8'))
const rows = []
for (const [name, entry] of Object.entries(cache)) {
  const m = entry.data
  if (!m) continue
  const engines = m.engines
  const peers = m.peerDependencies ?? {}
  let verdict = { installable: true, reason: 'nothing-declared' }
  if (engines && typeof engines.dsh === 'string') {
    const range = engines.dsh
    const ok = semver.validRange(range) !== null && semver.satisfies(TARGET, range, { includePrerelease: true })
    verdict = ok ? { installable: true, reason: 'engines.dsh ok', range } : { installable: false, reason: 'engines.dsh', range }
  } else {
    const unmet = []
    for (const [dep, range] of Object.entries(peers)) {
      if (dep !== '@deepseek-ai/dsh' && !dep.startsWith('@deepseek-ai/dsh-')) continue
      if (typeof range !== 'string') continue
      const eff = ['workspace:^', 'workspace:~', 'workspace:*'].includes(range) ? TARGET : range
      if (!(semver.validRange(eff) !== null && semver.satisfies(TARGET, eff, { includePrerelease: true }))) unmet.push(`${dep}:${range}`)
    }
    if (unmet.length > 0) verdict = { installable: false, reason: 'peerDependencies', unmet }
    else verdict = { installable: true, reason: Object.keys(peers).length > 0 ? 'peer ok' : 'nothing-declared' }
  }
  rows.push({ name, version: m.version, ...verdict })
}
const by = {}
for (const r of rows) by[r.reason] = (by[r.reason] ?? 0) + 1
const refused = rows.filter((r) => !r.installable)
fs.writeFileSync('data/real-verdicts.json', JSON.stringify({ at: new Date().toISOString(), target: TARGET, total: rows.length, by, refused }, null, 1))
console.log(JSON.stringify({ target: TARGET, total: rows.length, refused: refused.length, by }))
