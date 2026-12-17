// 判定一个 npm 上的 DSH 插件包，在目标 DSH 版本上「装得上吗」。
//
// 判据不是文档，是实测：DSH 0.3.0 起在安装期校验 engines.dsh，不满足直接拒绝
// （exit 1, "installation rejected ... nothing was installed"），未声明 engines.dsh 则放行。
// 两正一反验过：
//   dsh-remote@1.6.11              engines 枚举到 0.3.0-rc.2  → 拒
//   dsh-plugin-healthcheck@0.3.3   封顶 <0.3.0-0             → 拒
//   dsh-pet@0.4.14                 无 engines.dsh             → 过
// 所以 registry + semver 就够，不需要真的安装（真装太慢：dsh-mnemon 362s 后超时失败）。
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const semver = require('../dsh-vertical-kit/node_modules/semver')

const TARGET = process.env.TARGET_DSH ?? '0.3.0-rc.3'
// 目录名里有中文，new URL().pathname 会百分号编码，必须用 import.meta.dirname
const ROOT = import.meta.dirname
const DATA = path.join(ROOT, 'data')
const CACHE_FILE = path.join(DATA, 'registry-cache.json')
const CACHE_TTL = 6 * 3600_000

fs.mkdirSync(DATA, { recursive: true })
const cache = fs.existsSync(CACHE_FILE) ? JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')) : {}

async function meta(name) {
  // 6 小时缓存会让「刚发布修复」的包继续显示为被拒——第一版就是这样把 12 个已修好的
  // 包报成仍然失败。NO_CACHE=1 跳过缓存，发版后立刻复测时用它。
  const hit = process.env.NO_CACHE === '1' ? undefined : cache[name]
  if (hit && hit.data && Date.now() - hit.at < CACHE_TTL) return hit.data
  // 429 才是常态：16 并发直接把 registry 打限流。退避重试，别把限流记成「未发布」。
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const r = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      })
      if (r.status === 404) {
        cache[name] = { at: Date.now(), data: null, err: 404 }
        return null
      }
      if (r.status === 429) {
        await new Promise((res) => setTimeout(res, 1200 * (attempt + 1) ** 2))
        continue
      }
      if (!r.ok) {
        await new Promise((res) => setTimeout(res, 800 * (attempt + 1)))
        continue
      }
      const data = await r.json()
      cache[name] = { at: Date.now(), data }
      return data
    } catch {
      await new Promise((res) => setTimeout(res, 800 * (attempt + 1)))
    }
  }
  cache[name] = { at: Date.now(), data: null, err: 'net' }
  return null
}

/** 单条判定。no-engines 与 satisfied 都算装得上。 */
export function verdict(range, target = TARGET) {
  if (range === null || range === undefined) return { installable: true, reason: 'no-engines' }
  if (typeof range !== 'string' || !semver.validRange(range)) return { installable: false, reason: 'bad-range' }
  const ok = semver.satisfies(target, range, { includePrerelease: true })
  return { installable: ok, reason: ok ? 'satisfied' : 'not-satisfied' }
}

// 「枚举 rc」是最脆的写法：每个新 rc 发出来，包就自动掉出可安装集合。
// 2026-12 这一周 rc.1 → rc.2 → rc.3，摇了三次。
export function fragility(range) {
  if (!range) return null
  const pins = range
    .split('||')
    .map((s) => s.trim())
    .filter((s) => /^0?\.\d+\.\d+-rc\.\d+$/.test(s))
  return pins.length >= 2 ? { kind: 'rc-enumerated', pins } : null
}

const listFile = process.argv[2] ?? path.join(DATA, 'packages.json')
const names = JSON.parse(fs.readFileSync(listFile, 'utf8'))
const q = [...names]
const rows = []

async function worker() {
  while (q.length) {
    const name = q.shift()
    const j = await meta(name)
    if (!j) {
      rows.push({ name, error: cache[name]?.err === 404 ? 'not-on-npm' : 'unreachable' })
      continue
    }
    const range = j.engines?.dsh ?? null
    rows.push({
      name,
      version: j.version,
      range,
      ...verdict(range),
      fragile: fragility(range),
      repository: (typeof j.repository === 'string' ? j.repository : j.repository?.url) ?? null,
      description: String(j.description ?? '').slice(0, 160),
    })
    await new Promise((r) => setTimeout(r, 60))
  }
}

await Promise.all(Array.from({ length: 4 }, worker))
fs.writeFileSync(CACHE_FILE, JSON.stringify(cache))

rows.sort((a, b) => Number(a.installable ?? true) - Number(b.installable ?? true) || a.name.localeCompare(b.name))
const day = new Date().toISOString().slice(0, 10)
const out = path.join(DATA, `audit-${TARGET}-${day}.json`)
const rejected = rows.filter((r) => r.installable === false)
const frag = rows.filter((r) => r.fragile)
fs.writeFileSync(
  out,
  JSON.stringify({ target: TARGET, at: new Date().toISOString(), total: rows.length, rejected: rejected.length, rows }, null, 1),
)
console.log(
  JSON.stringify({
    target: TARGET,
    total: rows.length,
    rejected: rejected.length,
    rcEnumerated: frag.length,
    noEngines: rows.filter((r) => r.reason === 'no-engines').length,
    unreachable: rows.filter((r) => r.error).length,
    out,
  }),
)
