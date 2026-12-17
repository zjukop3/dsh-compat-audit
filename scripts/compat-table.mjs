#!/usr/bin/env node
/**
 * "Which version of this plugin can I install on the DSH I actually run?"
 *
 * The market index lists one release per plugin, so when dsh refuses an
 * install it can only answer with the release it knows about — and that
 * release is the one that was refused. The packument cache has every release
 * of every plugin with its `engines.dsh`, which is enough to answer the
 * question a stuck user is actually asking.
 *
 * One file per host version, because a reader only ever needs its own: a
 * `docs/compat/<host>.json` maps plugin name → the highest release the gate
 * would accept on that host (`null` when nothing works).
 *
 * Usage: node scripts/compat-table.mjs [--hosts N] [--out dir]
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import semver from 'semver'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const CACHE = join(root, 'data', 'npm')
const args = process.argv.slice(2)
const argOf = (flag, fallback) => {
  const at = args.indexOf(flag)
  return at === -1 ? fallback : args[at + 1]
}
const HOST_COUNT = Number(argOf('--hosts', 30))
const OUT = argOf('--out', join(root, 'docs', 'compat'))
const DSH_PACKUMENT = join(root, 'data', 'dsh-packument.json')

/** Placeholders authors publish while wiring CI; never a real fallback. */
const PLACEHOLDER = /^0\.0\.0/
/** Hosts older than this are not worth a file: nothing published before it predates them. */
const OLDEST_HOST = '0.1.7'

function hostVersions() {
  if (!readdirSync(root).includes('data')) throw new Error('missing data/')
  const doc = JSON.parse(readFileSync(DSH_PACKUMENT, 'utf8'))
  const times = doc.time ?? {}
  return Object.keys(doc.versions ?? {})
    .filter(version => semver.valid(version) !== null && !version.includes('+'))
    .filter(version => semver.gte(version, OLDEST_HOST))
    .sort((left, right) => (Date.parse(times[right] ?? '') || 0) - (Date.parse(times[left] ?? '') || 0))
    .slice(0, HOST_COUNT)
}

const hosts = hostVersions()

// One pass over the cache, then one pass per host: 8.4k packuments × 30 hosts
// is 250k satisfies() calls, which is a few seconds and no extra I/O.
const plugins = []
for (const file of readdirSync(CACHE)) {
  const doc = JSON.parse(readFileSync(`${CACHE}/${file}`, 'utf8'))
  if (doc.__missing || typeof doc.name !== 'string') continue
  const releases = Object.entries(doc.versions ?? {})
    .filter(([version, manifest]) => semver.valid(version) !== null && !version.includes('+')
      && !manifest.deprecated && !PLACEHOLDER.test(version))
    .map(([version, manifest]) => ({
      version,
      at: Math.floor((Date.parse(doc.time?.[version] ?? '') || 0) / 1000),
      range: typeof manifest.engines?.dsh === 'string' ? manifest.engines.dsh : undefined,
    }))
    .sort((left, right) => semver.rcompare(left.version, right.version))
  if (releases.length === 0) continue
  plugins.push({ name: doc.name, latest: releases[0].version, releases })
}

mkdirSync(OUT, { recursive: true })
const summary = []
for (const host of hosts) {
  const table = {}
  let installable = 0
  let rescued = 0
  for (const plugin of plugins) {
    const fits = release => release.range === undefined
      || semver.satisfies(host, release.range, { includePrerelease: true })
    const usable = plugin.releases.find(fits)
    table[plugin.name] = usable === undefined ? null : usable.version
    if (usable === undefined) continue
    installable += 1
    // The highest release works, but a lower one is what a user who just got
    // refused needs to be told: their install of `latest` failed.
    if (usable.version !== plugin.latest) rescued += 1
  }
  writeFileSync(join(OUT, `${host}.json`), `${JSON.stringify({ host, generatedAt: new Date().toISOString(), plugins: table })}\n`)
  summary.push({ host, installable, rescued, total: plugins.length })
}

writeFileSync(join(OUT, 'index.json'), `${JSON.stringify({ generatedAt: new Date().toISOString(), hosts: summary }, null) }\n`)
for (const row of summary.slice(0, 8)) {
  console.log(`${row.host.padEnd(14)} installable ${String(row.installable).padStart(5)} / ${row.total}   latest-refused-but-older-works ${row.rescued}`)
}
console.log(`wrote ${summary.length} host tables to ${OUT}`)
