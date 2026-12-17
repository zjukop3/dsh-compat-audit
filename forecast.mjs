// 下一个版本发布时会掉线的条目：把「今天能装、将来不能装」提前算出来。
//
// 与 check-engines.mjs 分开的原因：那个文件已经提给目录当 PR（#23851），
// 分支上保持它现在的样子，不要为一个本地新需求去动别人的 review 上下文。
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

import semver from './node_modules/semver/index.js'
import { rowsOf, evaluate } from './scripts/check-engines.mjs'

const doc = await loadIndex(process.argv[2])
const current = process.env.CURRENT ?? '0.3.0-rc.3'
const next = process.env.NEXT ?? '0.3.0'

const rows = rowsOf(doc)
const today = evaluate(rows, current)
const later = evaluate(rows, next)
const todayRefused = new Set(today.refused.map((r) => r.name))
const newlyBroken = later.refused.filter((r) => !todayRefused.has(r.name))

// 上界形状：能扛住预发布、扛不住正式版
const upperBound = (range) => {
  const m = /<\s*(=?)\s*(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/.exec(String(range))
  return m === null ? null : { inclusive: m[1] === '=', version: m[2] }
}
const byStyle = { 'upper-bound': 0, 'exact-pin': 0, other: 0 }
for (const row of newlyBroken) {
  const ub = upperBound(row.range)
  const exact = /^v?\d+\.\d+\.\d+-/.test(String(row.range).trim())
  if (exact) byStyle['exact-pin'] += 1
  else if (ub !== null) byStyle['upper-bound'] += 1
  else byStyle.other += 1
}

fs.writeFileSync(
  'data/forecast.json',
  JSON.stringify(
    {
      at: new Date().toISOString(),
      current,
      next,
      declared: today.summary.declareRange,
      refusedNow: today.summary.refused,
      refusedThen: later.summary.refused,
      newlyBroken: newlyBroken.length,
      byStyle,
      rows: newlyBroken.map((r) => ({ name: r.name, version: r.version, range: r.range, category: r.category })),
    },
    null,
    1,
  ),
)

console.log(JSON.stringify({ current, next, refusedNow: today.summary.refused, refusedThen: later.summary.refused, newlyBroken: newlyBroken.length, byStyle }))
