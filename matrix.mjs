// 同一份目录数据，对多个 DSH 版本求值：升级到哪个版本会失去多少条目。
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

import { rowsOf, evaluate } from './scripts/check-engines.mjs'

const doc = await loadIndex(process.argv[2])
const rows = rowsOf(doc)
const targets = ['0.2.2-rc.5', '0.2.3-alpha.4', '0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3']
const out = []
for (const t of targets) {
  const { summary } = evaluate(rows, t)
  out.push({ target: t, refused: summary.refused, declareRange: summary.declareRange, share: summary.refusedShare, rcPinned: summary.rcPinned })
}
fs.writeFileSync('data/version-matrix.json', JSON.stringify({ at: new Date().toISOString(), entries: rows.length, matrix: out }, null, 1))
const pad = (s, n) => String(s).padEnd(n)
console.log(pad('target', 15) + pad('refused', 9) + pad('of declared', 13) + 'share')
for (const r of out) console.log(pad(r.target, 15) + pad(r.refused, 9) + pad(r.declareRange, 13) + r.share + '%')
