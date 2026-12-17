// 目录里记的 engines.dsh 与 npm 上现在的相比，差多少？
// 这决定「目录快照能不能当兼容性数据用」——如果差得多，任何基于 index.json 的判断都会过时。
import fs from 'node:fs'
// 没给路径时从已发布的目录 index 拉一份：clone 下来就能跑，不需要先准备本地文件。
async function loadIndex(argvPath) {
  if (argvPath) return JSON.parse(fs.readFileSync(argvPath, 'utf8'))
  const meta = await (await fetch('https://registry.npmjs.org/dsh-plugin-catalog/latest')).json()
  const url = `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog@${meta.version}/index.json`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`index fetch answered ${res.status} for ${url}`)
  return res.json()
}

import { rowsOf } from './scripts/check-engines.mjs'

const doc = await loadIndex(process.argv[2])
const rows = rowsOf(doc).filter((r) => typeof r.range === 'string')
const q = [...rows]
const out = []
async function meta(name) {
  for (let a = 0; a < 3; a += 1) {
    try {
      const r = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      })
      if (r.status === 404) return { missing: true }
      if (r.status === 429 || !r.ok) { await new Promise((s) => setTimeout(s, 1000 * (a + 1))); continue }
      return await r.json()
    } catch { await new Promise((s) => setTimeout(s, 800 * (a + 1))) }
  }
  return null
}
async function worker() {
  while (q.length) {
    const row = q.shift()
    const j = await meta(row.name)
    if (!j) { out.push({ ...row, state: 'unreachable' }); continue }
    if (j.missing) { out.push({ ...row, state: 'unpublished' }); continue }
    const nowRange = j.engines?.dsh ?? null
    const nowVersion = j.version
    out.push({
      name: row.name,
      snapshotVersion: row.version,
      snapshotRange: row.range,
      liveVersion: nowVersion,
      liveRange: nowRange,
      state: nowRange === row.range ? 'same' : nowRange === null ? 'range-removed' : row.range === null ? 'range-added' : 'range-changed',
    })
    await new Promise((s) => setTimeout(s, 50))
  }
}
await Promise.all(Array.from({ length: 4 }, worker))
const by = {}
for (const r of out) by[r.state] = (by[r.state] ?? 0) + 1
fs.writeFileSync('data/snapshot-vs-registry.json', JSON.stringify({ at: new Date().toISOString(), checked: out.length, by, changed: out.filter((r) => r.state !== 'same') }, null, 1))
console.log(JSON.stringify({ checked: out.length, by }))
