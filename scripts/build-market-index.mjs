#!/usr/bin/env node
/**
 * Build a format-1 plugin market index from the awesome-dsh-plugin catalog and
 * the npm packuments cached by scripts/npm-cache.mjs.
 *
 * Output validates with the host's own `parseMarketIndex` (vendor/parse-market-index.mjs),
 * so a DSH 0.3.0 Discover tab can read the result directly.
 *
 * Usage:
 *   node scripts/build-market-index.mjs [--limit N] [--out path]
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import semver from 'semver'
import { parseMarketIndex } from '../vendor/parse-market-index.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const CATALOG = process.env.CATALOG ?? join(root, 'data', 'awesome-plugins.json')
const CACHE = join(root, 'data', 'npm')
const INDEX_URL = process.env.INDEX_URL ?? 'https://zjukop3.github.io/dsh-compat-audit/market-index.json'
const MAX_VERSIONS = Number(process.env.MAX_VERSIONS ?? 15)

const args = process.argv.slice(2)
const argOf = flag => {
  const at = args.indexOf(flag)
  return at === -1 ? undefined : args[at + 1]
}
const limit = argOf('--limit') === undefined ? Infinity : Number(argOf('--limit'))
const out = argOf('--out') ?? join(root, 'out', 'market-index.json')

const key = name => createHash('sha1').update(name).digest('hex')
const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/u
const LANGUAGE_OK = text => typeof text === 'string' && text.trim() !== ''

function localized(value, fallback) {
  const text = {}
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    for (const [language, member] of Object.entries(value)) {
      if (/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/u.test(language) && LANGUAGE_OK(member)) text[language] = member.trim()
    }
  } else if (LANGUAGE_OK(value)) {
    text.en = value.trim()
  }
  if (text.en === undefined) {
    if (!LANGUAGE_OK(fallback)) return undefined
    text.en = String(fallback).trim()
  }
  return text
}

/** Plain https URL with no credentials, query, or fragment — what a `repository.url` accepts. */
function plainUrl(value, minSegments = 2) {
  if (typeof value !== 'string' || !URL.canParse(value)) return undefined
  let url
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined
  if (url.username !== '' || url.password !== '') return undefined
  if (url.href.includes('?') || url.href.includes('#')) return undefined
  if (url.pathname.split('/').filter(Boolean).length < minSegments) return undefined
  return url.href
}

/**
 * A catalog repository URL may point at a package inside a monorepo
 * (`.../tree/main/packages/core`). Format 1 splits that into the repository
 * page plus a package directory.
 */
function splitRepository(url) {
  const parsed = new URL(url)
  const segments = parsed.pathname.split('/').filter(Boolean)
  if (segments.length >= 4 && (segments[2] === 'tree' || segments[2] === 'blob')) {
    const directory = segments.slice(4).join('/')
    if (directory !== '' && directory.split('/').every(part => /^[A-Za-z0-9._@+-]+$/u.test(part) && part !== '.' && part !== '..')) {
      const base = `${parsed.origin}/${segments.slice(0, 2).join('/')}`
      return { url: base, directory }
    }
    return { url: `${parsed.origin}/${segments.slice(0, 2).join('/')}` }
  }
  return { url }
}

function readCache(name) {
  const file = join(CACHE, `${key(name)}.json`)
  if (!existsSync(file)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (parsed.__missing === true) return null
    return parsed
  } catch {
    return undefined
  }
}

/**
 * The DSH version range a manifest declares. `engines.dsh` is authoritative;
 * otherwise the ecosystem convention is a lockstep `@deepseek-ai/dsh*` peer
 * range, which the host's own install gate reads the same way.
 */
/**
 * The DSH range a manifest declares: its own `engines.dsh`, else the lockstep
 * `@deepseek-ai/dsh*` peer range the install gate reads when the engine is
 * absent.
 *
 * Only an unambiguous peer set is used. When several lockstep peers disagree,
 * "satisfies all of them" is a conjunction one `engines.dsh` string cannot
 * express, so nothing is published and the entry keeps declaring nothing —
 * the same status quo a reader had before, instead of a range that would pass
 * for the wrong host. This is the same rule as
 * https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23914.
 */
function dshRange(manifest) {
  const engine = usable(manifest?.engines?.dsh)
  if (engine !== null) return engine
  const peers = manifest?.peerDependencies
  if (typeof peers !== 'object' || peers === null) return undefined
  const ranges = Object.entries(peers)
    .filter(([name]) => /^@deepseek-ai\/dsh(?:-|$)/u.test(name))
    .map(([, range]) => usable(range))
    .filter((range) => range !== null)
  if (ranges.length === 0) return undefined
  return new Set(ranges).size === 1 ? ranges[0] : undefined
}

/** A usable SemVer range, or null: workspace links and malformed strings say nothing about a released host. */
function usable(range) {
  return typeof range === 'string' && !range.startsWith('workspace:') && semver.validRange(range) !== null ? range : null
}

function versionsOf(packument) {
  const times = packument.time ?? {}
  const entries = []
  for (const [version, manifest] of Object.entries(packument.versions ?? {})) {
    if (semver.valid(version) === null) continue
    if (version.includes('+')) continue
    const published = Date.parse(times[version] ?? '')
    if (!Number.isFinite(published) || published <= 0) continue
    const timestamp = Math.floor(published / 1000)
    if (timestamp <= 0 || timestamp >= 1e11) continue
    if (manifest?.deprecated !== undefined) continue
    const range = dshRange(manifest)
    entries.push({
      version,
      publishTimestamp: timestamp,
      source: { type: 'npm' },
      ...range === undefined ? {} : { engines: { dsh: range } },
    })
  }
  entries.sort((left, right) => semver.rcompare(left.version, right.version))
  return entries.slice(0, MAX_VERSIONS)
}

const CATEGORY_TITLES = {
  agi: { en: 'Agents and assistants', zh: '智能体与助手' },
  browser: { en: 'Browser automation', zh: '浏览器自动化' },
  dev: { en: 'Development', zh: '开发' },
  docs: { en: 'Documents', zh: '文档' },
  fun: { en: 'Fun', zh: '娱乐' },
  git: { en: 'Git and code review', zh: 'Git 与代码评审' },
  identity: { en: 'Identity and auth', zh: '身份与鉴权' },
  market: { en: 'Plugin marketplace', zh: '插件市场' },
  memory: { en: 'Memory', zh: '记忆' },
  model: { en: 'Models and providers', zh: '模型与供应商' },
  notify: { en: 'Notifications', zh: '通知' },
  remote: { en: 'Remote and access', zh: '远程与访问' },
  security: { en: 'Security', zh: '安全' },
  session: { en: 'Sessions', zh: '会话' },
  skill: { en: 'Skills', zh: '技能' },
  theme: { en: 'Themes', zh: '主题' },
  tools: { en: 'Tools', zh: '工具' },
  ui: { en: 'Interface', zh: '界面' },
  usage: { en: 'Usage and cost', zh: '用量与成本' },
  vision: { en: 'Vision', zh: '视觉' },
  voice: { en: 'Voice and speech', zh: '语音' },
  workflow: { en: 'Workflows', zh: '工作流' },
  wsl: { en: 'Windows and WSL', zh: 'Windows 与 WSL' },
}

async function main() {
  const raw = JSON.parse(await readFile(CATALOG, 'utf8'))
  const catalog = Array.isArray(raw) ? raw : raw.plugins
  const names = new Set()
  const missing = []
  const plugins = []

  for (const item of catalog) {
    const name = typeof item?.npm === 'string' ? item.npm.trim() : ''
    if (name === '' || !PACKAGE_NAME.test(name) || names.has(name)) continue
    const packument = readCache(name)
    if (packument === undefined) continue
    if (packument === null) {
      missing.push(name)
      continue
    }
    const versions = versionsOf(packument)
    if (versions.length === 0) continue
    names.add(name)

    const latest = packument.versions?.[packument['dist-tags']?.latest ?? ''] ?? {}
    const description = localized(item.description) ?? localized(latest.description)
    const title = localized(item.title) ?? localized(item.name)
    const icon = plainUrl(item.icon, 1)
    const homepage = plainUrl(item.page ?? latest.homepage, 1)
    const repository = plainUrl(item.url, 2)
    const downloads = Number(item.downloads)
    const stars = Number(item.stars)
    const updated = Math.max(...versions.map(entry => entry.publishTimestamp))

    plugins.push({
      name,
      ...title === undefined ? {} : { title },
      ...description === undefined ? {} : { description },
      ...icon === undefined ? {} : { icon },
      ...typeof item.owner === 'string' && item.owner.trim() !== '' ? { author: item.owner.trim() } : {},
      ...homepage === undefined ? {} : { homepage },
      ...repository === undefined ? {} : { repository: splitRepository(repository) },
      metadata: {
        ...typeof item.category === 'string' && item.category !== '' ? { category: item.category } : {},
        keywords: Array.isArray(latest.keywords) ? latest.keywords.filter(word => typeof word === 'string').slice(0, 12) : [],
        labels: [],
        sortKeys: {
          ...Number.isFinite(downloads) && downloads > 0 ? { downloads } : {},
          ...Number.isFinite(stars) && stars > 0 ? { stars } : {},
          updated,
        },
      },
      versions,
    })
    if (plugins.length >= limit) break
  }

  const usedCategories = new Map()
  for (const plugin of plugins) {
    const id = plugin.metadata.category
    if (id !== undefined) usedCategories.set(id, CATEGORY_TITLES[id] ?? { en: id, zh: id })
  }
  const categories = {}
  for (const [id, title] of [...usedCategories].sort(([left], [right]) => left.localeCompare(right))) {
    const key = id.replace(/[^A-Za-z0-9._-]/gu, '-')
    if (key === '' || !PACKAGE_NAME.test(key)) continue
    categories[key] = { title }
    for (const plugin of plugins) {
      if (plugin.metadata.category === id) plugin.metadata.category = key
    }
  }

  const index = {
    format: 1,
    title: { en: 'DSH plugin catalog (npm)', zh: 'DSH 插件目录（npm）' },
    description: {
      en: `Every npm-published plugin listed by the awesome-dsh-plugin catalog, with the DSH version range each release declares. Generated ${new Date().toISOString().slice(0, 10)}.`,
      zh: `awesome-dsh-plugin 目录里所有发布到 npm 的插件，附带每个版本声明的 DSH 版本范围。生成于 ${new Date().toISOString().slice(0, 10)}。`,
    },
    metadata: {
      categories,
      labels: {},
      sortKeys: {
        downloads: { title: { en: 'Weekly downloads', zh: '周下载量' }, order: 'desc' },
        stars: { title: { en: 'GitHub stars', zh: 'GitHub Star' }, order: 'desc' },
        updated: { title: { en: 'Last published', zh: '最近发布' }, order: 'desc' },
      },
    },
    plugins,
  }

  const validated = parseMarketIndex(index, INDEX_URL)
  const bytes = Buffer.byteLength(JSON.stringify(index))
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, `${JSON.stringify(index)}\n`)
  const withRange = validated.plugins.filter(plugin => plugin.versions.some(version => version.engines.dsh !== undefined)).length
  console.log(JSON.stringify({
    out,
    indexUrl: INDEX_URL,
    plugins: validated.plugins.length,
    versions: validated.plugins.reduce((sum, plugin) => sum + plugin.versions.length, 0),
    categories: Object.keys(validated.metadata.categories).length,
    pluginsWithDshRange: withRange,
    notOnNpm: missing.length,
    bytes,
  }, null, 2))
}

await main()
